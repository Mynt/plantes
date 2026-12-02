import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { requireRole } from "../auth.ts";
import { studentHasList } from "../access.ts";
import { cleanText, newId, nowIso } from "../util.ts";
import { deleteStored } from "../storage.ts";

// Everything a student does: see assigned lists, build a submission, send it.
const student = new Hono<AppEnv>();
student.use("*", requireRole("student"));

const num = (v: unknown, min: number, max: number): number | null =>
	typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;

async function mySubmission(c: any, id: string) {
	const u = c.get("user");
	return c.env.DB.prepare("SELECT * FROM submissions WHERE id = ? AND student_id = ?")
		.bind(id, u.id)
		.first() as Promise<Record<string, any> | null>;
}

student.get("/lists", async (c) => {
	const u = c.get("user");
	const { results } = await c.env.DB.prepare(
		`SELECT DISTINCT l.id, l.title, l.description,
		        s.id AS submission_id, s.status, s.complete, s.grade
		   FROM plant_lists l
		   JOIN list_groups lg ON lg.list_id = l.id
		   JOIN group_members gm ON gm.group_id = lg.group_id
		   LEFT JOIN submissions s ON s.list_id = l.id AND s.student_id = ?1
		  WHERE l.published = 1 AND gm.user_id = ?1 AND l.school_id = ?2
		  ORDER BY l.created_at DESC`,
	)
		.bind(u.id, u.school_id)
		.all();
	return c.json({ lists: results });
});

student.get("/submissions", async (c) => {
	const u = c.get("user");
	const { results } = await c.env.DB.prepare(
		`SELECT s.id, s.list_id, s.title, s.status, s.complete, s.grade, s.observed_on, s.created_at,
		        (SELECT COUNT(*) FROM submission_plants sp WHERE sp.submission_id = s.id) AS plants
		   FROM submissions s WHERE s.student_id = ? ORDER BY s.created_at DESC`,
	)
		.bind(u.id)
		.all();
	return c.json({ submissions: results });
});

// Creates the draft for a list (one per list) or a free-form submission.
student.post("/submissions", async (c) => {
	const u = c.get("user");
	const body = await c.req.json().catch(() => ({}));
	const listId = typeof body.listId === "string" ? body.listId : null;
	const id = newId();
	if (listId) {
		if (!(await studentHasList(c, u, listId))) return c.json({ error: "not_found" }, 404);
		const existing = await c.env.DB.prepare("SELECT id FROM submissions WHERE student_id = ? AND list_id = ?")
			.bind(u.id, listId)
			.first<{ id: string }>();
		if (existing) return c.json({ id: existing.id });
		const { results: plants } = await c.env.DB.prepare(
			"SELECT id FROM list_plants WHERE list_id = ? ORDER BY position",
		)
			.bind(listId)
			.all<{ id: string }>();
		await c.env.DB.batch([
			c.env.DB.prepare(
				`INSERT INTO submissions (id, school_id, student_id, list_id, created_at) VALUES (?, ?, ?, ?, ?)`,
			).bind(id, u.school_id, u.id, listId, nowIso()),
			...plants.map((p) =>
				c.env.DB.prepare(
					"INSERT INTO submission_plants (id, submission_id, list_plant_id) VALUES (?, ?, ?)",
				).bind(newId(), id, p.id),
			),
		]);
		return c.json({ id });
	}
	await c.env.DB.prepare(
		"INSERT INTO submissions (id, school_id, student_id, title, observed_on, created_at) VALUES (?, ?, ?, ?, ?, ?)",
	)
		.bind(id, u.school_id, u.id, cleanText(body.title, 150), cleanText(body.observedOn, 10) || null, nowIso())
		.run();
	return c.json({ id });
});

student.get("/submissions/:id", async (c) => {
	const sub = await mySubmission(c, c.req.param("id"));
	if (!sub) return c.json({ error: "not_found" }, 404);
	const graded = sub.status === "graded";
	const { results: plants } = await c.env.DB.prepare(
		`SELECT sp.id, sp.list_plant_id, sp.proposed_name, sp.habitat, sp.notes, sp.lat, sp.lng,
		        sp.accuracy_m, sp.geo_source, sp.taken_at,
		        lp.name AS list_plant_name,
		        sp.review_status, sp.correct_name, sp.review_comment, sp.score
		   FROM submission_plants sp LEFT JOIN list_plants lp ON lp.id = sp.list_plant_id
		  WHERE sp.submission_id = ? ORDER BY lp.position, sp.id`,
	)
		.bind(sub.id)
		.all<Record<string, any>>();
	const { results: photoRows } = await c.env.DB.prepare(
		`SELECT id, owner_id FROM photos WHERE owner_kind = 'submission_plant'
		   AND owner_id IN (SELECT id FROM submission_plants WHERE submission_id = ?) ORDER BY created_at`,
	)
		.bind(sub.id)
		.all<{ id: string; owner_id: string }>();
	let list: Record<string, any> | null = null;
	let referencePhotos: Record<string, string[]> = {};
	if (sub.list_id) {
		list = await c.env.DB.prepare("SELECT id, title, description, revealed FROM plant_lists WHERE id = ?")
			.bind(sub.list_id)
			.first();
		if (list?.revealed && sub.complete) {
			const { results: refs } = await c.env.DB.prepare(
				`SELECT p.id, p.owner_id FROM photos p WHERE p.owner_kind = 'list_plant'
				   AND p.owner_id IN (SELECT id FROM list_plants WHERE list_id = ?) ORDER BY p.created_at`,
			)
				.bind(sub.list_id)
				.all<{ id: string; owner_id: string }>();
			for (const r of refs) (referencePhotos[r.owner_id] ??= []).push(r.id);
		}
	}
	return c.json({
		submission: {
			id: sub.id,
			list_id: sub.list_id,
			title: sub.title,
			observed_on: sub.observed_on,
			status: sub.status,
			complete: sub.complete,
			grade: graded ? sub.grade : null,
			teacher_comment: graded ? sub.teacher_comment : "",
		},
		list,
		referencePhotos,
		plants: plants.map((p) => ({
			...p,
			photoIds: photoRows.filter((ph) => ph.owner_id === p.id).map((ph) => ph.id),
			// Teacher feedback stays hidden until the submission is graded.
			review_status: graded ? p.review_status : "pending",
			correct_name: graded ? p.correct_name : "",
			review_comment: graded ? p.review_comment : "",
			score: graded ? p.score : null,
		})),
	});
});

student.patch("/submissions/:id", async (c) => {
	const sub = await mySubmission(c, c.req.param("id"));
	if (!sub) return c.json({ error: "not_found" }, 404);
	if (sub.status === "graded") return c.json({ error: "locked" }, 409);
	const body = await c.req.json().catch(() => ({}));
	await c.env.DB.prepare("UPDATE submissions SET title = ?, observed_on = ? WHERE id = ?")
		.bind(cleanText(body.title, 150), cleanText(body.observedOn, 10) || null, sub.id)
		.run();
	return c.json({ ok: true });
});

// Free-form submissions can have extra plants; list submissions are fixed.
student.post("/submissions/:id/plants", async (c) => {
	const sub = await mySubmission(c, c.req.param("id"));
	if (!sub) return c.json({ error: "not_found" }, 404);
	if (sub.status === "graded") return c.json({ error: "locked" }, 409);
	if (sub.list_id) return c.json({ error: "list_submission" }, 409);
	const id = newId();
	await c.env.DB.prepare("INSERT INTO submission_plants (id, submission_id) VALUES (?, ?)")
		.bind(id, sub.id)
		.run();
	return c.json({ id });
});

student.put("/submissions/:id/plants/:plantId", async (c) => {
	const sub = await mySubmission(c, c.req.param("id"));
	if (!sub) return c.json({ error: "not_found" }, 404);
	if (sub.status === "graded") return c.json({ error: "locked" }, 409);
	const body = await c.req.json().catch(() => ({}));
	const source = ["gps", "exif", "manual"].includes(body.geoSource) ? body.geoSource : null;
	const lat = num(body.lat, -90, 90);
	const lng = num(body.lng, -180, 180);
	// Without the guardians' authorisation no position is ever stored.
	const hasPoint = c.get("user").location_allowed === 1 && lat !== null && lng !== null && source !== null;
	const res = await c.env.DB.prepare(
		`UPDATE submission_plants
		    SET proposed_name = ?, habitat = ?, notes = ?, lat = ?, lng = ?, accuracy_m = ?,
		        geo_source = ?, taken_at = ?
		  WHERE id = ? AND submission_id = ?`,
	)
		.bind(
			cleanText(body.proposedName, 100),
			cleanText(body.habitat, 200),
			cleanText(body.notes, 1000),
			hasPoint ? lat : null,
			hasPoint ? lng : null,
			hasPoint ? num(body.accuracyM, 0, 1_000_000) : null,
			hasPoint ? source : null,
			cleanText(body.takenAt, 40) || null,
			c.req.param("plantId"),
			sub.id,
		)
		.run();
	if (!res.meta.changes) return c.json({ error: "not_found" }, 404);
	return c.json({ ok: true });
});

student.delete("/submissions/:id/plants/:plantId", async (c) => {
	const sub = await mySubmission(c, c.req.param("id"));
	if (!sub) return c.json({ error: "not_found" }, 404);
	if (sub.status === "graded") return c.json({ error: "locked" }, 409);
	if (sub.list_id) return c.json({ error: "list_submission" }, 409);
	const plantId = c.req.param("plantId");
	const { results: ph } = await c.env.DB.prepare(
		`SELECT r2_key FROM photos WHERE owner_kind = 'submission_plant' AND owner_id = ?`,
	)
		.bind(plantId)
		.all<{ r2_key: string }>();
	await deleteStored(c.env, ph.map((p) => p.r2_key));
	await c.env.DB.batch([
		c.env.DB.prepare("DELETE FROM photos WHERE owner_kind = 'submission_plant' AND owner_id = ?").bind(plantId),
		c.env.DB.prepare("DELETE FROM submission_plants WHERE id = ? AND submission_id = ?").bind(plantId, sub.id),
	]);
	return c.json({ ok: true });
});

// Marks the submission as sent. For a list it is "complete" when every plant
// has a proposed name and at least one photo. Can be re-sent until it is graded.
student.post("/submissions/:id/submit", async (c) => {
	const sub = await mySubmission(c, c.req.param("id"));
	if (!sub) return c.json({ error: "not_found" }, 404);
	if (sub.status === "graded") return c.json({ error: "locked" }, 409);
	const { results } = await c.env.DB.prepare(
		`SELECT sp.proposed_name,
		        (SELECT COUNT(*) FROM photos p WHERE p.owner_kind = 'submission_plant' AND p.owner_id = sp.id) AS photos
		   FROM submission_plants sp WHERE sp.submission_id = ?`,
	)
		.bind(sub.id)
		.all<{ proposed_name: string; photos: number }>();
	const filled = results.filter((p) => p.proposed_name.trim() && p.photos > 0);
	if (filled.length === 0) return c.json({ error: "nothing_to_submit" }, 400);
	const complete = sub.list_id ? (filled.length === results.length ? 1 : 0) : 0;
	await c.env.DB.prepare(
		"UPDATE submissions SET status = 'submitted', complete = ?, submitted_at = ? WHERE id = ?",
	)
		.bind(complete, nowIso(), sub.id)
		.run();
	return c.json({ ok: true, complete: complete === 1 });
});

export default student;
