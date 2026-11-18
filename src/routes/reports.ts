import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { requireRole } from "../auth.ts";
import { canManageGroup, canReadList, canSeeStudent } from "../access.ts";

// Score reports at four levels: student, group, school and list. Add
// `?format=csv` to any of them to download a spreadsheet-friendly file.
const reports = new Hono<AppEnv>();
reports.use("*", requireRole("sysadmin", "school_admin", "teacher"));

function csvCell(v: unknown): string {
	const s = v === null || v === undefined ? "" : String(v);
	return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function respond(c: any, filename: string, columns: { key: string; label: string }[], rows: Record<string, any>[], extra: object = {}) {
	if (c.req.query("format") === "csv") {
		const lines = [columns.map((col) => csvCell(col.label)).join(";")];
		for (const r of rows) lines.push(columns.map((col) => csvCell(r[col.key])).join(";"));
		return new Response("﻿" + lines.join("\r\n"), {
			headers: {
				"content-type": "text/csv; charset=utf-8",
				"content-disposition": `attachment; filename="${filename}.csv"`,
			},
		});
	}
	return c.json({ columns, rows, ...extra });
}

const round1 = (n: number | null) => (n === null || n === undefined ? null : Math.round(n * 10) / 10);

// Per-student aggregate, reused by the student, group and list reports.
const STUDENT_STATS = `
	u.id AS student_id, u.name AS student,
	(SELECT COUNT(DISTINCT l.id) FROM plant_lists l
	   JOIN list_groups lg ON lg.list_id = l.id JOIN group_members gm ON gm.group_id = lg.group_id
	  WHERE gm.user_id = u.id AND l.published = 1) AS lists_assigned,
	(SELECT COUNT(*) FROM submissions s WHERE s.student_id = u.id AND s.list_id IS NOT NULL
	   AND s.status IN ('submitted','graded')) AS lists_submitted,
	(SELECT COUNT(*) FROM submissions s WHERE s.student_id = u.id AND s.status = 'graded') AS graded,
	(SELECT AVG(s.grade) FROM submissions s WHERE s.student_id = u.id AND s.status = 'graded'
	   AND s.grade IS NOT NULL) AS avg_grade,
	(SELECT COUNT(*) FROM submission_plants sp JOIN submissions s ON s.id = sp.submission_id
	  WHERE s.student_id = u.id AND s.status = 'graded' AND sp.review_status = 'correct') AS plants_correct,
	(SELECT COUNT(*) FROM submission_plants sp JOIN submissions s ON s.id = sp.submission_id
	  WHERE s.student_id = u.id AND s.status = 'graded' AND sp.review_status = 'partial') AS plants_partial,
	(SELECT COUNT(*) FROM submission_plants sp JOIN submissions s ON s.id = sp.submission_id
	  WHERE s.student_id = u.id AND s.status = 'graded' AND sp.review_status = 'incorrect') AS plants_incorrect`;

const STUDENT_COLUMNS = [
	{ key: "student", label: "Alumne" },
	{ key: "lists_assigned", label: "Llistats assignats" },
	{ key: "lists_submitted", label: "Llistats entregats" },
	{ key: "graded", label: "Corregits" },
	{ key: "avg_grade", label: "Nota mitjana" },
	{ key: "plants_correct", label: "Correctes" },
	{ key: "plants_partial", label: "Parcials" },
	{ key: "plants_incorrect", label: "Incorrectes" },
];

function tidy(rows: Record<string, any>[]) {
	return rows.map((r) => ({ ...r, avg_grade: round1(r.avg_grade) }));
}

reports.get("/student/:id", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (u.role === "sysadmin" || !(await canSeeStudent(c, u, id))) return c.json({ error: "not_found" }, 404);
	const { results: summary } = await c.env.DB.prepare(`SELECT ${STUDENT_STATS} FROM users u WHERE u.id = ?`)
		.bind(id)
		.all();
	const { results: subs } = await c.env.DB.prepare(
		`SELECT COALESCE(l.title, NULLIF(s.title, ''), '(lliure)') AS entrega, s.status, s.complete,
		        s.grade, s.submitted_at,
		        (SELECT COUNT(*) FROM submission_plants sp WHERE sp.submission_id = s.id AND sp.review_status = 'correct') AS correctes,
		        (SELECT COUNT(*) FROM submission_plants sp WHERE sp.submission_id = s.id) AS plantes
		   FROM submissions s LEFT JOIN plant_lists l ON l.id = s.list_id
		  WHERE s.student_id = ? AND s.status IN ('submitted','graded') ORDER BY s.submitted_at DESC`,
	)
		.bind(id)
		.all();
	const columns = [
		{ key: "entrega", label: "Entrega" },
		{ key: "status", label: "Estat" },
		{ key: "grade", label: "Nota" },
		{ key: "correctes", label: "Plantes correctes" },
		{ key: "plantes", label: "Plantes" },
		{ key: "submitted_at", label: "Data d'entrega" },
	];
	return respond(c, "informe-alumne", columns, subs, { summary: tidy(summary)[0] });
});

reports.get("/group/:id", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (u.role === "sysadmin" || !(await canManageGroup(c, u, id))) return c.json({ error: "not_found" }, 404);
	const { results } = await c.env.DB.prepare(
		`SELECT ${STUDENT_STATS} FROM users u JOIN group_members gm ON gm.user_id = u.id
		  WHERE gm.group_id = ? AND u.role = 'student' ORDER BY u.name`,
	)
		.bind(id)
		.all<Record<string, any>>();
	const rows = tidy(results);
	const graded = rows.filter((r) => r.avg_grade !== null);
	const average = graded.length ? round1(graded.reduce((a, r) => a + (r.avg_grade ?? 0), 0) / graded.length) : null;
	return respond(c, "informe-grup", STUDENT_COLUMNS, rows, { average, students: rows.length });
});

reports.get("/list/:id", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (u.role === "sysadmin" || !(await canReadList(c, u, id))) return c.json({ error: "not_found" }, 404);
	const { results } = await c.env.DB.prepare(
		`SELECT u.name AS student, s.status, s.complete, s.grade, s.submitted_at,
		        (SELECT COUNT(*) FROM submission_plants sp WHERE sp.submission_id = s.id AND sp.review_status = 'correct') AS correctes,
		        (SELECT COUNT(*) FROM submission_plants sp WHERE sp.submission_id = s.id AND sp.review_status = 'incorrect') AS incorrectes
		   FROM users u
		   JOIN group_members gm ON gm.user_id = u.id
		   JOIN list_groups lg ON lg.group_id = gm.group_id AND lg.list_id = ?1
		   LEFT JOIN submissions s ON s.student_id = u.id AND s.list_id = ?1
		  WHERE u.role = 'student' GROUP BY u.id ORDER BY u.name`,
	)
		.bind(id)
		.all();
	const columns = [
		{ key: "student", label: "Alumne" },
		{ key: "status", label: "Estat" },
		{ key: "grade", label: "Nota" },
		{ key: "correctes", label: "Correctes" },
		{ key: "incorrectes", label: "Incorrectes" },
		{ key: "submitted_at", label: "Data d'entrega" },
	];
	return respond(c, "informe-llistat", columns, results);
});

// School report: one row per group. The system administrator may read it for
// any school; because it only contains aggregates, no student names are exposed.
reports.get("/school/:id?", async (c) => {
	const u = c.get("user");
	const schoolId = u.role === "sysadmin" ? c.req.param("id") : u.school_id;
	if (!schoolId || (u.role === "teacher") || (u.role === "school_admin" && c.req.param("id") && c.req.param("id") !== u.school_id)) {
		return c.json({ error: "forbidden" }, 403);
	}
	const { results } = await c.env.DB.prepare(
		`SELECT g.id AS group_id, g.name AS grup, g.course AS curs,
		        (SELECT COUNT(*) FROM group_members gm JOIN users s ON s.id = gm.user_id
		          WHERE gm.group_id = g.id AND s.role = 'student') AS alumnes,
		        (SELECT COUNT(*) FROM submissions s WHERE s.status = 'graded' AND s.student_id IN
		          (SELECT user_id FROM group_members WHERE group_id = g.id)) AS corregits,
		        (SELECT AVG(s.grade) FROM submissions s WHERE s.status = 'graded' AND s.grade IS NOT NULL
		           AND s.student_id IN (SELECT user_id FROM group_members WHERE group_id = g.id)) AS nota_mitjana,
		        (SELECT COUNT(*) FROM submission_plants sp JOIN submissions s ON s.id = sp.submission_id
		          WHERE s.status = 'graded' AND sp.review_status = 'correct' AND s.student_id IN
		            (SELECT user_id FROM group_members WHERE group_id = g.id)) AS plantes_correctes,
		        (SELECT COUNT(*) FROM submission_plants sp JOIN submissions s ON s.id = sp.submission_id
		          WHERE s.status = 'graded' AND sp.review_status IN ('correct','partial','incorrect') AND s.student_id IN
		            (SELECT user_id FROM group_members WHERE group_id = g.id)) AS plantes_corregides
		   FROM groups g WHERE g.school_id = ? ORDER BY g.course, g.name`,
	)
		.bind(schoolId)
		.all<Record<string, any>>();
	const rows = results.map((r) => ({
		...r,
		nota_mitjana: round1(r.nota_mitjana),
		encert: r.plantes_corregides ? Math.round((r.plantes_correctes / r.plantes_corregides) * 100) : null,
	}));
	const columns = [
		{ key: "grup", label: "Grup" },
		{ key: "curs", label: "Curs" },
		{ key: "alumnes", label: "Alumnes" },
		{ key: "corregits", label: "Entregues corregides" },
		{ key: "nota_mitjana", label: "Nota mitjana" },
		{ key: "encert", label: "% encert" },
	];
	return respond(c, "informe-centre", columns, rows);
});

export default reports;
