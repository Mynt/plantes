import { Hono } from "hono";
import type { AppEnv } from "./types.ts";
import { requireCsrfHeader } from "./auth.ts";
import auth from "./routes/auth.ts";
import sysadmin from "./routes/sysadmin.ts";
import centre from "./routes/centre.ts";
import lists from "./routes/lists.ts";
import student from "./routes/student.ts";
import review from "./routes/review.ts";
import reports from "./routes/reports.ts";
import photos from "./routes/photos.ts";

// Static pages in public/ are served by the platform before this Worker runs;
// only /api/* requests reach it.
const app = new Hono<AppEnv>();

app.use("/api/*", async (c, next) => {
	await next();
	c.header("Cache-Control", "no-store");
	c.header("X-Content-Type-Options", "nosniff");
});
app.use("/api/*", requireCsrfHeader);

app.route("/api/auth", auth);
app.route("/api/sysadmin", sysadmin);
app.route("/api/centre", centre);
app.route("/api/lists", lists);
app.route("/api/student", student);
app.route("/api/review", review);
app.route("/api/reports", reports);
app.route("/api/photos", photos);

app.notFound((c) => c.json({ error: "not_found" }, 404));
app.onError((err, c) => {
	console.error(err);
	return c.json({ error: "server_error" }, 500);
});

export default app;
