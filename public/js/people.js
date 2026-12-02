import { t } from "../i18n.js";
import {
	api,
	clear,
	confirmDialog,
	colLabel,
	dataTable,
	downloadCsv,
	fail,
	formatDate,
	formatGrade,
	h,
	modal,
	secretDialog,
	toast,
} from "./core.js";

// Prints a sheet of student access codes, one card per student.
function printCodes(title, rows) {
	document.getElementById("print-sheet")?.remove();
	const sheet = h(
		"div",
		{ id: "print-sheet" },
		h("h1", {}, title),
		h(
			"div",
			{ class: "code-cards" },
			rows.map((r) =>
				h("div", { class: "code-card" }, h("strong", {}, r.name), h("div", { class: "muted" }, t("accessCode")), h("code", {}, r.code)),
			),
		),
		h("p", { class: "muted" }, `${location.origin}/`),
	);
	document.body.append(sheet);
	document.body.classList.add("print-codes");
	window.print();
	document.body.classList.remove("print-codes");
	setTimeout(() => sheet.remove(), 1000);
}

function showStudentCodes(title, students) {
	const body = h(
		"div",
		{},
		h("p", { class: "muted" }, t("secretOnce")),
		dataTable(
			[
				{ label: t("alias"), key: "name" },
				{ label: t("accessCode"), render: (s) => h("code", { class: "secret" }, s.code) },
			],
			students,
		),
	);
	const text = students.map((s) => `${s.name}\t${s.code}`).join("\n");
	modal(title, body, [
		{
			label: t("copy"),
			run: async () => {
				await navigator.clipboard?.writeText(text).catch(() => {});
				toast(t("copied"));
				return true;
			},
		},
		{ label: t("print"), run: () => (printCodes(title, students), true) },
		{ label: t("close"), primary: true },
	]);
}

// ---------- teachers (school admin) ----------

export async function renderTeachers(panel) {
	const { teachers } = await api("GET", "/centre/teachers");
	const name = h("input", { required: true, maxlength: "100" });
	const email = h("input", { type: "email", required: true });
	const role = h(
		"select",
		{},
		h("option", { value: "teacher" }, t("roleTeacher")),
		h("option", { value: "school_admin" }, t("roleSchoolAdmin")),
	);
	const form = h(
		"form",
		{
			class: "card inline-form",
			onsubmit: async (e) => {
				e.preventDefault();
				try {
					const r = await api("POST", "/centre/teachers", {
						name: name.value,
						email: email.value,
						role: role.value,
					});
					secretDialog(t("tempPassword"), [{ label: email.value, value: r.tempPassword }]);
					await renderTeachers(clear(panel));
				} catch (err) {
					fail(err);
				}
			},
		},
		h("div", { class: "field grow" }, h("label", {}, t("name")), name),
		h("div", { class: "field grow" }, h("label", {}, t("email")), email),
		h("div", { class: "field" }, h("label", {}, t("role")), role),
		h("button", { class: "btn btn-primary", type: "submit" }, t("create")),
	);

	const refresh = () => renderTeachers(clear(panel));
	const table = dataTable(
		[
			{ label: t("name"), render: (u) => h("strong", {}, u.name) },
			{ label: t("email"), key: "email" },
			{ label: t("role"), render: (u) => (u.role === "school_admin" ? t("roleSchoolAdmin") : t("roleTeacher")) },
			{ label: t("lastAccess"), render: (u) => formatDate(u.last_login_at) },
			{
				label: t("status"),
				render: (u) => h("span", { class: u.active ? "status-ok" : "status-bad" }, u.active ? t("active") : t("inactive")),
			},
			{
				label: "",
				render: (u) =>
					h(
						"div",
						{ class: "row-actions" },
						h(
							"button",
							{
								class: "btn btn-secondary btn-small",
								type: "button",
								onclick: async () => {
									if (!(await confirmDialog(t("confirmResetPassword")))) return;
									try {
										const r = await api("POST", `/centre/teachers/${u.id}/reset-password`);
										secretDialog(t("tempPassword"), [{ label: u.email, value: r.tempPassword }]);
									} catch (err) {
										fail(err);
									}
								},
							},
							t("resetPassword"),
						),
						h(
							"button",
							{
								class: "btn btn-secondary btn-small",
								type: "button",
								onclick: async () => {
									try {
										await api("PATCH", `/centre/teachers/${u.id}`, { active: !u.active });
										await refresh();
									} catch (err) {
										fail(err);
									}
								},
							},
							u.active ? t("disable") : t("enable"),
						),
					),
			},
		],
		teachers,
	);
	panel.append(form, h("div", { class: "card" }, h("h2", {}, t("teachers")), table));
}

// ---------- groups ----------

export async function renderGroups(panel, { canEdit }) {
	const [{ groups }, teachersRes] = await Promise.all([
		api("GET", "/centre/groups"),
		canEdit ? api("GET", "/centre/teachers") : Promise.resolve({ teachers: [] }),
	]);
	const teachers = teachersRes.teachers;
	const refresh = () => renderGroups(clear(panel), { canEdit });

	if (canEdit) {
		const name = h("input", { required: true, maxlength: "100" });
		const course = h("input", { maxlength: "50", placeholder: t("coursePlaceholder") });
		panel.append(
			h(
				"form",
				{
					class: "card inline-form",
					onsubmit: async (e) => {
						e.preventDefault();
						try {
							await api("POST", "/centre/groups", { name: name.value, course: course.value });
							await refresh();
						} catch (err) {
							fail(err);
						}
					},
				},
				h("div", { class: "field grow" }, h("label", {}, t("groupName")), name),
				h("div", { class: "field grow" }, h("label", {}, t("course")), course),
				h("button", { class: "btn btn-primary", type: "submit" }, t("create")),
			),
		);
	}

	const byId = Object.fromEntries(teachers.map((x) => [x.id, x.name]));
	panel.append(
		h(
			"div",
			{ class: "card" },
			h("h2", {}, t("groups")),
			dataTable(
				[
					{ label: t("groupName"), render: (g) => h("strong", {}, g.name) },
					{ label: t("course"), key: "course" },
					{ label: t("students"), key: "students" },
					...(canEdit
						? [
								{
									label: t("teachers"),
									render: (g) => g.teacher_ids.map((id) => byId[id] ?? "?").join(", ") || "—",
								},
								{
									label: "",
									render: (g) =>
										h(
											"div",
											{ class: "row-actions" },
											h(
												"button",
												{ class: "btn btn-secondary btn-small", type: "button", onclick: () => editGroup(g, teachers, refresh) },
												t("edit"),
											),
										),
								},
							]
						: []),
				],
				groups,
			),
		),
	);
}

function editGroup(group, teachers, refresh) {
	const name = h("input", { value: group.name, maxlength: "100" });
	const course = h("input", { value: group.course, maxlength: "50" });
	const checks = teachers
		.filter((x) => x.active)
		.map((x) => {
			const box = h("input", { type: "checkbox", value: x.id, checked: group.teacher_ids.includes(x.id) });
			return { box, el: h("label", { class: "check" }, box, ` ${x.name}`) };
		});
	const body = h(
		"div",
		{},
		h("div", { class: "field" }, h("label", {}, t("groupName")), name),
		h("div", { class: "field" }, h("label", {}, t("course")), course),
		h("h3", {}, t("teachers")),
		h("div", { class: "checks" }, checks.map((c) => c.el)),
	);
	modal(group.name, body, [
		{
			label: t("delete"),
			run: async () => {
				if (!(await confirmDialog(t("confirmDeleteGroup")))) return true;
				try {
					await api("DELETE", `/centre/groups/${group.id}`);
					await refresh();
					return false;
				} catch (err) {
					fail(err);
					return true;
				}
			},
		},
		{ label: t("cancel") },
		{
			label: t("save"),
			primary: true,
			run: async () => {
				try {
					await api("PATCH", `/centre/groups/${group.id}`, { name: name.value, course: course.value });
					await api("PUT", `/centre/groups/${group.id}/teachers`, {
						teacherIds: checks.filter((c) => c.box.checked).map((c) => c.box.value),
					});
					await refresh();
					return false;
				} catch (err) {
					fail(err);
					return true;
				}
			},
		},
	]);
}

// ---------- students ----------

export async function renderStudents(panel) {
	const { groups } = await api("GET", "/centre/groups");
	if (groups.length === 0) {
		panel.append(h("div", { class: "card" }, h("p", { class: "muted" }, t("needGroupFirst"))));
		return;
	}
	const stored = sessionStorage.getItem("studentsGroup");
	const groupSelect = h(
		"select",
		{ onchange: () => (sessionStorage.setItem("studentsGroup", groupSelect.value), load()) },
		groups.map((g) => h("option", { value: g.id, selected: g.id === stored }, `${g.name} (${g.course || "—"})`)),
	);
	const listBox = h("div", {});
	const names = h("textarea", { rows: "4", placeholder: t("studentNamesPlaceholder") });
	const addForm = h(
		"form",
		{
			class: "card",
			onsubmit: async (e) => {
				e.preventDefault();
				const list = names.value.split("\n").map((s) => s.trim()).filter(Boolean);
				if (list.length === 0) return;
				try {
					const r = await api("POST", "/centre/students", { groupId: groupSelect.value, names: list });
					names.value = "";
					showStudentCodes(t("newStudentCodes"), r.students);
					await load();
				} catch (err) {
					fail(err);
				}
			},
		},
		h("h2", {}, t("addStudents")),
		h("p", { class: "muted" }, t("addStudentsHelp")),
		h("div", { class: "field" }, h("label", {}, t("alias")), names),
		h("button", { class: "btn btn-primary", type: "submit" }, t("create")),
	);

	async function load() {
		const { students } = await api("GET", `/centre/students?groupId=${groupSelect.value}`);
		clear(listBox).append(
			dataTable(
				[
					{ label: t("alias"), render: (s) => h("strong", {}, s.name) },
					{ label: t("lastAccess"), render: (s) => formatDate(s.last_login_at) },
					{ label: t("locationAllowed"), render: (s) => locationToggle(s, load) },
					{
						label: t("status"),
						render: (s) => h("span", { class: s.active ? "status-ok" : "status-bad" }, s.active ? t("active") : t("inactive")),
					},
					{
						label: "",
						render: (s) =>
							h(
								"div",
								{ class: "row-actions" },
								h(
									"button",
									{
										class: "btn btn-secondary btn-small",
										type: "button",
										onclick: async () => {
											if (!(await confirmDialog(t("confirmResetCode")))) return;
											try {
												const r = await api("POST", `/centre/students/${s.id}/reset-code`);
												showStudentCodes(t("newStudentCodes"), [{ name: s.name, code: r.code }]);
											} catch (err) {
												fail(err);
											}
										},
									},
									t("newCode"),
								),
								h(
									"button",
									{
										class: "btn btn-secondary btn-small",
										type: "button",
										onclick: () => renameStudent(s, load),
									},
									t("edit"),
								),
								h(
									"button",
									{
										class: "btn btn-danger btn-small",
										type: "button",
										onclick: async () => {
											if (!(await confirmDialog(t("confirmDeleteStudent", { name: s.name })))) return;
											try {
												await api("DELETE", `/centre/students/${s.id}`);
												await load();
											} catch (err) {
												fail(err);
											}
										},
									},
									t("delete"),
								),
							),
					},
				],
				students,
				{ empty: t("noStudents") },
			),
		);
	}

	panel.append(
		h("div", { class: "card inline-form" }, h("div", { class: "field grow" }, h("label", {}, t("group")), groupSelect)),
		addForm,
		h("div", { class: "card" }, h("h2", {}, t("students")), listBox),
	);
	await load();
}

// Mirrors the "location" box of the family's signed authorisation form.
function locationToggle(student, reload) {
	const box = h("input", { type: "checkbox", checked: !!student.location_allowed, "aria-label": `${t("locationAllowed")}: ${student.name}` });
	box.addEventListener("change", async () => {
		const allowed = box.checked;
		if (!allowed && !(await confirmDialog(t("confirmRevokeLocation", { name: student.name })))) {
			box.checked = true;
			return;
		}
		try {
			await api("PATCH", `/centre/students/${student.id}`, { locationAllowed: allowed });
			toast(t("saved"));
		} catch (err) {
			fail(err);
		}
		await reload();
	});
	return box;
}

function renameStudent(student, reload) {
	const name = h("input", { value: student.name, maxlength: "100" });
	const active = h("input", { type: "checkbox", checked: !!student.active });
	modal(student.name, h("div", {}, h("div", { class: "field" }, h("label", {}, t("alias")), name), h("label", { class: "check" }, active, ` ${t("active")}`)), [
		{ label: t("cancel") },
		{
			label: t("save"),
			primary: true,
			run: async () => {
				try {
					await api("PATCH", `/centre/students/${student.id}`, { name: name.value, active: active.checked });
					await reload();
					return false;
				} catch (err) {
					fail(err);
					return true;
				}
			},
		},
	]);
}

// ---------- reports ----------

export async function renderReports(panel, { school }) {
	const { groups } = await api("GET", "/centre/groups");
	const out = h("div", {});

	const kind = h(
		"select",
		{ onchange: () => (sync(), run()) },
		school ? h("option", { value: "school" }, t("reportSchool")) : null,
		h("option", { value: "group" }, t("reportGroup")),
		h("option", { value: "student" }, t("reportStudent")),
	);
	const groupSelect = h(
		"select",
		{ onchange: run },
		groups.map((g) => h("option", { value: g.id }, `${g.name} (${g.course || "—"})`)),
	);
	const studentSelect = h("select", { onchange: run });
	const csv = h("button", { class: "btn btn-secondary", type: "button" }, t("downloadCsv"));
	const printBtn = h("button", { class: "btn btn-secondary", type: "button", onclick: () => window.print() }, t("print"));

	async function sync() {
		groupSelect.hidden = kind.value === "school";
		studentSelect.hidden = kind.value !== "student";
		if (kind.value === "student" && groupSelect.value) {
			const { students } = await api("GET", `/centre/students?groupId=${groupSelect.value}`);
			clear(studentSelect).append(...students.map((s) => h("option", { value: s.id }, s.name)));
		}
	}
	groupSelect.addEventListener("change", async () => {
		if (kind.value === "student") {
			await sync();
			run();
		}
	});

	function path() {
		if (kind.value === "school") return "/reports/school";
		if (kind.value === "group") return `/reports/group/${groupSelect.value}`;
		return `/reports/student/${studentSelect.value}`;
	}

	async function run() {
		clear(out);
		if (kind.value !== "school" && !groupSelect.value) return;
		if (kind.value === "student" && !studentSelect.value) {
			out.append(h("p", { class: "muted" }, t("noStudents")));
			return;
		}
		const data = await api("GET", path()).catch(fail);
		if (!data) return;
		const extra = [];
		if (data.average !== undefined) extra.push(h("p", {}, `${t("groupAverage")}: `, h("strong", {}, formatGrade(data.average))));
		if (data.summary) {
			extra.push(
				h(
					"p",
					{},
					`${t("avgGrade")}: `,
					h("strong", {}, formatGrade(data.summary.avg_grade)),
					` · ${t("graded")}: ${data.summary.graded}`,
				),
			);
		}
		out.append(
			...extra,
			dataTable(
				data.columns.map((c) => ({
					label: colLabel(c),
					render: (r) => (c.key === "avg_grade" || c.key === "grade" || c.key === "nota_mitjana" ? formatGrade(r[c.key]) : (r[c.key] ?? "—")),
				})),
				data.rows,
			),
		);
	}
	csv.addEventListener("click", () => downloadCsv(path(), "informe.csv").catch(fail));

	panel.append(
		h(
			"div",
			{ class: "card inline-form" },
			h("div", { class: "field" }, h("label", {}, t("report")), kind),
			h("div", { class: "field" }, h("label", {}, t("group")), groupSelect),
			h("div", { class: "field" }, h("label", {}, t("student")), studentSelect),
			csv,
			printBtn,
		),
		h("div", { class: "card", id: "report-out" }, out),
	);
	await sync();
	await run();
}
