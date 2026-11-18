import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { requireRole } from "../auth.ts";
import { canEditList, canReadList, canSeeSubmission, studentHasList } from "../access.ts";
import { newId, nowIso } from "../util.ts";
import { deleteStored, maxPhotoBytes, readPhoto, storePhoto } from "../storage.ts";

const MAX_PHOTOS_PER_PLANT = 6;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

const photos = new Hono<AppEnv>();
photos.use("*", requireRole("school_admin", "teacher", "student"));

// Upload one photo. kind = 'submission_plant' (student) or 'list_plant' (teacher reference).
photos.post("/:kind/:ownerId", async (c) => {
	const user = c.get("user");
	const kind = c.req.param("kind");
	const ownerId = c.req.param("ownerId");

	let schoolId: string;
	if (kind === "submission_plant") {
		const row = await c.env.DB.prepare(
			`SELECT s.id AS submission_id, s.student_id, s.status, s.school_id
			   FROM submission_plants sp JOIN submissions s ON s.id = sp.submission_id
			  WHERE sp.id = ?`,
		)
			.bind(ownerId)
			.first<{ student_id: string; status: string; school_id: string }>();
		if (!row || user.role !== "student" || row.student_id !== user.id) {
			return c.json({ error: "not_found" }, 404);
		}
		if (row.status === "graded") return c.json({ error: "locked" }, 409);
		schoolId = row.school_id;
	} else if (kind === "list_plant") {
		const row = await c.env.DB.prepare("SELECT list_id FROM list_plants WHERE id = ?")
			.bind(ownerId)
			.first<{ list_id: string }>();
		if (!row || user.role === "student" || !(await canEditList(c, user, row.list_id))) {
			return c.json({ error: "not_found" }, 404);
		}
		schoolId = user.school_id!;
	} else {
		return c.json({ error: "not_found" }, 404);
	}

	const count = await c.env.DB.prepare(
		"SELECT COUNT(*) AS n FROM photos WHERE owner_kind = ? AND owner_id = ?",
	)
		.bind(kind, ownerId)
		.first<{ n: number }>();
	if ((count?.n ?? 0) >= MAX_PHOTOS_PER_PLANT) return c.json({ error: "too_many_photos" }, 409);

	const form = await c.req.formData().catch(() => null);
	const file = form?.get("file");
	if (!(file instanceof File)) return c.json({ error: "bad_request" }, 400);
	if (!ALLOWED_TYPES.includes(file.type)) return c.json({ error: "bad_type" }, 415);
	if (file.size > maxPhotoBytes(c.env)) return c.json({ error: "too_large" }, 413);

	const id = newId();
	const key = `${schoolId}/${kind}/${ownerId}/${id}`;
	await storePhoto(
		c.env,
		{ id, key, type: file.type, bytes: await file.arrayBuffer() },
		(storedKey) =>
			c.env.DB.prepare(
				`INSERT INTO photos (id, owner_kind, owner_id, school_id, r2_key, content_type, size, uploaded_by, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			).bind(id, kind, ownerId, schoolId, storedKey, file.type, file.size, user.id, nowIso()),
	);
	return c.json({ id });
});

async function mayView(
	c: any,
	user: AppEnv["Variables"]["user"],
	photo: { owner_kind: string; owner_id: string; school_id: string },
): Promise<boolean> {
	if (photo.school_id !== user.school_id) return false;
	if (photo.owner_kind === "submission_plant") {
		const sp = await c.env.DB.prepare("SELECT submission_id FROM submission_plants WHERE id = ?")
			.bind(photo.owner_id)
			.first() as { submission_id: string } | null;
		return !!sp && (await canSeeSubmission(c, user, sp.submission_id));
	}
	const lp = await c.env.DB.prepare("SELECT list_id FROM list_plants WHERE id = ?")
		.bind(photo.owner_id)
		.first() as { list_id: string } | null;
	if (!lp) return false;
	if (user.role !== "student") return canReadList(c, user, lp.list_id);
	if (!(await studentHasList(c, user, lp.list_id))) return false;
	const reveal = await c.env.DB.prepare(
		`SELECT 1 AS x FROM plant_lists l JOIN submissions s ON s.list_id = l.id
		  WHERE l.id = ? AND l.revealed = 1 AND s.student_id = ? AND s.complete = 1`,
	)
		.bind(lp.list_id, user.id)
		.first();
	return !!reveal;
}

photos.get("/:id", async (c) => {
	const user = c.get("user");
	const photo = await c.env.DB.prepare(
		"SELECT owner_kind, owner_id, school_id, r2_key, content_type FROM photos WHERE id = ?",
	)
		.bind(c.req.param("id"))
		.first<{ owner_kind: string; owner_id: string; school_id: string; r2_key: string; content_type: string }>();
	if (!photo || !(await mayView(c, user, photo))) {
		return c.json({ error: "not_found" }, 404);
	}
	const body = await readPhoto(c.env, c.req.param("id"), photo.r2_key);
	if (!body) return c.json({ error: "not_found" }, 404);
	return new Response(body, {
		headers: {
			"content-type": photo.content_type,
			"cache-control": "private, max-age=3600",
			"x-content-type-options": "nosniff",
		},
	});
});

photos.delete("/:id", async (c) => {
	const user = c.get("user");
	const photo = await c.env.DB.prepare(
		"SELECT id, owner_kind, owner_id, school_id, r2_key FROM photos WHERE id = ?",
	)
		.bind(c.req.param("id"))
		.first<{ id: string; owner_kind: string; owner_id: string; school_id: string; r2_key: string }>();
	if (!photo || photo.school_id !== user.school_id) return c.json({ error: "not_found" }, 404);

	if (photo.owner_kind === "submission_plant") {
		const sp = await c.env.DB.prepare(
			`SELECT s.student_id, s.status FROM submission_plants sp
			   JOIN submissions s ON s.id = sp.submission_id WHERE sp.id = ?`,
		)
			.bind(photo.owner_id)
			.first<{ student_id: string; status: string }>();
		if (!sp || user.role !== "student" || sp.student_id !== user.id) {
			return c.json({ error: "not_found" }, 404);
		}
		if (sp.status === "graded") return c.json({ error: "locked" }, 409);
	} else {
		const lp = await c.env.DB.prepare("SELECT list_id FROM list_plants WHERE id = ?")
			.bind(photo.owner_id)
			.first<{ list_id: string }>();
		if (!lp || user.role === "student" || !(await canEditList(c, user, lp.list_id))) {
			return c.json({ error: "not_found" }, 404);
		}
	}
	await deleteStored(c.env, [photo.r2_key]);
	await c.env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(photo.id).run();
	return c.json({ ok: true });
});

export default photos;
