import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { requireRole } from "../auth.ts";
import { canManageGroup, canSeeSubmission, groupIdsFor } from "../access.ts";
import { cleanText, nowIso } from "../util.ts";

// Teacher-side correction of student submissions.
const review = new Hono<AppEnv>();
review.use("*", requireRole("school_admin", "teacher"));

const STATUS_SCORE: Record<string, number | null> = {
	pending: null,
	correct: 1,
	partial: 0.5,
	incorrect: 0,
};

review.get("/submissions", async (c) => {
	const u = c.get("user");
	const groupId = c.req.query("groupId");
	const listId = c.req.query("listId");
	const status = c.req.query("status");
	let groupIds: string[];
	if (groupId) {
		if (!(await canManageGroup(c, u, groupId))) return c.json({ error: "not_found" }, 404);
		groupIds = [groupId];
	} else {
		groupIds = await groupIdsFor(c, u);
	}
	if (groupIds.length === 0) return c.json({ submissions: [] });
	const marks = groupIds.map(() => "?").join(",");
	const where = [`s.school_id = ?`, `s.status IN ('submitted','graded')`,
		`s.student_id IN (SELECT user_id FROM group_members WHERE group_id IN (${marks}))`];
	const args: unknown[] = [u.school_id, ...groupIds];
	if (listId) {
		where.push("s.list_id = ?");
		args.push(listId);
	}
	if (status === "submitted" || status === "graded") {
		where.push("s.status = ?");
		args.push(status);
	}
	const { results } = await c.env.DB.prepare(
		`SELECT s.id, s.title, s.status, s.complete, s.grade, s.submitted_at, s.list_id,
		        u.name AS student_name, l.title AS list_title,
		        (SELECT g.name FROM group_members gm JOIN groups g ON g.id = gm.group_id
		          WHERE gm.user_id = s.student_id LIMIT 1) AS group_name
		   FROM submissions s JOIN users u ON u.id = s.student_id
		   LEFT JOIN plant_lists l ON l.id = s.list_id
		  WHERE ${where.join(" AND ")} ORDER BY s.submitted_at DESC LIMIT 500`,
	)
		.bind(...args)
		.all();
	return c.json({ submissions: results });
});

review.get("/submissions/:id", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canSeeSubmission(c, u, id))) return c.json({ error: "not_found" }, 404);
	const sub = await c.env.DB.prepare(
		`SELECT s.id, s.title, s.observed_on, s.status, s.complete, s.grade, s.teacher_comment,
		        s.submitted_at, s.list_id, u.name AS student_name, l.title AS list_title
		   FROM submissions s JOIN users u ON u.id = s.student_id
		   LEFT JOIN plant_lists l ON l.id = s.list_id WHERE s.id = ?`,
	)
		.bind(id)
		.first();
	const { results: plants } = await c.env.DB.prepare(
		`SELECT sp.id, sp.list_plant_id, sp.proposed_name, sp.habitat, sp.notes, sp.lat, sp.lng,
		        sp.accuracy_m, sp.geo_source, sp.taken_at, lp.name AS list_plant_name,
		        sp.review_status, sp.correct_name, sp.review_comment, sp.score
		   FROM submission_plants sp LEFT JOIN list_plants lp ON lp.id = sp.list_plant_id
		  WHERE sp.submission_id = ? ORDER BY lp.position, sp.id`,
	)
		.bind(id)
		.all<Record<string, any>>();
	const { results: photoRows } = await c.env.DB.prepare(
		`SELECT id, owner_id FROM photos WHERE owner_kind = 'submission_plant'
		   AND owner_id IN (SELECT id FROM submission_plants WHERE submission_id = ?) ORDER BY created_at`,
	)
		.bind(id)
		.all<{ id: string; owner_id: string }>();
	return c.json({
		submission: sub,
		plants: plants.map((p) => ({
			...p,
			photoIds: photoRows.filter((ph) => ph.owner_id === p.id).map((ph) => ph.id),
		})),
	});
});

// Saves the per-plant review and the overall grade. `finalize` releases the
// result to the student (status becomes 'graded' and the submission is locked).
review.put("/submissions/:id/grade", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canSeeSubmission(c, u, id))) return c.json({ error: "not_found" }, 404);
	const body = await c.req.json().catch(() => ({}));
	const sub = await c.env.DB.prepare("SELECT list_id, status FROM submissions WHERE id = ?")
		.bind(id)
		.first<{ list_id: string | null; status: string }>();
	if (!sub || sub.status === "draft") return c.json({ error: "not_submitted" }, 409);

	const { results: existing } = await c.env.DB.prepare(
		"SELECT id, proposed_name FROM submission_plants WHERE submission_id = ?",
	)
		.bind(id)
		.all<{ id: string; proposed_name: string }>();
	const byId = new Map(existing.map((p) => [p.id, p]));
	const reviewed: { id: string; status: string; score: number | null }[] = [];
	const stmts = [];
	for (const item of Array.isArray(body.plants) ? body.plants : []) {
		if (!byId.has(item?.id)) continue;
		const status = item.reviewStatus in STATUS_SCORE ? item.reviewStatus : "pending";
		let score = STATUS_SCORE[status];
		if (typeof item.score === "number" && Number.isFinite(item.score)) {
			score = Math.min(1, Math.max(0, item.score));
		}
		reviewed.push({ id: item.id, status, score });
		stmts.push(
			c.env.DB.prepare(
				`UPDATE submission_plants SET review_status = ?, correct_name = ?, review_comment = ?, score = ?
				  WHERE id = ? AND submission_id = ?`,
			).bind(status, cleanText(item.correctName, 100), cleanText(item.comment, 1000), score, item.id, id),
		);
	}

	// Overall grade: explicit value wins, otherwise average plant score scaled to 0-10.
	let grade: number | null = null;
	if (typeof body.grade === "number" && Number.isFinite(body.grade)) {
		grade = Math.round(Math.min(10, Math.max(0, body.grade)) * 10) / 10;
	} else {
		let total = 0;
		let denominator = 0;
		if (sub.list_id) {
			const n = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM list_plants WHERE list_id = ?")
				.bind(sub.list_id)
				.first<{ n: number }>();
			denominator = n?.n ?? 0;
		}
		const scoreById = new Map(reviewed.map((r) => [r.id, r.score]));
		const { results: current } = await c.env.DB.prepare(
			"SELECT id, proposed_name, score FROM submission_plants WHERE submission_id = ?",
		)
			.bind(id)
			.all<{ id: string; proposed_name: string; score: number | null }>();
		for (const p of current) {
			const s = scoreById.has(p.id) ? scoreById.get(p.id)! : p.score;
			if (s !== null && s !== undefined) total += s;
			if (!sub.list_id && p.proposed_name.trim()) denominator += 1;
		}
		if (denominator > 0) grade = Math.round((total / denominator) * 100) / 10;
	}

	const finalize = body.finalize === true;
	stmts.push(
		c.env.DB.prepare(
			`UPDATE submissions SET grade = ?, teacher_comment = ?, graded_by = ?, graded_at = ?,
			        status = CASE WHEN ? THEN 'graded' ELSE status END
			  WHERE id = ?`,
		).bind(grade, cleanText(body.teacherComment, 2000), u.id, nowIso(), finalize ? 1 : 0, id),
	);
	await c.env.DB.batch(stmts);
	return c.json({ ok: true, grade });
});

// Re-opens a graded submission so the student can edit and the teacher re-grade.
review.post("/submissions/:id/reopen", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canSeeSubmission(c, u, id))) return c.json({ error: "not_found" }, 404);
	await c.env.DB.prepare("UPDATE submissions SET status = 'submitted' WHERE id = ? AND status = 'graded'")
		.bind(id)
		.run();
	return c.json({ ok: true });
});

export default review;
