import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { _dict } from "../public/i18n.js";

const jsDir = fileURLToPath(new URL("../public/js/", import.meta.url));
const sources = readdirSync(jsDir)
	.filter((f) => f.endsWith(".js"))
	.map((f) => ({ file: f, text: readFileSync(join(jsDir, f), "utf8") }));

test("Catalan and Spanish define exactly the same keys", () => {
	const ca = Object.keys(_dict.ca).sort();
	const es = Object.keys(_dict.es).sort();
	assert.deepEqual(ca.filter((k) => !es.includes(k)), [], "missing in es");
	assert.deepEqual(es.filter((k) => !ca.includes(k)), [], "missing in ca");
});

test("every static t('key') used by the frontend exists", () => {
	const missing = [];
	for (const { file, text } of sources) {
		for (const m of text.matchAll(/\bt\(\s*"([A-Za-z0-9_]+)"/g)) {
			if (!(m[1] in _dict.ca)) missing.push(`${file}: ${m[1]}`);
		}
	}
	assert.deepEqual(missing, []);
});

test("dynamic key families are fully defined", () => {
	const families = {
		review_: ["pending", "correct", "partial", "incorrect"],
		submission_: ["todo", "none", "draft", "submitted", "graded"],
		geo_: ["gps", "exif", "manual"],
		err_: [
			"invalid_credentials", "too_many_attempts", "forbidden", "unauthenticated", "csrf", "password_too_short",
			"email_taken", "bad_request", "not_found", "locked", "plant_in_use", "list_in_use", "cannot_disable_self",
			"cannot_demote_self", "not_submitted", "storage_unavailable", "too_many_photos", "too_large", "bad_type",
			"nothing_to_submit", "list_submission", "must_change_password", "already_initialised", "server_error",
		],
	};
	for (const [prefix, names] of Object.entries(families)) {
		for (const n of names) assert.ok(`${prefix}${n}` in _dict.ca, `${prefix}${n}`);
	}
	for (const k of ["sentCanEdit", "draftHelp"]) assert.ok(k in _dict.ca, k);
});

test("every error code the API can return has a message", () => {
	const routes = fileURLToPath(new URL("../src/routes/", import.meta.url));
	const codes = new Set();
	for (const f of readdirSync(routes)) {
		for (const m of readFileSync(join(routes, f), "utf8").matchAll(/error: "([a-z_]+)"/g)) codes.add(m[1]);
	}
	const unmapped = [...codes].filter((c) => !(`err_${c}` in _dict.ca));
	assert.deepEqual(unmapped, []);
});
