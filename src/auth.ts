import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv, Role, SessionUser } from "./types.ts";
import { newId, nowIso, sha256Hex, toBase64Url } from "./util.ts";

const COOKIE = "plantes_sid";
const STAFF_SESSION_DAYS = 30;
const STUDENT_SESSION_DAYS = 180;
const MAX_FAILURES = 10;
const WINDOW_MINUTES = 15;

const addDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

export async function createSession(c: Context<AppEnv>, user: { id: string; role: Role }) {
	const token = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
	const days = user.role === "student" ? STUDENT_SESSION_DAYS : STAFF_SESSION_DAYS;
	await c.env.DB.prepare(
		"INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
	)
		.bind(await sha256Hex(token), user.id, nowIso(), addDays(days))
		.run();
	await c.env.DB.prepare("UPDATE users SET last_login_at = ? WHERE id = ?")
		.bind(nowIso(), user.id)
		.run();
	setCookie(c, COOKIE, token, {
		httpOnly: true,
		secure: new URL(c.req.url).protocol === "https:",
		sameSite: "Lax",
		path: "/",
		maxAge: days * 86_400,
	});
}

export async function destroySession(c: Context<AppEnv>) {
	const token = getCookie(c, COOKIE);
	if (token) {
		await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
			.bind(await sha256Hex(token))
			.run();
	}
	deleteCookie(c, COOKIE, { path: "/" });
}

export async function destroyUserSessions(c: Context<AppEnv>, userId: string, exceptCurrent = false) {
	if (exceptCurrent) {
		const token = getCookie(c, COOKIE);
		const keep = token ? await sha256Hex(token) : "";
		await c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?")
			.bind(userId, keep)
			.run();
	} else {
		await c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
	}
}

async function loadUser(c: Context<AppEnv>): Promise<SessionUser | null> {
	const token = getCookie(c, COOKIE);
	if (!token) return null;
	const row = await c.env.DB.prepare(
		`SELECT u.id, u.role, u.school_id, u.email, u.name, u.must_change_password, u.location_allowed
		   FROM sessions s JOIN users u ON u.id = s.user_id
		  WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1
		    AND (u.school_id IS NULL OR EXISTS (SELECT 1 FROM schools sc WHERE sc.id = u.school_id AND sc.active = 1))`,
	)
		.bind(await sha256Hex(token), nowIso())
		.first<SessionUser>();
	return row ?? null;
}

// Cross-site writes are blocked by SameSite=Lax plus this custom header, which
// browsers will not let a foreign page add without a CORS preflight.
export const requireCsrfHeader: MiddlewareHandler<AppEnv> = async (c, next) => {
	const method = c.req.method;
	if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
		if (c.req.header("x-requested-with") !== "plantes") {
			return c.json({ error: "csrf" }, 403);
		}
	}
	await next();
};

export function requireRole(...roles: Role[]): MiddlewareHandler<AppEnv> {
	return async (c, next) => {
		const user = await loadUser(c);
		if (!user) return c.json({ error: "unauthenticated" }, 401);
		if (!roles.includes(user.role)) return c.json({ error: "forbidden" }, 403);
		// A forced password change blocks everything except the change itself.
		if (user.must_change_password && !c.req.path.endsWith("/auth/change-password")) {
			return c.json({ error: "must_change_password" }, 403);
		}
		c.set("user", user);
		await next();
	};
}

export async function optionalUser(c: Context<AppEnv>): Promise<SessionUser | null> {
	return loadUser(c);
}

export function clientKey(c: Context<AppEnv>): string {
	return c.req.header("cf-connecting-ip") ?? "unknown";
}

export async function tooManyFailures(c: Context<AppEnv>, keys: string[]): Promise<boolean> {
	const since = new Date(Date.now() - WINDOW_MINUTES * 60_000).toISOString();
	for (const key of keys) {
		const row = await c.env.DB.prepare(
			"SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND at > ?",
		)
			.bind(key, since)
			.first<{ n: number }>();
		if ((row?.n ?? 0) >= MAX_FAILURES) return true;
	}
	return false;
}

export async function recordFailure(c: Context<AppEnv>, keys: string[]) {
	const at = nowIso();
	await c.env.DB.batch(
		keys.map((key) =>
			c.env.DB.prepare("INSERT INTO login_attempts (key, at) VALUES (?, ?)").bind(key, at),
		),
	);
	// Old rows are only useful inside the window; trim opportunistically.
	await c.env.DB.prepare("DELETE FROM login_attempts WHERE at < ?")
		.bind(new Date(Date.now() - 24 * 3_600_000).toISOString())
		.run();
}

export async function clearFailures(c: Context<AppEnv>, keys: string[]) {
	await c.env.DB.batch(
		keys.map((key) => c.env.DB.prepare("DELETE FROM login_attempts WHERE key = ?").bind(key)),
	);
}

export { newId };
