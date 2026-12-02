import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { destroyUserSessions, requireRole } from "../auth.ts";
import { deleteStored } from "../storage.ts";
import { canManageGroup, canSeeStudent, groupIdsFor } from "../access.ts";
import {
	cleanText,
	formatCode,
	hashPassword,
	hmacHex,
	isEmail,
	newId,
	nowIso,
	randomCode,
	randomPassword,
} from "../util.ts";

// School-level management. Admins manage everything in their school; plain
// teachers manage only the students of the groups they belong to.
const centre = new Hono<AppEnv>();
centre.use("*", requireRole("school_admin", "teacher"));

const adminOnly = requireRole("school_admin");

// ---------- teachers ----------

centre.get("/teachers", adminOnly, async (c) => {
	const u = c.get("user");
	const { results } = await c.env.DB.prepare(
		`SELECT id, email, name, role, active, last_login_at FROM users
		  WHERE school_id = ? AND role IN ('teacher','school_admin') ORDER BY name`,
	)
		.bind(u.school_id)
		.all();
	return c.json({ teachers: results });
});

centre.post("/teachers", adminOnly, async (c) => {
	const u = c.get("user");
	const body = await c.req.json().catch(() => ({}));
	const email = cleanText(body.email, 254).toLowerCase();
	const name = cleanText(body.name, 100);
	if (!isEmail(email) || !name) return c.json({ error: "bad_request" }, 400);
	const taken = await c.env.DB.prepare("SELECT 1 AS x FROM users WHERE email = ?").bind(email).first();
	if (taken) return c.json({ error: "email_taken" }, 409);
	const role = body.role === "school_admin" ? "school_admin" : "teacher";
	const tempPassword = randomPassword();
	const id = newId();
	await c.env.DB.prepare(
		`INSERT INTO users (id, role, school_id, email, name, pw_hash, must_change_password, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
	)
		.bind(id, role, u.school_id, email, name, await hashPassword(tempPassword), nowIso())
		.run();
	return c.json({ id, tempPassword });
});

async function schoolTeacher(c: any, id: string) {
	const u = c.get("user");
	return c.env.DB.prepare(
		"SELECT id, role FROM users WHERE id = ? AND school_id = ? AND role IN ('teacher','school_admin')",
	)
		.bind(id, u.school_id)
		.first() as Promise<{ id: string; role: string } | null>;
}

centre.patch("/teachers/:id", adminOnly, async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await schoolTeacher(c, id))) return c.json({ error: "not_found" }, 404);
	const body = await c.req.json().catch(() => ({}));
	const sets: string[] = [];
	const args: unknown[] = [];
	if (typeof body.name === "string" && cleanText(body.name, 100)) {
		sets.push("name = ?");
		args.push(cleanText(body.name, 100));
	}
	if (typeof body.active === "boolean") {
		if (id === u.id && !body.active) return c.json({ error: "cannot_disable_self" }, 400);
		sets.push("active = ?");
		args.push(body.active ? 1 : 0);
	}
	if (body.role === "teacher" || body.role === "school_admin") {
		if (id === u.id && body.role !== "school_admin") return c.json({ error: "cannot_demote_self" }, 400);
		sets.push("role = ?");
		args.push(body.role);
	}
	if (sets.length === 0) return c.json({ error: "bad_request" }, 400);
	await c.env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).bind(...args, id).run();
	if (body.active === false) await destroyUserSessions(c, id);
	return c.json({ ok: true });
});

centre.post("/teachers/:id/reset-password", adminOnly, async (c) => {
	const id = c.req.param("id");
	if (!(await schoolTeacher(c, id))) return c.json({ error: "not_found" }, 404);
	const tempPassword = randomPassword();
	await c.env.DB.prepare("UPDATE users SET pw_hash = ?, must_change_password = 1 WHERE id = ?")
		.bind(await hashPassword(tempPassword), id)
		.run();
	await destroyUserSessions(c, id);
	return c.json({ tempPassword });
});

// ---------- groups ----------

centre.get("/groups", async (c) => {
	const u = c.get("user");
	const ids = await groupIdsFor(c, u);
	if (ids.length === 0) return c.json({ groups: [] });
	const marks = ids.map(() => "?").join(",");
	const { results } = await c.env.DB.prepare(
		`SELECT g.id, g.name, g.course,
		        (SELECT COUNT(*) FROM group_members gm JOIN users s ON s.id = gm.user_id
		          WHERE gm.group_id = g.id AND s.role = 'student') AS students,
		        (SELECT GROUP_CONCAT(t.id) FROM group_members gm JOIN users t ON t.id = gm.user_id
		          WHERE gm.group_id = g.id AND t.role IN ('teacher','school_admin')) AS teacher_ids
		   FROM groups g WHERE g.id IN (${marks}) ORDER BY g.course, g.name`,
	)
		.bind(...ids)
		.all<{ teacher_ids: string | null }>();
	return c.json({
		groups: results.map((g) => ({ ...g, teacher_ids: g.teacher_ids ? g.teacher_ids.split(",") : [] })),
	});
});

centre.post("/groups", adminOnly, async (c) => {
	const u = c.get("user");
	const body = await c.req.json().catch(() => ({}));
	const name = cleanText(body.name, 100);
	if (!name) return c.json({ error: "bad_request" }, 400);
	const id = newId();
	await c.env.DB.prepare(
		"INSERT INTO groups (id, school_id, name, course, created_at) VALUES (?, ?, ?, ?, ?)",
	)
		.bind(id, u.school_id, name, cleanText(body.course, 50), nowIso())
		.run();
	return c.json({ id });
});

centre.patch("/groups/:id", adminOnly, async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canManageGroup(c, u, id))) return c.json({ error: "not_found" }, 404);
	const body = await c.req.json().catch(() => ({}));
	const name = cleanText(body.name, 100);
	if (!name) return c.json({ error: "bad_request" }, 400);
	await c.env.DB.prepare("UPDATE groups SET name = ?, course = ? WHERE id = ?")
		.bind(name, cleanText(body.course, 50), id)
		.run();
	return c.json({ ok: true });
});

centre.delete("/groups/:id", adminOnly, async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canManageGroup(c, u, id))) return c.json({ error: "not_found" }, 404);
	await c.env.DB.prepare("DELETE FROM groups WHERE id = ?").bind(id).run();
	return c.json({ ok: true });
});

// Replaces the set of teachers attached to a group.
centre.put("/groups/:id/teachers", adminOnly, async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canManageGroup(c, u, id))) return c.json({ error: "not_found" }, 404);
	const body = await c.req.json().catch(() => ({}));
	const wanted: string[] = Array.isArray(body.teacherIds) ? body.teacherIds.map(String) : [];
	const { results } = await c.env.DB.prepare(
		"SELECT id FROM users WHERE school_id = ? AND role IN ('teacher','school_admin')",
	)
		.bind(u.school_id)
		.all<{ id: string }>();
	const valid = new Set(results.map((r) => r.id));
	const ids = wanted.filter((t) => valid.has(t));
	await c.env.DB.batch([
		c.env.DB.prepare(
			`DELETE FROM group_members WHERE group_id = ?
			  AND user_id IN (SELECT id FROM users WHERE role IN ('teacher','school_admin'))`,
		).bind(id),
		...ids.map((t) =>
			c.env.DB.prepare("INSERT INTO group_members (group_id, user_id) VALUES (?, ?)").bind(id, t),
		),
	]);
	return c.json({ ok: true });
});

// ---------- students ----------

centre.get("/students", async (c) => {
	const u = c.get("user");
	const groupId = c.req.query("groupId");
	if (groupId) {
		if (!(await canManageGroup(c, u, groupId))) return c.json({ error: "not_found" }, 404);
	}
	const ids = groupId ? [groupId] : await groupIdsFor(c, u);
	if (ids.length === 0) return c.json({ students: [] });
	const marks = ids.map(() => "?").join(",");
	const { results } = await c.env.DB.prepare(
		`SELECT s.id, s.name, s.active, s.last_login_at, s.location_allowed,
		        GROUP_CONCAT(gm.group_id) AS group_ids
		   FROM users s JOIN group_members gm ON gm.user_id = s.id
		  WHERE s.role = 'student' AND s.school_id = ? AND gm.group_id IN (${marks})
		  GROUP BY s.id ORDER BY s.name`,
	)
		.bind(u.school_id, ...ids)
		.all<{ group_ids: string }>();
	return c.json({
		students: results.map((s) => ({ ...s, group_ids: s.group_ids.split(",") })),
	});
});

async function createStudent(c: any, schoolId: string, groupId: string, name: string) {
	const code = randomCode(8);
	const id = newId();
	await c.env.DB.batch([
		c.env.DB.prepare(
			`INSERT INTO users (id, role, school_id, name, code_hash, created_at)
			 VALUES (?, 'student', ?, ?, ?, ?)`,
		).bind(id, schoolId, name, await hmacHex(c.env.AUTH_PEPPER, code), nowIso()),
		c.env.DB.prepare("INSERT INTO group_members (group_id, user_id) VALUES (?, ?)").bind(groupId, id),
	]);
	return { id, name, code: formatCode(code) };
}

// Accepts one name or a list (one per line in the UI). Codes are returned once.
centre.post("/students", async (c) => {
	const u = c.get("user");
	const body = await c.req.json().catch(() => ({}));
	const groupId = typeof body.groupId === "string" ? body.groupId : "";
	if (!(await canManageGroup(c, u, groupId))) return c.json({ error: "not_found" }, 404);
	const names: string[] = (Array.isArray(body.names) ? body.names : [body.name])
		.map((n: unknown) => cleanText(n, 100))
		.filter(Boolean)
		.slice(0, 200);
	if (names.length === 0) return c.json({ error: "bad_request" }, 400);
	const created = [];
	for (const name of names) created.push(await createStudent(c, u.school_id!, groupId, name));
	return c.json({ students: created });
});

centre.post("/students/:id/reset-code", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canSeeStudent(c, u, id))) return c.json({ error: "not_found" }, 404);
	const code = randomCode(8);
	await c.env.DB.prepare("UPDATE users SET code_hash = ? WHERE id = ?")
		.bind(await hmacHex(c.env.AUTH_PEPPER, code), id)
		.run();
	await destroyUserSessions(c, id);
	return c.json({ code: formatCode(code) });
});

centre.patch("/students/:id", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canSeeStudent(c, u, id))) return c.json({ error: "not_found" }, 404);
	const body = await c.req.json().catch(() => ({}));
	const sets: string[] = [];
	const args: unknown[] = [];
	if (typeof body.name === "string" && cleanText(body.name, 100)) {
		sets.push("name = ?");
		args.push(cleanText(body.name, 100));
	}
	if (typeof body.active === "boolean") {
		sets.push("active = ?");
		args.push(body.active ? 1 : 0);
	}
	if (typeof body.locationAllowed === "boolean") {
		sets.push("location_allowed = ?", "location_allowed_by = ?", "location_allowed_at = ?");
		args.push(body.locationAllowed ? 1 : 0, u.id, nowIso());
	}
	if (sets.length) {
		await c.env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).bind(...args, id).run();
		if (body.active === false) await destroyUserSessions(c, id);
	}
	// Withdrawing the authorisation also erases the positions already stored.
	if (body.locationAllowed === false) {
		await c.env.DB.prepare(
			`UPDATE submission_plants SET lat = NULL, lng = NULL, accuracy_m = NULL, geo_source = NULL
			  WHERE submission_id IN (SELECT id FROM submissions WHERE student_id = ?)`,
		)
			.bind(id)
			.run();
	}
	return c.json({ ok: true });
});

// Moves a student to another group the caller can manage (replaces memberships).
centre.put("/students/:id/groups", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canSeeStudent(c, u, id))) return c.json({ error: "not_found" }, 404);
	const body = await c.req.json().catch(() => ({}));
	const wanted: string[] = Array.isArray(body.groupIds) ? body.groupIds.map(String) : [];
	const allowed = new Set(await groupIdsFor(c, u));
	const ids = wanted.filter((g) => allowed.has(g));
	if (ids.length === 0) return c.json({ error: "bad_request" }, 400);
	await c.env.DB.batch([
		c.env.DB.prepare("DELETE FROM group_members WHERE user_id = ?").bind(id),
		...ids.map((g) =>
			c.env.DB.prepare("INSERT INTO group_members (group_id, user_id) VALUES (?, ?)").bind(g, id),
		),
	]);
	return c.json({ ok: true });
});

// Permanent removal of a student and everything they submitted (right to erasure).
centre.delete("/students/:id", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canSeeStudent(c, u, id))) return c.json({ error: "not_found" }, 404);
	const { results: photos } = await c.env.DB.prepare(
		`SELECT p.id, p.r2_key FROM photos p
		   JOIN submission_plants sp ON sp.id = p.owner_id AND p.owner_kind = 'submission_plant'
		   JOIN submissions s ON s.id = sp.submission_id
		  WHERE s.student_id = ?`,
	)
		.bind(id)
		.all<{ id: string; r2_key: string }>();
	await deleteStored(c.env, photos.map((p) => p.r2_key));
	await c.env.DB.batch([
		c.env.DB.prepare(
			`DELETE FROM photos WHERE owner_kind = 'submission_plant' AND owner_id IN
			   (SELECT sp.id FROM submission_plants sp JOIN submissions s ON s.id = sp.submission_id
			     WHERE s.student_id = ?)`,
		).bind(id),
		c.env.DB.prepare("DELETE FROM submissions WHERE student_id = ?").bind(id),
		c.env.DB.prepare("DELETE FROM users WHERE id = ? AND role = 'student'").bind(id),
	]);
	return c.json({ ok: true });
});

export default centre;
