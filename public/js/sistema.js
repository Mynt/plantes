import { t } from "../i18n.js";
import {
	api,
	clear,
	colLabel,
	confirmDialog,
	dataTable,
	downloadCsv,
	fail,
	formatDate,
	formatGrade,
	h,
	modal,
	requireSession,
	secretDialog,
	shell,
	tabs,
	toast,
} from "./core.js";

const info = await requireSession(["sysadmin"]);
if (info) {
	shell({ title: t("sysTitle"), user: info.user });
	tabs(document.getElementById("app"), [
		{ id: "schools", label: () => t("schools"), render: renderSchools },
	]);
}

async function renderSchools(panel) {
	const { schools } = await api("GET", "/sysadmin/schools");

	const name = h("input", { required: true, maxlength: "150" });
	const form = h(
		"form",
		{
			class: "card inline-form",
			onsubmit: async (e) => {
				e.preventDefault();
				try {
					await api("POST", "/sysadmin/schools", { name: name.value });
					toast(t("saved"));
					await renderSchools(clear(panel));
				} catch (err) {
					fail(err);
				}
			},
		},
		h("div", { class: "field grow" }, h("label", {}, t("newSchool")), name),
		h("button", { class: "btn btn-primary", type: "submit" }, t("create")),
	);

	const table = dataTable(
		[
			{ label: t("name"), render: (s) => h("strong", {}, s.name) },
			{ label: t("admins"), key: "admins" },
			{ label: t("teachers"), key: "teachers" },
			{ label: t("groups"), key: "groups" },
			{ label: t("students"), key: "students" },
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
						h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: () => manageSchool(s, panel) }, t("manage")),
						h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: () => schoolReport(s) }, t("report")),
						h(
							"button",
							{
								class: "btn btn-secondary btn-small",
								type: "button",
								onclick: async () => {
									if (s.active && !(await confirmDialog(t("confirmDisableSchool")))) return;
									try {
										await api("PATCH", `/sysadmin/schools/${s.id}`, { active: !s.active });
										await renderSchools(clear(panel));
									} catch (err) {
										fail(err);
									}
								},
							},
							s.active ? t("disable") : t("enable"),
						),
					),
			},
		],
		schools,
	);
	const moveStatus = h("p", { class: "muted", role: "status" });
	const moveCard = h(
		"div",
		{ class: "card" },
		h("h2", {}, t("photoStorage")),
		h("p", { class: "muted" }, t("photoStorageHelp")),
		h(
			"button",
			{
				class: "btn btn-secondary",
				type: "button",
				onclick: async () => {
					try {
						let r;
						do {
							r = await api("POST", "/sysadmin/photos-to-r2");
							moveStatus.textContent = t("photosRemaining", { n: r.remaining });
						} while (r.moved > 0 && r.remaining > 0);
						toast(t("saved"));
					} catch (err) {
						fail(err);
					}
				},
			},
			t("movePhotosToR2"),
		),
		moveStatus,
	);
	panel.append(form, h("div", { class: "card" }, h("h2", {}, t("schools")), table), moveCard);
}

async function manageSchool(school, panel) {
	const { admins } = await api("GET", `/sysadmin/schools/${school.id}/admins`);
	const email = h("input", { type: "email", required: true });
	const adminName = h("input", { required: true, maxlength: "100" });
	const body = h(
		"div",
		{},
		h("h3", {}, t("schoolAdmins")),
		dataTable(
			[
				{ label: t("name"), key: "name" },
				{ label: t("email"), key: "email" },
				{ label: t("lastAccess"), render: (a) => formatDate(a.last_login_at) },
				{
					label: "",
					render: (a) =>
						h(
							"button",
							{
								class: "btn btn-secondary btn-small",
								type: "button",
								onclick: async () => {
									if (!(await confirmDialog(t("confirmResetPassword")))) return;
									try {
										const r = await api("POST", `/sysadmin/admins/${a.id}/reset-password`);
										secretDialog(t("tempPassword"), [
											{ label: a.email, value: r.tempPassword },
										]);
									} catch (err) {
										fail(err);
									}
								},
							},
							t("resetPassword"),
						),
				},
			],
			admins,
		),
		h("h3", {}, t("newSchoolAdmin")),
		h("div", { class: "field" }, h("label", {}, t("name")), adminName),
		h("div", { class: "field" }, h("label", {}, t("email")), email),
	);
	modal(school.name, body, [
		{ label: t("close") },
		{
			label: t("create"),
			primary: true,
			run: async () => {
				try {
					const r = await api("POST", `/sysadmin/schools/${school.id}/admins`, {
						email: email.value.trim(),
						name: adminName.value.trim(),
					});
					secretDialog(t("tempPassword"), [{ label: email.value.trim(), value: r.tempPassword }]);
					await renderSchools(clear(panel));
					return false;
				} catch (err) {
					fail(err);
					return true;
				}
			},
		},
	]);
}

// Aggregated scores per group (no student names), with school totals to compare schools.
async function schoolReport(school) {
	const data = await api("GET", `/reports/school/${school.id}`).catch(fail);
	if (!data) return;
	const sum = (key) => data.rows.reduce((total, r) => total + (r[key] ?? 0), 0);
	const gradedRows = data.rows.filter((r) => r.nota_mitjana !== null);
	const weight = gradedRows.reduce((total, r) => total + r.corregits, 0);
	const average = weight ? gradedRows.reduce((total, r) => total + r.nota_mitjana * r.corregits, 0) / weight : null;
	const reviewed = sum("plantes_corregides");
	const accuracy = reviewed ? `${Math.round((sum("plantes_correctes") / reviewed) * 100)}%` : "—";
	modal(
		`${t("report")} — ${school.name}`,
		h(
			"div",
			{},
			h(
				"p",
				{},
				`${t("avgGrade")}: `,
				h("strong", {}, formatGrade(average)),
				` · ${t("col_encert")}: `,
				h("strong", {}, accuracy),
				` · ${t("col_corregits")}: `,
				h("strong", {}, sum("corregits")),
			),
			dataTable(
				data.columns.map((c) => ({
					label: colLabel(c),
					render: (r) => (c.key === "nota_mitjana" ? formatGrade(r[c.key]) : (r[c.key] ?? "—")),
				})),
				data.rows,
			),
		),
		[
			{ label: t("downloadCsv"), run: () => (downloadCsv(`/reports/school/${school.id}`, "informe-centre.csv").catch(fail), true) },
			{ label: t("close"), primary: true },
		],
	);
}
