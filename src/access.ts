import type { Context } from "hono";
import type { AppEnv, SessionUser } from "./types.ts";

type Ctx = Context<AppEnv>;

export const isStaff = (u: SessionUser) => u.role === "school_admin" || u.role === "teacher";

// Group IDs a teacher belongs to (school admins see every group of the school).
export async function groupIdsFor(c: Ctx, u: SessionUser): Promise<string[]> {
	if (u.role === "school_admin") {
		const { results } = await c.env.DB.prepare("SELECT id FROM groups WHERE school_id = ?")
			.bind(u.school_id)
			.all<{ id: string }>();
		return results.map((r) => r.id);
	}
	const { results } = await c.env.DB.prepare(
		`SELECT gm.group_id AS id FROM group_members gm
		   JOIN groups g ON g.id = gm.group_id
		  WHERE gm.user_id = ? AND g.school_id = ?`,
	)
		.bind(u.id, u.school_id)
		.all<{ id: string }>();
	return results.map((r) => r.id);
}

export async function canManageGroup(c: Ctx, u: SessionUser, groupId: string): Promise<boolean> {
	const g = await c.env.DB.prepare("SELECT school_id FROM groups WHERE id = ?")
		.bind(groupId)
		.first<{ school_id: string }>();
	if (!g || g.school_id !== u.school_id) return false;
	if (u.role === "school_admin") return true;
	if (u.role !== "teacher") return false;
	const m = await c.env.DB.prepare("SELECT 1 AS x FROM group_members WHERE group_id = ? AND user_id = ?")
		.bind(groupId, u.id)
		.first();
	return !!m;
}

// A staff member can see a student when the student is in the same school and,
// for plain teachers, shares at least one group.
export async function canSeeStudent(c: Ctx, u: SessionUser, studentId: string): Promise<boolean> {
	const s = await c.env.DB.prepare("SELECT school_id FROM users WHERE id = ? AND role = 'student'")
		.bind(studentId)
		.first<{ school_id: string }>();
	if (!s || s.school_id !== u.school_id) return false;
	if (u.role === "school_admin") return true;
	if (u.role !== "teacher") return false;
	const shared = await c.env.DB.prepare(
		`SELECT 1 AS x FROM group_members a JOIN group_members b ON a.group_id = b.group_id
		  WHERE a.user_id = ? AND b.user_id = ?`,
	)
		.bind(u.id, studentId)
		.first();
	return !!shared;
}

export async function canSeeSubmission(c: Ctx, u: SessionUser, submissionId: string): Promise<boolean> {
	const s = await c.env.DB.prepare("SELECT student_id, school_id FROM submissions WHERE id = ?")
		.bind(submissionId)
		.first<{ student_id: string; school_id: string }>();
	if (!s) return false;
	if (u.role === "student") return s.student_id === u.id;
	if (s.school_id !== u.school_id) return false;
	return canSeeStudent(c, u, s.student_id);
}

export async function canEditList(c: Ctx, u: SessionUser, listId: string): Promise<boolean> {
	const l = await c.env.DB.prepare("SELECT school_id, owner_id FROM plant_lists WHERE id = ?")
		.bind(listId)
		.first<{ school_id: string; owner_id: string }>();
	if (!l || l.school_id !== u.school_id) return false;
	return u.role === "school_admin" || (u.role === "teacher" && l.owner_id === u.id);
}

// Lists a staff member may read: their own, or any assigned to a group they teach.
export async function canReadList(c: Ctx, u: SessionUser, listId: string): Promise<boolean> {
	if (await canEditList(c, u, listId)) return true;
	const l = await c.env.DB.prepare("SELECT school_id FROM plant_lists WHERE id = ?")
		.bind(listId)
		.first<{ school_id: string }>();
	if (!l || l.school_id !== u.school_id) return false;
	if (u.role === "school_admin") return true;
	if (u.role !== "teacher") return false;
	const m = await c.env.DB.prepare(
		`SELECT 1 AS x FROM list_groups lg JOIN group_members gm ON gm.group_id = lg.group_id
		  WHERE lg.list_id = ? AND gm.user_id = ?`,
	)
		.bind(listId, u.id)
		.first();
	return !!m;
}

// A student sees a list only if it is published and assigned to one of their groups.
export async function studentHasList(c: Ctx, u: SessionUser, listId: string): Promise<boolean> {
	const r = await c.env.DB.prepare(
		`SELECT 1 AS x FROM plant_lists l
		   JOIN list_groups lg ON lg.list_id = l.id
		   JOIN group_members gm ON gm.group_id = lg.group_id
		  WHERE l.id = ? AND l.published = 1 AND gm.user_id = ? AND l.school_id = ?`,
	)
		.bind(listId, u.id, u.school_id)
		.first();
	return !!r;
}
