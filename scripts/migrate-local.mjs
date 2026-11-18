// Applies migrations/*.sql to the local D1 database used by `cf dev`.
// `cf d1 migrations apply --local` keys its local state by the remote database
// ID, which `cf dev` does not use, so we go through the dev server's Local
// Explorer instead. Start `cf dev` first.
//   BASE=http://localhost:8790 node scripts/migrate-local.mjs
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:8787";
const dir = fileURLToPath(new URL("../migrations/", import.meta.url));

const dbs = await (await fetch(`${BASE}/cdn-cgi/local/explorer/api/d1/database`)).json();
const id = dbs.result?.[0]?.uuid;
if (!id) throw new Error("No local D1 database found; is `cf dev` running?");

const run = async (sql) => {
	const res = await fetch(`${BASE}/cdn-cgi/local/explorer/api/d1/database/${id}/raw`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ sql }),
	});
	const data = await res.json();
	if (!data.success) throw new Error(JSON.stringify(data.errors));
	return data.result;
};

await run("CREATE TABLE IF NOT EXISTS d1_migrations (name TEXT PRIMARY KEY, applied_at TEXT)");
const applied = new Set(
	(await run("SELECT name FROM d1_migrations"))[0].results.rows.map((r) => r[0]),
);
for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
	if (applied.has(file)) continue;
	await run(readFileSync(join(dir, file), "utf8"));
	await run(`INSERT INTO d1_migrations (name, applied_at) VALUES ('${file}', datetime('now'))`);
	console.log("applied", file);
}
console.log("local database up to date");
