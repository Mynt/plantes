// End-to-end API check against a running `cf dev` server.
//   BASE=http://localhost:8790 SETUP_TOKEN=dev-setup-token node test/e2e.mjs
// Needs a fresh local database (apply the migrations, no users yet).
import assert from "node:assert/strict";

const BASE = process.env.BASE ?? "http://localhost:8790";
const SETUP_TOKEN = process.env.SETUP_TOKEN ?? "dev-setup-token";

function client() {
	let cookie = "";
	return async (method, path, body, { raw = false } = {}) => {
		const headers = { "x-requested-with": "plantes" };
		if (cookie) headers.cookie = cookie;
		let payload;
		if (body instanceof FormData) payload = body;
		else if (body !== undefined) {
			headers["content-type"] = "application/json";
			payload = JSON.stringify(body);
		}
		const res = await fetch(BASE + path, { method, headers, body: payload });
		const set = res.headers.get("set-cookie");
		if (set) cookie = set.split(";")[0];
		if (raw) return res;
		const text = await res.text();
		let data;
		try {
			data = JSON.parse(text);
		} catch {
			data = text;
		}
		return { status: res.status, data };
	};
}

const ok = (r, msg) => assert.equal(r.status, 200, `${msg}: ${r.status} ${JSON.stringify(r.data)}`);
const JPEG_BYTES = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
const jpeg = () => new File([JPEG_BYTES], "p.jpg", { type: "image/jpeg" });

const sys = client();
const admin = client();
const teacher = client();
const otherTeacher = client();
const alice = client();
const bob = client();
const anon = client();

// --- bootstrap + sysadmin ---
let r = await anon("POST", "/api/auth/setup", { token: "wrong", email: "root@x.org", password: "0123456789ab" });
assert.equal(r.status, 403, "setup needs the right token");
r = await anon("POST", "/api/auth/setup", { token: SETUP_TOKEN, email: "root@x.org", password: "0123456789ab" });
ok(r, "setup");
r = await anon("POST", "/api/auth/setup", { token: SETUP_TOKEN, email: "again@x.org", password: "0123456789ab" });
assert.equal(r.status, 409, "setup only once");

r = await sys("POST", "/api/auth/login", { email: "root@x.org", password: "nope" });
assert.equal(r.status, 401);
ok(await sys("POST", "/api/auth/login", { email: "root@x.org", password: "0123456789ab" }), "sys login");
r = await sys("POST", "/api/sysadmin/schools", { name: "blocked" });
assert.equal(r.data.error, "must_change_password", "first sysadmin login forces a password change");
ok(await sys("POST", "/api/auth/change-password", { current: "0123456789ab", next: "Sysadmin-2026-ok" }), "sys change pw");
r = await anon("POST", "/api/sysadmin/schools", { name: "x" });
assert.equal(r.status, 401, "anonymous blocked");
r = await sys("POST", "/api/sysadmin/schools", { name: "IES Cavet" });
ok(r, "create school");
const schoolId = r.data.id;
r = await sys("POST", "/api/sysadmin/schools", { name: "Altre Institut" });
const school2 = r.data.id;
r = await sys("POST", `/api/sysadmin/schools/${schoolId}/admins`, { email: "dir@cavet.org", name: "Directora" });
ok(r, "create school admin");
const adminTemp = r.data.tempPassword;

// --- CSRF header is mandatory ---
const noHeader = await fetch(BASE + "/api/auth/logout", { method: "POST" });
assert.equal(noHeader.status, 403, "missing CSRF header");

// --- school admin: forced password change ---
ok(await admin("POST", "/api/auth/login", { email: "dir@cavet.org", password: adminTemp }), "admin login");
r = await admin("GET", "/api/centre/groups");
assert.equal(r.status, 403, "must change password first");
assert.equal(r.data.error, "must_change_password");
r = await admin("POST", "/api/auth/change-password", { current: adminTemp, next: "short" });
assert.equal(r.status, 400);
ok(await admin("POST", "/api/auth/change-password", { current: adminTemp, next: "Directora-2026-ok" }), "change pw");
ok(await admin("GET", "/api/centre/groups"), "groups after change");

// --- school admin: teachers, groups, students ---
r = await admin("POST", "/api/centre/teachers", { email: "prof@cavet.org", name: "Profe Plantes" });
ok(r, "create teacher");
const teacherId = r.data.id;
const teacherTemp = r.data.tempPassword;
r = await admin("POST", "/api/centre/teachers", { email: "prof2@cavet.org", name: "Altre Profe" });
const otherTeacherId = r.data.id;
const otherTeacherTemp = r.data.tempPassword;

r = await admin("POST", "/api/centre/groups", { name: "1r A", course: "1r ESO" });
const groupA = r.data.id;
r = await admin("POST", "/api/centre/groups", { name: "1r B", course: "1r ESO" });
const groupB = r.data.id;
ok(await admin("PUT", `/api/centre/groups/${groupA}/teachers`, { teacherIds: [teacherId] }), "assign teacher A");
ok(await admin("PUT", `/api/centre/groups/${groupB}/teachers`, { teacherIds: [otherTeacherId] }), "assign teacher B");

r = await admin("POST", "/api/centre/students", { groupId: groupA, names: ["Alice", "Alicia"] });
ok(r, "create students A");
const [aliceRow] = r.data.students;
assert.match(aliceRow.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
r = await admin("POST", "/api/centre/students", { groupId: groupB, name: "Bob" });
const bobRow = r.data.students[0];

// --- teacher ---
ok(await teacher("POST", "/api/auth/login", { email: "prof@cavet.org", password: teacherTemp }), "teacher login");
ok(await teacher("POST", "/api/auth/change-password", { current: teacherTemp, next: "Profe-Plantes-2026" }), "t pw");
ok(await otherTeacher("POST", "/api/auth/login", { email: "prof2@cavet.org", password: otherTeacherTemp }), "t2 login");
ok(await otherTeacher("POST", "/api/auth/change-password", { current: otherTeacherTemp, next: "Altre-Profe-2026!" }), "t2 pw");

r = await teacher("GET", "/api/centre/students");
ok(r, "teacher students");
assert.equal(r.data.students.length, 2, "teacher sees only own group students");
r = await teacher("GET", `/api/centre/students?groupId=${groupB}`);
assert.equal(r.status, 404, "teacher cannot read foreign group");
r = await teacher("POST", "/api/centre/teachers", { email: "x@y.org", name: "x" });
assert.equal(r.status, 403, "teacher cannot create teachers");

r = await teacher("POST", "/api/lists", {
	title: "Plantes del parc",
	description: "Identifica aquestes plantes",
	plants: ["Romaní", "Farigola"],
	groupIds: [groupA, groupB],
});
ok(r, "create list");
const listId = r.data.id;
r = await teacher("GET", `/api/lists/${listId}`);
ok(r, "list detail");
assert.deepEqual(r.data.groupIds, [groupA], "teacher can only assign own groups");
const [p1, p2] = r.data.plants;

// student cannot see an unpublished list
ok(await alice("POST", "/api/auth/student-login", { code: aliceRow.code }), "student login");
r = await alice("GET", "/api/student/lists");
assert.equal(r.data.lists.length, 0, "unpublished list hidden");
ok(await teacher("PATCH", `/api/lists/${listId}`, { published: true }), "publish");
r = await alice("GET", "/api/student/lists");
assert.equal(r.data.lists.length, 1);

// reference photos (teacher)
r = await teacher("POST", `/api/photos/list_plant/${p1.id}`, (() => {
	const f = new FormData();
	f.set("file", jpeg());
	return f;
})());
ok(r, "teacher reference photo");
const refPhoto = r.data.id;

// --- student submission ---
r = await alice("POST", "/api/student/submissions", { listId });
ok(r, "create submission");
const subId = r.data.id;
r = await alice("GET", `/api/student/submissions/${subId}`);
ok(r, "get submission");
assert.equal(r.data.plants.length, 2);
const [sp1, sp2] = r.data.plants;
r = await alice("POST", `/api/student/submissions/${subId}/submit`);
assert.equal(r.status, 400, "nothing to submit yet");

for (const [sp, name] of [[sp1, "Romer"], [sp2, "Farigola"]]) {
	ok(
		await alice("PUT", `/api/student/submissions/${subId}/plants/${sp.id}`, {
			proposedName: name,
			habitat: "Parc",
			lat: 41.0642,
			lng: 1.0551,
			accuracyM: 12,
			geoSource: "gps",
		}),
		"fill plant",
	);
	const form = new FormData();
	form.set("file", jpeg());
	r = await alice("POST", `/api/photos/submission_plant/${sp.id}`, form);
	ok(r, "student photo");
	sp.photo = r.data.id;
}
ok(await alice("POST", `/api/student/submissions/${subId}/submit`), "submit");

// --- location needs the family's authorisation (off by default) ---
const storedPoint = async () => (await alice("GET", `/api/student/submissions/${subId}`)).data.plants[0].lat;
const sendPoint = () =>
	alice("PUT", `/api/student/submissions/${subId}/plants/${sp1.id}`, {
		proposedName: "Romer",
		lat: 41.0642,
		lng: 1.0551,
		geoSource: "gps",
	});
assert.equal(await storedPoint(), null, "location dropped without authorisation");
r = await otherTeacher("PATCH", `/api/centre/students/${aliceRow.id}`, { locationAllowed: true });
assert.equal(r.status, 404, "foreign teacher cannot authorise");
ok(await teacher("PATCH", `/api/centre/students/${aliceRow.id}`, { locationAllowed: true }), "authorise");
assert.equal((await alice("GET", "/api/auth/me")).data.user.location_allowed, 1);
ok(await sendPoint(), "send point");
assert.equal(await storedPoint(), 41.0642, "location stored once authorised");
ok(await teacher("PATCH", `/api/centre/students/${aliceRow.id}`, { locationAllowed: false }), "revoke");
assert.equal(await storedPoint(), null, "revoking erases stored locations");
ok(await sendPoint(), "send after revoke");
assert.equal(await storedPoint(), null, "and blocks new ones");

// photo access control
r = await alice("GET", `/api/photos/${sp1.photo}`, undefined, { raw: true });
assert.equal(r.status, 200, "owner reads photo");
assert.equal(r.headers.get("content-type"), "image/jpeg");
assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [...JPEG_BYTES], "photo bytes round-trip");
r = await bob("POST", "/api/auth/student-login", { code: bobRow.code });
ok(r, "bob login");
r = await bob("GET", `/api/photos/${sp1.photo}`, undefined, { raw: true });
assert.equal(r.status, 404, "other student cannot read");
r = await otherTeacher("GET", `/api/photos/${sp1.photo}`, undefined, { raw: true });
assert.equal(r.status, 404, "teacher of another group cannot read");
r = await teacher("GET", `/api/photos/${sp1.photo}`, undefined, { raw: true });
assert.equal(r.status, 200, "own-group teacher reads");
r = await alice("GET", `/api/photos/${refPhoto}`, undefined, { raw: true });
assert.equal(r.status, 404, "reference photo hidden until revealed");

// --- review ---
r = await teacher("GET", "/api/review/submissions");
ok(r, "review list");
assert.equal(r.data.submissions.length, 1);
r = await otherTeacher("GET", `/api/review/submissions/${subId}`);
assert.equal(r.status, 404, "other teacher cannot open submission");
r = await teacher("PUT", `/api/review/submissions/${subId}/grade`, {
	plants: [
		{ id: sp1.id, reviewStatus: "partial", correctName: "Romaní", comment: "Falta una lletra" },
		{ id: sp2.id, reviewStatus: "correct" },
	],
	teacherComment: "Bon treball",
	finalize: true,
});
ok(r, "grade");
assert.equal(r.data.grade, 7.5, "0.5 + 1 over 2 plants");

r = await alice("GET", `/api/student/submissions/${subId}`);
assert.equal(r.data.submission.status, "graded");
assert.equal(r.data.submission.grade, 7.5);
assert.equal(r.data.plants[0].correct_name, "Romaní");
r = await alice("PUT", `/api/student/submissions/${subId}/plants/${sp1.id}`, { proposedName: "late edit" });
assert.equal(r.status, 409, "graded submission is locked");

// reveal reference photos
ok(await teacher("PATCH", `/api/lists/${listId}`, { revealed: true }), "reveal");
r = await alice("GET", `/api/photos/${refPhoto}`, undefined, { raw: true });
assert.equal(r.status, 200, "completed student sees reference photo after reveal");

// --- reports ---
r = await teacher("GET", `/api/reports/group/${groupA}`);
ok(r, "group report");
assert.equal(r.data.rows.find((x) => x.student === "Alice").avg_grade, 7.5);
assert.equal(r.data.average, 7.5);
r = await teacher("GET", `/api/reports/group/${groupA}?format=csv`, undefined, { raw: true });
assert.match(r.headers.get("content-type"), /text\/csv/);
assert.match(await r.text(), /Alice;1;1;1;7\.5;1;1;0/);
r = await teacher("GET", `/api/reports/student/${aliceRow.id}`);
ok(r, "student report");
r = await otherTeacher("GET", `/api/reports/student/${aliceRow.id}`);
assert.equal(r.status, 404, "report scoped to teacher groups");
r = await admin("GET", "/api/reports/school");
ok(r, "school report");
assert.equal(r.data.rows.find((x) => x.grup === "1r A").nota_mitjana, 7.5);
r = await teacher("GET", "/api/reports/school");
assert.equal(r.status, 403);
r = await sys("GET", `/api/reports/school/${schoolId}`);
ok(r, "sysadmin aggregate report");
r = await sys("GET", `/api/reports/school/${school2}`);
ok(r, "sysadmin other school");
r = await sys("GET", "/api/centre/groups");
assert.equal(r.status, 403, "sysadmin has no access to school data");

// --- erasure + lockout ---
ok(await admin("DELETE", `/api/centre/students/${aliceRow.id}`), "delete student");
r = await alice("GET", "/api/student/lists");
assert.equal(r.status, 401, "deleted student session is gone");
r = await teacher("GET", `/api/photos/${sp1.photo}`, undefined, { raw: true });
assert.equal(r.status, 404, "photo removed with student");

const brute = client();
let last;
for (let i = 0; i < 12; i++) last = await brute("POST", "/api/auth/student-login", { code: "ABCD-EFGH" });
assert.equal(last.status, 429, "rate limited");

console.log("e2e ok");
