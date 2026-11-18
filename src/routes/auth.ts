import { Hono } from "hono";
import type { AppEnv } from "../types.ts";
import {
	clearFailures,
	clientKey,
	createSession,
	destroySession,
	destroyUserSessions,
	optionalUser,
	recordFailure,
	requireRole,
	tooManyFailures,
} from "../auth.ts";
import {
	cleanText,
	hashPassword,
	hmacHex,
	isEmail,
	newId,
	normalizeCode,
	nowIso,
	verifyPassword,
} from "../util.ts";

export const PRIVACY_VERSION = "2026-11";

const auth = new Hono<AppEnv>();

// Equalises timing between "unknown email" and "wrong password".
const DUMMY_HASH =
	"pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

auth.post("/login", async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const email = cleanText(body.email, 254).toLowerCase();
	const password = typeof body.password === "string" ? body.password : "";
	const keys = [`ip:${clientKey(c)}`, `id:${email}`];
	if (await tooManyFailures(c, keys)) return c.json({ error: "too_many_attempts" }, 429);

	const user = await c.env.DB.prepare(
		"SELECT id, role, pw_hash, active FROM users WHERE email = ? AND role <> 'student'",
	)
		.bind(email)
		.first<{ id: string; role: "sysadmin" | "school_admin" | "teacher"; pw_hash: string; active: number }>();
	const ok = await verifyPassword(password, user?.pw_hash ?? DUMMY_HASH);
	if (!user || !user.active || !ok) {
		await recordFailure(c, keys);
		return c.json({ error: "invalid_credentials" }, 401);
	}
	await clearFailures(c, [`id:${email}`]);
	await createSession(c, user);
	return c.json({ ok: true });
});

auth.post("/student-login", async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const code = normalizeCode(typeof body.code === "string" ? body.code : "");
	const keys = [`ip:${clientKey(c)}`];
	if (await tooManyFailures(c, keys)) return c.json({ error: "too_many_attempts" }, 429);

	const user =
		code.length === 8
			? await c.env.DB.prepare(
					"SELECT id, role, active FROM users WHERE code_hash = ? AND role = 'student'",
				)
					.bind(await hmacHex(c.env.AUTH_PEPPER, code))
					.first<{ id: string; role: "student"; active: number }>()
			: null;
	if (!user || !user.active) {
		await recordFailure(c, keys);
		return c.json({ error: "invalid_credentials" }, 401);
	}
	await createSession(c, user);
	return c.json({ ok: true });
});

auth.post("/logout", async (c) => {
	await destroySession(c);
	return c.json({ ok: true });
});

auth.get("/me", async (c) => {
	const user = await optionalUser(c);
	if (!user) return c.json({ user: null });
	const consent = await c.env.DB.prepare(
		"SELECT version, granted FROM consents WHERE user_id = ? AND kind = 'privacy' ORDER BY at DESC LIMIT 1",
	)
		.bind(user.id)
		.first<{ version: string; granted: number }>();
	const location = await c.env.DB.prepare(
		"SELECT granted FROM consents WHERE user_id = ? AND kind = 'location' ORDER BY at DESC LIMIT 1",
	)
		.bind(user.id)
		.first<{ granted: number }>();
	return c.json({
		user,
		privacyAccepted: consent?.granted === 1 && consent.version === PRIVACY_VERSION,
		privacyVersion: PRIVACY_VERSION,
		locationConsent: location ? location.granted === 1 : null,
	});
});

auth.post(
	"/change-password",
	requireRole("sysadmin", "school_admin", "teacher"),
	async (c) => {
		const user = c.get("user");
		const body = await c.req.json().catch(() => ({}));
		const current = typeof body.current === "string" ? body.current : "";
		const next = typeof body.next === "string" ? body.next : "";
		if (next.length < 10) return c.json({ error: "password_too_short" }, 400);
		const row = await c.env.DB.prepare("SELECT pw_hash FROM users WHERE id = ?")
			.bind(user.id)
			.first<{ pw_hash: string }>();
		if (!row || !(await verifyPassword(current, row.pw_hash))) {
			return c.json({ error: "invalid_credentials" }, 401);
		}
		await c.env.DB.prepare("UPDATE users SET pw_hash = ?, must_change_password = 0 WHERE id = ?")
			.bind(await hashPassword(next), user.id)
			.run();
		await destroyUserSessions(c, user.id, true);
		return c.json({ ok: true });
	},
);

// Records an explicit decision: privacy-policy acceptance or location-use consent.
auth.post("/consent", requireRole("sysadmin", "school_admin", "teacher", "student"), async (c) => {
	const user = c.get("user");
	const body = await c.req.json().catch(() => ({}));
	const kind = body.kind;
	if (kind !== "privacy" && kind !== "location") return c.json({ error: "bad_request" }, 400);
	await c.env.DB.prepare(
		"INSERT INTO consents (id, user_id, kind, version, granted, at) VALUES (?, ?, ?, ?, ?, ?)",
	)
		.bind(newId(), user.id, kind, PRIVACY_VERSION, body.granted ? 1 : 0, nowIso())
		.run();
	return c.json({ ok: true });
});

// One-time creation of the first system administrator. Requires the SETUP_TOKEN
// secret and only works while no user exists.
auth.post("/setup", async (c) => {
	if (!c.env.SETUP_TOKEN) return c.json({ error: "not_found" }, 404);
	const body = await c.req.json().catch(() => ({}));
	const token = typeof body.token === "string" ? body.token : "";
	if (token !== c.env.SETUP_TOKEN) return c.json({ error: "forbidden" }, 403);
	const existing = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM users").first<{ n: number }>();
	if ((existing?.n ?? 0) > 0) return c.json({ error: "already_initialised" }, 409);
	const email = cleanText(body.email, 254).toLowerCase();
	const password = typeof body.password === "string" ? body.password : "";
	if (!isEmail(email) || password.length < 10) return c.json({ error: "bad_request" }, 400);
	await c.env.DB.prepare(
		`INSERT INTO users (id, role, school_id, email, name, pw_hash, must_change_password, created_at)
		 VALUES (?, 'sysadmin', NULL, ?, ?, ?, 1, ?)`,
	)
		.bind(newId(), email, cleanText(body.name, 100) || "Administrador", await hashPassword(password), nowIso())
		.run();
	return c.json({ ok: true });
});

export default auth;
