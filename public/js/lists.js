import { t } from "../i18n.js";
import { api, clear, colLabel, confirmDialog, dataTable, downloadCsv, fail, formatGrade, h, modal, toast } from "./core.js";
import { uploadPhoto } from "./images.js";

const badge = (on, yes, no) => h("span", { class: on ? "badge badge-ok" : "badge" }, on ? yes : no);

function groupChecks(groups, selected) {
	const boxes = groups.map((g) => ({
		box: h("input", { type: "checkbox", value: g.id, checked: selected.includes(g.id) }),
		g,
	}));
	return {
		el: h("div", { class: "checks" }, boxes.map(({ box, g }) => h("label", { class: "check" }, box, ` ${g.name}`))),
		values: () => boxes.filter((b) => b.box.checked).map((b) => b.box.value),
	};
}

export async function renderLists(panel) {
	const [{ lists }, { groups }] = await Promise.all([api("GET", "/lists"), api("GET", "/centre/groups")]);
	const refresh = () => renderLists(clear(panel));

	// ----- create -----
	const title = h("input", { required: true, maxlength: "150" });
	const description = h("textarea", { rows: "3", maxlength: "2000", placeholder: t("listDescriptionPlaceholder") });
	const plants = h("textarea", { rows: "5", required: true, placeholder: t("plantNamesPlaceholder") });
	const checks = groupChecks(groups, []);
	panel.append(
		h(
			"form",
			{
				class: "card",
				onsubmit: async (e) => {
					e.preventDefault();
					try {
						await api("POST", "/lists", {
							title: title.value,
							description: description.value,
							plants: plants.value.split("\n"),
							groupIds: checks.values(),
						});
						toast(t("saved"));
						await refresh();
					} catch (err) {
						fail(err);
					}
				},
			},
			h("h2", {}, t("newList")),
			h("div", { class: "field" }, h("label", {}, t("listTitle")), title),
			h("div", { class: "field" }, h("label", {}, t("listDescription")), description),
			h("div", { class: "field" }, h("label", {}, t("plantNamesOnePerLine")), plants),
			h("div", { class: "field" }, h("label", {}, t("assignGroups")), groups.length ? checks.el : h("p", { class: "muted" }, t("needGroupFirst"))),
			h("button", { class: "btn btn-primary", type: "submit" }, t("create")),
		),
	);

	// ----- existing lists -----
	if (lists.length === 0) {
		panel.append(h("div", { class: "card" }, h("p", { class: "muted" }, t("noLists"))));
		return;
	}
	for (const list of lists) {
		const groupNames = list.group_ids.map((id) => groups.find((g) => g.id === id)?.name).filter(Boolean);
		const patch = async (body) => {
			try {
				await api("PATCH", `/lists/${list.id}`, body);
				await refresh();
			} catch (err) {
				fail(err);
			}
		};
		panel.append(
			h(
				"div",
				{ class: "card" },
				h("h2", {}, list.title),
				h(
					"p",
					{ class: "muted" },
					t("listSummary", { plants: list.plants, completed: list.completed, total: list.submissions }),
					" · ",
					groupNames.join(", ") || t("noGroupsAssigned"),
				),
				h("p", {}, badge(list.published, t("published"), t("draft")), " ", badge(list.revealed, t("photosRevealed"), t("photosHidden"))),
				h(
					"div",
					{ class: "row-actions wrap" },
					h("button", { class: "btn btn-primary btn-small", type: "button", onclick: () => patch({ published: !list.published }) }, list.published ? t("unpublish") : t("publish")),
					h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: () => patch({ revealed: !list.revealed }) }, list.revealed ? t("hidePhotos") : t("revealPhotos")),
					h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: () => referencePhotos(list) }, t("referencePhotos")),
					h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: () => editList(list, groups, refresh) }, t("edit")),
					h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: () => listReport(list) }, t("results")),
					h(
						"button",
						{
							class: "btn btn-danger btn-small",
							type: "button",
							onclick: async () => {
								if (!(await confirmDialog(t("confirmDeleteList")))) return;
								try {
									await api("DELETE", `/lists/${list.id}`);
									await refresh();
								} catch (err) {
									fail(err);
								}
							},
						},
						t("delete"),
					),
				),
			),
		);
	}
}

async function editList(list, groups, refresh) {
	const detail = await api("GET", `/lists/${list.id}`);
	const title = h("input", { value: detail.list.title, maxlength: "150" });
	const description = h("textarea", { rows: "3", maxlength: "2000" }, detail.list.description);
	const plants = h("textarea", { rows: "6" }, detail.plants.map((p) => p.name).join("\n"));
	const checks = groupChecks(groups, detail.groupIds);
	modal(list.title, h("div", {},
		h("div", { class: "field" }, h("label", {}, t("listTitle")), title),
		h("div", { class: "field" }, h("label", {}, t("listDescription")), description),
		h("div", { class: "field" }, h("label", {}, t("plantNamesOnePerLine")), plants),
		h("div", { class: "field" }, h("label", {}, t("assignGroups")), checks.el),
	), [
		{ label: t("cancel") },
		{
			label: t("save"),
			primary: true,
			run: async () => {
				try {
					// Keep ids for plants whose name is unchanged so photos and answers survive edits.
					const names = plants.value.split("\n").map((s) => s.trim()).filter(Boolean);
					const pool = [...detail.plants];
					const next = names.map((name) => {
						const i = pool.findIndex((p) => p.name === name);
						return i >= 0 ? { id: pool.splice(i, 1)[0].id, name } : { name };
					});
					await api("PUT", `/lists/${list.id}/plants`, { plants: next });
					await api("PATCH", `/lists/${list.id}`, {
						title: title.value,
						description: description.value,
						groupIds: checks.values(),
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

async function referencePhotos(list) {
	const body = h("div", {});
	async function load() {
		const detail = await api("GET", `/lists/${list.id}`);
		clear(body).append(
			h("p", { class: "muted" }, t("referencePhotosHelp")),
			...detail.plants.map((p) => {
				const input = h("input", { type: "file", accept: "image/*", multiple: true, class: "visually-hidden" });
				input.addEventListener("change", async () => {
					for (const file of input.files) {
						try {
							await uploadPhoto("list_plant", p.id, file);
						} catch (err) {
							fail(err);
							break;
						}
					}
					await load();
				});
				return h(
					"div",
					{ class: "plant-card" },
					h("h3", {}, p.name),
					h(
						"div",
						{ class: "photo-grid" },
						p.photoIds.map((id) =>
							h(
								"figure",
								{ class: "photo" },
								h("img", { src: `/api/photos/${id}`, alt: p.name, loading: "lazy" }),
								h(
									"button",
									{
										class: "photo-remove",
										type: "button",
										"aria-label": t("delete"),
										onclick: async () => {
											try {
												await api("DELETE", `/photos/${id}`);
												await load();
											} catch (err) {
												fail(err);
											}
										},
									},
									"×",
								),
							),
						),
					),
					h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: () => input.click() }, t("addPhotos")),
					input,
				);
			}),
		);
	}
	await load();
	modal(`${t("referencePhotos")} — ${list.title}`, body, [{ label: t("close"), primary: true }]);
}

async function listReport(list) {
	const data = await api("GET", `/reports/list/${list.id}`).catch(fail);
	if (!data) return;
	modal(
		`${t("results")} — ${list.title}`,
		dataTable(
			data.columns.map((c) => ({
				label: colLabel(c),
				render: (r) => (c.key === "grade" ? formatGrade(r.grade) : c.key === "status" ? t(`submission_${r.status ?? "none"}`) : (r[c.key] ?? "—")),
			})),
			data.rows,
		),
		[
			{ label: t("downloadCsv"), run: () => (downloadCsv(`/reports/list/${list.id}`, "informe-llistat.csv").catch(fail), true) },
			{ label: t("close"), primary: true },
		],
	);
}
