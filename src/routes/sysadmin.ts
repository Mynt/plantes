import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { destroyUserSessions, requireRole } from "../auth.ts";
import { blobBytes } from "../storage.ts";
import {
	cleanText,
	hashPassword,
	isEmail,
	newId,
	nowIso,
	randomPassword,
} from "../util.ts";

const sysadmin = new Hono<AppEnv>();
sysadmin.use("*", requireRole("sysadmin"));

sysadmin.get("/schools", async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT s.id, s.name, s.active, s.created_at,
		        (SELECT COUNT(*) FROM users u WHERE u.school_id = s.id AND u.role = 'school_admin') AS admins,
		        (SELECT COUNT(*) FROM users u WHERE u.school_id = s.id AND u.role = 'teacher') AS teachers,
		        (SELECT COUNT(*) FROM users u WHERE u.school_id = s.id AND u.role = 'student') AS students,
		        (SELECT COUNT(*) FROM groups g WHERE g.school_id = s.id) AS groups
		   FROM schools s ORDER BY s.name`,
	).all();
	return c.json({ schools: results });
});

sysadmin.post("/schools", async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const name = cleanText(body.name, 150);
	if (!name) return c.json({ error: "bad_request" }, 400);
	const id = newId();
	await c.env.DB.prepare("INSERT INTO schools (id, name, created_at) VALUES (?, ?, ?)")
		.bind(id, name, nowIso())
		.run();
	return c.json({ id });
});

sysadmin.patch("/schools/:id", async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const sets: string[] = [];
	const args: unknown[] = [];
	if (typeof body.name === "string" && cleanText(body.name, 150)) {
		sets.push("name = ?");
		args.push(cleanText(body.name, 150));
	}
	if (typeof body.active === "boolean") {
		sets.push("active = ?");
		args.push(body.active ? 1 : 0);
	}
	if (sets.length === 0) return c.json({ error: "bad_request" }, 400);
	await c.env.DB.prepare(`UPDATE schools SET ${sets.join(", ")} WHERE id = ?`)
		.bind(...args, c.req.param("id"))
		.run();
	return c.json({ ok: true });
});

sysadmin.get("/schools/:id/admins", async (c) => {
	const { results } = await c.env.DB.prepare(
		`SELECT id, email, name, active, last_login_at FROM users
		  WHERE school_id = ? AND role = 'school_admin' ORDER BY name`,
	)
		.bind(c.req.param("id"))
		.all();
	return c.json({ admins: results });
});

// Creates the school's data administrator. The temporary password is shown once
// and must be changed at first sign-in.
sysadmin.post("/schools/:id/admins", async (c) => {
	const schoolId = c.req.param("id");
	const school = await c.env.DB.prepare("SELECT id FROM schools WHERE id = ?").bind(schoolId).first();
	if (!school) return c.json({ error: "not_found" }, 404);
	const body = await c.req.json().catch(() => ({}));
	const email = cleanText(body.email, 254).toLowerCase();
	const name = cleanText(body.name, 100);
	if (!isEmail(email) || !name) return c.json({ error: "bad_request" }, 400);
	const taken = await c.env.DB.prepare("SELECT 1 AS x FROM users WHERE email = ?").bind(email).first();
	if (taken) return c.json({ error: "email_taken" }, 409);
	const tempPassword = randomPassword();
	const id = newId();
	await c.env.DB.prepare(
		`INSERT INTO users (id, role, school_id, email, name, pw_hash, must_change_password, created_at)
		 VALUES (?, 'school_admin', ?, ?, ?, ?, 1, ?)`,
	)
		.bind(id, schoolId, email, name, await hashPassword(tempPassword), nowIso())
		.run();
	return c.json({ id, tempPassword });
});

sysadmin.post("/admins/:id/reset-password", async (c) => {
	const id = c.req.param("id");
	const target = await c.env.DB.prepare("SELECT id FROM users WHERE id = ? AND role = 'school_admin'")
		.bind(id)
		.first();
	if (!target) return c.json({ error: "not_found" }, 404);
	const tempPassword = randomPassword();
	await c.env.DB.prepare("UPDATE users SET pw_hash = ?, must_change_password = 1 WHERE id = ?")
		.bind(await hashPassword(tempPassword), id)
		.run();
	await destroyUserSessions(c, id);
	return c.json({ tempPassword });
});

sysadmin.patch("/admins/:id", async (c) => {
	const id = c.req.param("id");
	const body = await c.req.json().catch(() => ({}));
	if (typeof body.active !== "boolean") return c.json({ error: "bad_request" }, 400);
	await c.env.DB.prepare("UPDATE users SET active = ? WHERE id = ? AND role = 'school_admin'")
		.bind(body.active ? 1 : 0, id)
		.run();
	if (!body.active) await destroyUserSessions(c, id);
	return c.json({ ok: true });
});

// Moves photos stored in D1 (fallback mode) to R2 once the bucket is bound.
// Call repeatedly until `remaining` is 0.
sysadmin.post("/photos-to-r2", async (c) => {
	if (!c.env.PHOTOS) return c.json({ error: "r2_not_bound" }, 409);
	const { results } = await c.env.DB.prepare(
		`SELECT p.id, p.owner_kind, p.owner_id, p.school_id, p.content_type, b.data
		   FROM photos p JOIN photo_blobs b ON b.photo_id = p.id
		  WHERE p.r2_key LIKE 'd1:%' LIMIT 20`,
	).all<{ id: string; owner_kind: string; owner_id: string; school_id: string; content_type: string; data: ArrayBuffer | number[] }>();
	for (const p of results) {
		const key = `${p.school_id}/${p.owner_kind}/${p.owner_id}/${p.id}`;
		await c.env.PHOTOS.put(key, blobBytes(p.data), { httpMetadata: { contentType: p.content_type } });
		await c.env.DB.batch([
			c.env.DB.prepare("UPDATE photos SET r2_key = ? WHERE id = ?").bind(key, p.id),
			c.env.DB.prepare("DELETE FROM photo_blobs WHERE photo_id = ?").bind(p.id),
		]);
	}
	const left = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM photos WHERE r2_key LIKE 'd1:%'").first<{ n: number }>();
	return c.json({ moved: results.length, remaining: left?.n ?? 0 });
});

export default sysadmin;
