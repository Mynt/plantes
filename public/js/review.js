import { t } from "../i18n.js";
import { api, clear, confirmDialog, dataTable, fail, formatDate, formatGrade, h, modal, toast } from "./core.js";
import { mapsLink } from "./geo.js";

export async function renderReview(panel) {
	const [{ groups }, { lists }] = await Promise.all([api("GET", "/centre/groups"), api("GET", "/lists")]);
	const group = h("select", { onchange: load }, h("option", { value: "" }, t("allGroups")), groups.map((g) => h("option", { value: g.id }, g.name)));
	const list = h("select", { onchange: load }, h("option", { value: "" }, t("allLists")), lists.map((l) => h("option", { value: l.id }, l.title)));
	const status = h(
		"select",
		{ onchange: load },
		h("option", { value: "" }, t("anyStatus")),
		h("option", { value: "submitted" }, t("submission_submitted")),
		h("option", { value: "graded" }, t("submission_graded")),
	);
	const out = h("div", {});

	async function load() {
		const q = new URLSearchParams();
		if (group.value) q.set("groupId", group.value);
		if (list.value) q.set("listId", list.value);
		if (status.value) q.set("status", status.value);
		const { submissions } = await api("GET", `/review/submissions?${q}`);
		clear(out).append(
			dataTable(
				[
					{ label: t("student"), render: (s) => h("strong", {}, s.student_name) },
					{ label: t("group"), key: "group_name" },
					{ label: t("delivery"), render: (s) => s.list_title ?? (s.title || t("freeSubmission")) },
					{ label: t("sentOn"), render: (s) => formatDate(s.submitted_at) },
					{ label: t("status"), render: (s) => h("span", { class: s.status === "graded" ? "badge badge-ok" : "badge badge-warn" }, t(`submission_${s.status}`)) },
					{ label: t("grade"), render: (s) => formatGrade(s.grade) },
					{ label: "", render: (s) => h("button", { class: "btn btn-primary btn-small", type: "button", onclick: () => openSubmission(panel, s.id) }, s.status === "graded" ? t("view") : t("correct")) },
				],
				submissions,
				{ empty: t("noSubmissionsYet") },
			),
		);
	}

	panel.append(
		h(
			"div",
			{ class: "card inline-form" },
			h("div", { class: "field" }, h("label", {}, t("group")), group),
			h("div", { class: "field" }, h("label", {}, t("list")), list),
			h("div", { class: "field" }, h("label", {}, t("status")), status),
		),
		h("div", { class: "card" }, out),
	);
	await load();
}

function locationBlock(p) {
	if (p.lat === null || p.lng === null) return h("p", { class: "muted" }, t("noLocation"));
	return h(
		"p",
		{ class: "muted" },
		`📍 ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)} · ${t(`geo_${p.geo_source}`)}${p.accuracy_m ? ` (±${Math.round(p.accuracy_m)} m)` : ""} · `,
		h("a", { href: mapsLink(p.lat, p.lng), target: "_blank", rel: "noopener" }, t("openMap")),
		" · ",
		h("a", { href: `https://maps.apple.com/?ll=${p.lat},${p.lng}&q=${encodeURIComponent(p.proposed_name || "")}`, target: "_blank", rel: "noopener" }, t("openAppleMaps")),
	);
}

function photoGrid(ids, alt) {
	return h(
		"div",
		{ class: "photo-grid" },
		ids.map((id) =>
			h(
				"button",
				{ class: "photo-btn", type: "button", onclick: () => modal(alt, h("img", { class: "photo-large", src: `/api/photos/${id}`, alt }), [{ label: t("close"), primary: true }]) },
				h("img", { src: `/api/photos/${id}`, alt, loading: "lazy" }),
			),
		),
	);
}

async function openSubmission(panel, id) {
	const { submission, plants } = await api("GET", `/review/submissions/${id}`);
	const locked = submission.status === "graded";

	const rows = plants.map((p) => {
		const status = h(
			"select",
			{ disabled: locked },
			["pending", "correct", "partial", "incorrect"].map((s) => h("option", { value: s, selected: p.review_status === s }, t(`review_${s}`))),
		);
		const correctName = h("input", { value: p.correct_name ?? "", maxlength: "100", disabled: locked });
		const comment = h("input", { value: p.review_comment ?? "", maxlength: "1000", disabled: locked });
		return {
			p,
			status,
			correctName,
			comment,
			el: h(
				"div",
				{ class: "plant-card" },
				h("h3", {}, p.list_plant_name ? `${p.list_plant_name} → ` : "", h("em", {}, p.proposed_name || t("noName"))),
				h("p", { class: "muted" }, [p.habitat, p.notes].filter(Boolean).join(" — ")),
				locationBlock(p),
				photoGrid(p.photoIds, p.proposed_name || ""),
				h("div", { class: "field" }, h("label", {}, t("reviewStatus")), status),
				h("div", { class: "field" }, h("label", {}, t("correctName")), correctName),
				h("div", { class: "field" }, h("label", {}, t("comment")), comment),
			),
		};
	});

	const grade = h("input", { type: "number", min: "0", max: "10", step: "0.1", value: submission.grade ?? "", disabled: locked });
	const comment = h("textarea", { rows: "3", maxlength: "2000", disabled: locked }, submission.teacher_comment ?? "");

	async function save(finalize) {
		try {
			const r = await api("PUT", `/review/submissions/${id}/grade`, {
				plants: rows.map((row) => ({
					id: row.p.id,
					reviewStatus: row.status.value,
					correctName: row.correctName.value,
					comment: row.comment.value,
				})),
				grade: grade.value === "" ? undefined : Number(grade.value),
				teacherComment: comment.value,
				finalize,
			});
			toast(finalize ? t("resultPublished") : t("saved"));
			if (finalize) {
				clear(panel);
				location.hash = "#review";
				await renderReview(panel);
			} else {
				grade.value = r.grade ?? "";
			}
		} catch (err) {
			fail(err);
		}
	}

	clear(panel).append(
		h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: async () => (clear(panel), renderReview(panel)) }, `← ${t("back")}`),
		h(
			"div",
			{ class: "card" },
			h("h2", {}, submission.student_name),
			h("p", { class: "muted" }, `${submission.list_title ?? (submission.title || t("freeSubmission"))} · ${formatDate(submission.submitted_at)}`),
			h("p", {}, h("span", { class: locked ? "badge badge-ok" : "badge badge-warn" }, t(`submission_${submission.status}`)), submission.complete ? h("span", { class: "badge badge-ok" }, ` ${t("complete")}`) : null),
		),
		...rows.map((r) => r.el),
		h(
			"div",
			{ class: "card" },
			h("div", { class: "field" }, h("label", {}, t("overallGrade")), grade, h("small", { class: "muted" }, t("gradeAutoHelp"))),
			h("div", { class: "field" }, h("label", {}, t("generalComment")), comment),
			locked
				? h("button", {
						class: "btn btn-secondary",
						type: "button",
						onclick: async () => {
							if (!(await confirmDialog(t("confirmReopen")))) return;
							await api("POST", `/review/submissions/${id}/reopen`).catch(fail);
							await openSubmission(panel, id);
						},
					}, t("reopen"))
				: h(
						"div",
						{ class: "row-actions wrap" },
						h("button", { class: "btn btn-secondary", type: "button", onclick: () => save(false) }, t("save")),
						h("button", { class: "btn btn-primary", type: "button", onclick: () => save(true) }, t("saveAndPublish")),
					),
		),
	);
}
