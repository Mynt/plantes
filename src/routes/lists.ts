import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import { requireRole } from "../auth.ts";
import { canEditList, canReadList, groupIdsFor } from "../access.ts";
import { cleanText, newId, nowIso } from "../util.ts";
import { deleteStored } from "../storage.ts";

// Plant lists ("listados"): a teacher defines the plants to identify, assigns
// them to groups and publishes them. Reference photos are revealed later.
const lists = new Hono<AppEnv>();
lists.use("*", requireRole("school_admin", "teacher"));

async function validGroupIds(c: any, wanted: unknown): Promise<string[]> {
	const user = c.get("user");
	const allowed = new Set(await groupIdsFor(c, user));
	return (Array.isArray(wanted) ? wanted.map(String) : []).filter((g) => allowed.has(g));
}

lists.get("/", async (c) => {
	const u = c.get("user");
	const mine = u.role === "school_admin" ? "" : `AND (l.owner_id = ?2 OR EXISTS (
		SELECT 1 FROM list_groups lg JOIN group_members gm ON gm.group_id = lg.group_id
		 WHERE lg.list_id = l.id AND gm.user_id = ?2))`;
	const stmt = c.env.DB.prepare(
		`SELECT l.id, l.title, l.description, l.published, l.revealed, l.owner_id, l.created_at,
		        (SELECT COUNT(*) FROM list_plants p WHERE p.list_id = l.id) AS plants,
		        (SELECT COUNT(*) FROM submissions s WHERE s.list_id = l.id) AS submissions,
		        (SELECT COUNT(*) FROM submissions s WHERE s.list_id = l.id AND s.complete = 1) AS completed,
		        (SELECT GROUP_CONCAT(lg.group_id) FROM list_groups lg WHERE lg.list_id = l.id) AS group_ids
		   FROM plant_lists l WHERE l.school_id = ?1 ${mine} ORDER BY l.created_at DESC`,
	);
	const { results } = await (u.role === "school_admin" ? stmt.bind(u.school_id) : stmt.bind(u.school_id, u.id)).all<{
		group_ids: string | null;
	}>();
	return c.json({
		lists: results.map((l) => ({ ...l, group_ids: l.group_ids ? l.group_ids.split(",") : [] })),
	});
});

lists.post("/", async (c) => {
	const u = c.get("user");
	const body = await c.req.json().catch(() => ({}));
	const title = cleanText(body.title, 150);
	const names: string[] = (Array.isArray(body.plants) ? body.plants : [])
		.map((n: unknown) => cleanText(n, 100))
		.filter(Boolean)
		.slice(0, 100);
	if (!title || names.length === 0) return c.json({ error: "bad_request" }, 400);
	const id = newId();
	const groupIds = await validGroupIds(c, body.groupIds);
	await c.env.DB.batch([
		c.env.DB.prepare(
			`INSERT INTO plant_lists (id, school_id, owner_id, title, description, created_at)
			 VALUES (?, ?, ?, ?, ?, ?)`,
		).bind(id, u.school_id, u.id, title, cleanText(body.description, 2000), nowIso()),
		...names.map((name, i) =>
			c.env.DB.prepare("INSERT INTO list_plants (id, list_id, name, position) VALUES (?, ?, ?, ?)").bind(
				newId(),
				id,
				name,
				i,
			),
		),
		...groupIds.map((g) =>
			c.env.DB.prepare("INSERT INTO list_groups (list_id, group_id) VALUES (?, ?)").bind(id, g),
		),
	]);
	return c.json({ id });
});

lists.get("/:id", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canReadList(c, u, id))) return c.json({ error: "not_found" }, 404);
	const list = await c.env.DB.prepare(
		"SELECT id, title, description, published, revealed, owner_id FROM plant_lists WHERE id = ?",
	)
		.bind(id)
		.first();
	const { results: plants } = await c.env.DB.prepare(
		"SELECT id, name, position FROM list_plants WHERE list_id = ? ORDER BY position",
	)
		.bind(id)
		.all<{ id: string }>();
	const { results: photoRows } = await c.env.DB.prepare(
		`SELECT id, owner_id FROM photos WHERE owner_kind = 'list_plant'
		   AND owner_id IN (SELECT id FROM list_plants WHERE list_id = ?) ORDER BY created_at`,
	)
		.bind(id)
		.all<{ id: string; owner_id: string }>();
	const { results: groups } = await c.env.DB.prepare(
		"SELECT group_id FROM list_groups WHERE list_id = ?",
	)
		.bind(id)
		.all<{ group_id: string }>();
	return c.json({
		list,
		canEdit: await canEditList(c, u, id),
		groupIds: groups.map((g) => g.group_id),
		plants: plants.map((p) => ({
			...p,
			photoIds: photoRows.filter((ph) => ph.owner_id === p.id).map((ph) => ph.id),
		})),
	});
});

lists.patch("/:id", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canEditList(c, u, id))) return c.json({ error: "not_found" }, 404);
	const body = await c.req.json().catch(() => ({}));
	const sets: string[] = [];
	const args: unknown[] = [];
	if (typeof body.title === "string" && cleanText(body.title, 150)) {
		sets.push("title = ?");
		args.push(cleanText(body.title, 150));
	}
	if (typeof body.description === "string") {
		sets.push("description = ?");
		args.push(cleanText(body.description, 2000));
	}
	if (typeof body.published === "boolean") {
		sets.push("published = ?");
		args.push(body.published ? 1 : 0);
	}
	if (typeof body.revealed === "boolean") {
		sets.push("revealed = ?");
		args.push(body.revealed ? 1 : 0);
	}
	const stmts = [];
	if (sets.length) {
		stmts.push(c.env.DB.prepare(`UPDATE plant_lists SET ${sets.join(", ")} WHERE id = ?`).bind(...args, id));
	}
	if (Array.isArray(body.groupIds)) {
		const groupIds = await validGroupIds(c, body.groupIds);
		stmts.push(
			c.env.DB.prepare("DELETE FROM list_groups WHERE list_id = ?").bind(id),
			...groupIds.map((g) =>
				c.env.DB.prepare("INSERT INTO list_groups (list_id, group_id) VALUES (?, ?)").bind(id, g),
			),
		);
	}
	if (stmts.length === 0) return c.json({ error: "bad_request" }, 400);
	await c.env.DB.batch(stmts);
	return c.json({ ok: true });
});

// Replaces the plant set. Existing entries keep their id (and photos); a plant
// that students already answered cannot be removed.
lists.put("/:id/plants", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canEditList(c, u, id))) return c.json({ error: "not_found" }, 404);
	const body = await c.req.json().catch(() => ({}));
	const incoming: { id?: string; name: string }[] = (Array.isArray(body.plants) ? body.plants : [])
		.map((p: any) => ({ id: typeof p?.id === "string" ? p.id : undefined, name: cleanText(p?.name, 100) }))
		.filter((p: { name: string }) => p.name)
		.slice(0, 100);
	if (incoming.length === 0) return c.json({ error: "bad_request" }, 400);

	const { results: current } = await c.env.DB.prepare("SELECT id FROM list_plants WHERE list_id = ?")
		.bind(id)
		.all<{ id: string }>();
	const currentIds = new Set(current.map((p) => p.id));
	const keep = new Set(incoming.filter((p) => p.id && currentIds.has(p.id)).map((p) => p.id!));
	const removed = [...currentIds].filter((pid) => !keep.has(pid));
	for (const pid of removed) {
		const used = await c.env.DB.prepare("SELECT 1 AS x FROM submission_plants WHERE list_plant_id = ? LIMIT 1")
			.bind(pid)
			.first();
		if (used) return c.json({ error: "plant_in_use" }, 409);
	}
	const { results: removedPhotos } = removed.length
		? await c.env.DB.prepare(
				`SELECT r2_key FROM photos WHERE owner_kind = 'list_plant' AND owner_id IN (${removed.map(() => "?").join(",")})`,
			)
				.bind(...removed)
				.all<{ r2_key: string }>()
		: { results: [] as { r2_key: string }[] };
	await deleteStored(c.env, removedPhotos.map((p) => p.r2_key));

	await c.env.DB.batch([
		...removed.flatMap((pid) => [
			c.env.DB.prepare("DELETE FROM photos WHERE owner_kind = 'list_plant' AND owner_id = ?").bind(pid),
			c.env.DB.prepare("DELETE FROM list_plants WHERE id = ?").bind(pid),
		]),
		...incoming.map((p, i) =>
			p.id && currentIds.has(p.id)
				? c.env.DB.prepare("UPDATE list_plants SET name = ?, position = ? WHERE id = ?").bind(p.name, i, p.id)
				: c.env.DB.prepare("INSERT INTO list_plants (id, list_id, name, position) VALUES (?, ?, ?, ?)").bind(
						newId(),
						id,
						p.name,
						i,
					),
		),
	]);
	return c.json({ ok: true });
});

lists.delete("/:id", async (c) => {
	const u = c.get("user");
	const id = c.req.param("id");
	if (!(await canEditList(c, u, id))) return c.json({ error: "not_found" }, 404);
	const used = await c.env.DB.prepare("SELECT 1 AS x FROM submissions WHERE list_id = ? LIMIT 1")
		.bind(id)
		.first();
	if (used) return c.json({ error: "list_in_use" }, 409);
	const { results: refPhotos } = await c.env.DB.prepare(
		`SELECT r2_key FROM photos WHERE owner_kind = 'list_plant'
		   AND owner_id IN (SELECT id FROM list_plants WHERE list_id = ?)`,
	)
		.bind(id)
		.all<{ r2_key: string }>();
	await deleteStored(c.env, refPhotos.map((p) => p.r2_key));
	await c.env.DB.batch([
		c.env.DB.prepare(
			`DELETE FROM photos WHERE owner_kind = 'list_plant'
			   AND owner_id IN (SELECT id FROM list_plants WHERE list_id = ?)`,
		).bind(id),
		c.env.DB.prepare("DELETE FROM plant_lists WHERE id = ?").bind(id),
	]);
	return c.json({ ok: true });
});

export default lists;
