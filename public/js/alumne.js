import { t } from "../i18n.js";
import { api, append, clear, confirmDialog, fail, formatDate, formatGrade, h, modal, requireSession, shell, toast } from "./core.js";
import { mapsLink, parseCoordinates } from "./geo.js";
import { currentPosition, readPhotoMeta, uploadPhoto } from "./images.js";

const info = await requireSession(["student"]);
const app = document.getElementById("app");
let locationConsent = info?.locationConsent ?? null; // null = never asked
const locationAllowed = info?.user?.location_allowed === 1; // authorised by the family

if (info) {
	shell({ title: t("studentTitle"), user: info.user });
	registerServiceWorker();
	window.addEventListener("langchange", () => route());
	window.addEventListener("hashchange", route);
	route();
}

function registerServiceWorker() {
	if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
}

function route() {
	const hash = location.hash.slice(1);
	clear(app);
	if (hash.startsWith("s/")) return editor(hash.slice(2)).catch(fail);
	return home().catch(fail);
}

// ---------- home ----------

async function home() {
	const [{ lists }, { submissions }] = await Promise.all([api("GET", "/student/lists"), api("GET", "/student/submissions")]);
	const free = submissions.filter((s) => !s.list_id);

	const open = async (list) => {
		const r = await api("POST", "/student/submissions", { listId: list.id }).catch(fail);
		if (r) location.hash = `#s/${r.id}`;
	};

	append(app,
		h("h1", {}, t("myLists")),
		lists.length === 0
			? h("div", { class: "card" }, h("p", { class: "muted" }, t("noListsForYou")))
			: lists.map((l) =>
					h(
						"button",
						{ class: "card card-button", type: "button", onclick: () => open(l) },
						h("strong", {}, l.title),
						l.description ? h("p", { class: "muted" }, l.description) : null,
						h("span", { class: `badge ${l.status === "graded" ? "badge-ok" : l.status === "submitted" ? "badge-warn" : ""}` }, t(`submission_${l.status ?? "todo"}`)),
						l.status === "graded" ? h("span", { class: "badge badge-ok" }, `${t("grade")}: ${formatGrade(l.grade)}`) : null,
					),
				),
		h("h2", {}, t("freeObservations")),
		h(
			"button",
			{
				class: "btn btn-primary",
				type: "button",
				onclick: async () => {
					const r = await api("POST", "/student/submissions", { title: "" }).catch(fail);
					if (r) {
						await api("POST", `/student/submissions/${r.id}/plants`).catch(fail);
						location.hash = `#s/${r.id}`;
					}
				},
			},
			t("newFreeObservation"),
		),
		free.map((s) =>
			h(
				"a",
				{ class: "card card-button", href: `#s/${s.id}` },
				h("strong", {}, s.title || t("freeSubmission")),
				h("span", { class: "muted" }, `${formatDate(s.created_at)} · ${t("plantsCount", { n: s.plants })}`),
				h("span", { class: `badge ${s.status === "graded" ? "badge-ok" : s.status === "submitted" ? "badge-warn" : ""}` }, t(`submission_${s.status}`)),
			),
		),
	);
}

// ---------- editor ----------

async function editor(id) {
	const data = await api("GET", `/student/submissions/${id}`);
	const { submission, plants, list, referencePhotos } = data;
	const locked = submission.status === "graded";
	const isList = !!submission.list_id;

	const title = h("input", { value: submission.title ?? "", maxlength: "150", disabled: locked || isList, placeholder: t("titlePlaceholder") });
	const cards = plants.map((p) => plantCard(id, p, locked, referencePhotos[p.list_plant_id] ?? []));

	const saveAll = async () => {
		await Promise.all(cards.map((c) => c.save()));
		if (!isList && !locked) await api("PATCH", `/student/submissions/${id}`, { title: title.value, observedOn: null });
	};
	// Cards re-render the editor after photo changes; each card has already saved itself.
	cards.forEach((c) => (c.reload = async () => (clear(app), editor(id))));

	append(app,
		h("a", { href: "#", class: "back" }, `← ${t("back")}`),
		h("h1", {}, list?.title ?? (title.value || t("freeSubmission"))),
		list?.description ? h("p", { class: "muted" }, list.description) : null,
		locked
			? h(
					"div",
					{ class: "card result" },
					h("h2", {}, `${t("yourGrade")}: ${formatGrade(submission.grade)}`),
					submission.teacher_comment ? h("p", {}, submission.teacher_comment) : null,
				)
			: h("p", { class: "muted" }, t(submission.status === "submitted" ? "sentCanEdit" : "draftHelp")),
		!isList && !locked ? h("div", { class: "field" }, h("label", {}, t("title")), title) : null,
		...cards.map((c) => c.el),
		!isList && !locked
			? h("button", { class: "btn btn-secondary", type: "button", onclick: async () => {
					await saveAll();
					await api("POST", `/student/submissions/${id}/plants`).catch(fail);
					clear(app);
					await editor(id);
				} }, t("addPlant"))
			: null,
		locked
			? null
			: h(
					"div",
					{ class: "sticky-actions" },
					h("button", { class: "btn btn-secondary", type: "button", onclick: async () => { await saveAll().catch(fail); toast(t("saved")); } }, t("saveDraft")),
					h("button", { class: "btn btn-primary", type: "button", onclick: () => submit(id, saveAll) }, t("send")),
				),
	);
}

async function submit(id, saveAll) {
	try {
		await saveAll();
		const r = await api("POST", `/student/submissions/${id}/submit`);
		modal(t("sentTitle"), h("p", {}, r.complete ? t("sentComplete") : t("sentIncomplete")), [
			{ label: t("close"), primary: true, run: () => ((location.hash = ""), false) },
		]);
	} catch (err) {
		if (err.code === "nothing_to_submit") toast(t("err_nothing_to_submit"), "error");
		else fail(err);
	}
}

function plantCard(subId, plant, locked, refPhotoIds) {
	let position =
		plant.lat !== null && plant.lng !== null
			? { lat: plant.lat, lng: plant.lng, accuracyM: plant.accuracy_m, source: plant.geo_source }
			: null;
	let takenAt = plant.taken_at;

	const name = h("input", { value: plant.proposed_name, maxlength: "100", disabled: locked, required: true, autocapitalize: "sentences" });
	const habitat = h("input", { value: plant.habitat, maxlength: "200", disabled: locked });
	const notes = h("textarea", { rows: "2", maxlength: "1000", disabled: locked }, plant.notes);

	async function save() {
		if (locked) return;
		await api("PUT", `/student/submissions/${subId}/plants/${plant.id}`, {
			proposedName: name.value,
			habitat: habitat.value,
			notes: notes.value,
			lat: position?.lat,
			lng: position?.lng,
			accuracyM: position?.accuracyM,
			geoSource: position?.source,
			takenAt,
		});
	}
	const api_ = { save, reload: async () => {}, el: null };
	for (const field of [name, habitat, notes]) field.addEventListener("change", () => save().catch(fail));

	// --- photos ---
	const camera = h("input", { type: "file", accept: "image/*", capture: "environment", class: "visually-hidden" });
	const gallery = h("input", { type: "file", accept: "image/*", multiple: true, class: "visually-hidden" });
	const progress = h("p", { class: "muted", role: "status" });

	async function addFiles(files, fromCamera) {
		for (const file of files) {
			try {
				progress.textContent = t("uploading");
				const meta = await readPhotoMeta(file);
				if (locationAllowed && !position && meta.position) {
					position = { ...meta.position, accuracyM: null, source: "exif" };
				} else if (locationAllowed && !position && fromCamera) {
					const fix = await tryGps();
					if (fix) position = { ...fix, source: "gps" };
				}
				if (meta.takenAt && !takenAt) takenAt = meta.takenAt;
				else if (!takenAt) takenAt = new Date().toISOString();
				await save();
				await uploadPhoto("submission_plant", plant.id, file);
			} catch (err) {
				progress.textContent = "";
				if (err.code === "storage_unavailable") toast(t("err_storage_unavailable"), "error");
				else if (err.code === "too_many_photos") toast(t("err_too_many_photos"), "error");
				else fail(err);
				break;
			}
		}
		progress.textContent = "";
		await api_.reload();
	}
	camera.addEventListener("change", () => addFiles([...camera.files], true));
	gallery.addEventListener("change", () => addFiles([...gallery.files], false));

	const photos = h(
		"div",
		{ class: "photo-grid" },
		plant.photoIds.map((pid) =>
			h(
				"figure",
				{ class: "photo" },
				h("img", { src: `/api/photos/${pid}`, alt: plant.proposed_name, loading: "lazy" }),
				locked
					? null
					: h("button", {
							class: "photo-remove",
							type: "button",
							"aria-label": t("delete"),
							onclick: async () => {
								if (!(await confirmDialog(t("confirmDeletePhoto")))) return;
								await api("DELETE", `/photos/${pid}`).catch(fail);
								await save().catch(() => {});
								await api_.reload();
							},
						}, "×"),
			),
		),
	);

	// --- location ---
	const where = h("div", { class: "location" });
	function drawLocation() {
		clear(where);
		if (!locationAllowed) {
			where.append(h("p", { class: "muted" }, t("locationNotAllowed")));
			return;
		}
		if (position) {
			where.append(
				h("p", {}, `📍 ${position.lat.toFixed(5)}, ${position.lng.toFixed(5)} `, h("span", { class: "muted" }, `(${t(`geo_${position.source}`)})`), " ", h("a", { href: mapsLink(position.lat, position.lng), target: "_blank", rel: "noopener" }, t("openMap"))),
			);
		} else {
			where.append(h("p", { class: "muted" }, t("noLocationYet")));
		}
		if (!locked) {
			where.append(
				h(
					"div",
					{ class: "row-actions wrap" },
					h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: useGps }, t("useMyLocation")),
					h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: manualLocation }, t("enterLocation")),
					position ? h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: () => ((position = null), save().then(drawLocation).catch(fail)) }, t("removeLocation")) : null,
				),
			);
		}
	}
	async function useGps() {
		const fix = await tryGps(true);
		if (fix) {
			position = { ...fix, source: "gps" };
			await save().catch(fail);
			drawLocation();
		}
	}
	function manualLocation() {
		const input = h("textarea", { rows: "3", placeholder: t("coordinatesPlaceholder"), autocapitalize: "off", spellcheck: "false" });
		const error = h("p", { class: "status-bad", role: "alert" });
		modal(t("enterLocation"), h("div", {}, h("p", { class: "muted" }, t("manualLocationHelp")), input, error), [
			{ label: t("cancel") },
			{
				label: t("save"),
				primary: true,
				run: async () => {
					const c = parseCoordinates(input.value);
					if (!c) {
						error.textContent = t("coordinatesInvalid");
						return true;
					}
					position = { ...c, accuracyM: null, source: "manual" };
					await save().catch(fail);
					drawLocation();
					return false;
				},
			},
		]);
	}
	drawLocation();

	const referenceBlock = refPhotoIds.length
		? h("div", {}, h("h4", {}, t("correctPhotos")), h("div", { class: "photo-grid" }, refPhotoIds.map((rid) => h("figure", { class: "photo" }, h("img", { src: `/api/photos/${rid}`, alt: plant.list_plant_name ?? "", loading: "lazy" })))))
		: null;
	const feedback =
		locked && plant.review_status !== "pending"
			? h(
					"div",
					{ class: `feedback feedback-${plant.review_status}` },
					h("strong", {}, t(`review_${plant.review_status}`)),
					plant.correct_name ? h("p", {}, `${t("correctName")}: ${plant.correct_name}`) : null,
					plant.review_comment ? h("p", {}, plant.review_comment) : null,
				)
			: null;

	api_.el = h(
		"section",
		{ class: "card plant" },
		plant.list_plant_name ? h("h2", {}, plant.list_plant_name) : null,
		h("div", { class: "field" }, h("label", {}, plant.list_plant_name ? t("yourIdentification") : t("plantName")), name),
		photos,
		progress,
		locked
			? null
			: h(
					"div",
					{ class: "row-actions wrap" },
					h("button", { class: "btn btn-primary btn-small", type: "button", onclick: () => camera.click() }, `📷 ${t("takePhoto")}`),
					h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: () => gallery.click() }, `🖼️ ${t("chooseGallery")}`),
					camera,
					gallery,
				),
		locked ? null : h("details", { class: "muted" }, h("summary", {}, t("permissionsHelpTitle")), h("p", {}, t("permissionsHelp"))),
		where,
		h("div", { class: "field" }, h("label", {}, t("habitat")), habitat),
		h("div", { class: "field" }, h("label", {}, t("notes")), notes),
		feedback,
		referenceBlock,
		!locked && !plant.list_plant_id
			? h("button", { class: "btn btn-danger btn-small", type: "button", onclick: async () => {
					if (!(await confirmDialog(t("confirmDeletePlant")))) return;
					await api("DELETE", `/student/submissions/${subId}/plants/${plant.id}`).catch(fail);
					await api_.reload();
				} }, t("removePlant"))
			: null,
	);
	return api_;
}

// Asks once for permission to record the location, then reads the GPS.
async function tryGps(explicit = false) {
	if (locationConsent === null || (explicit && locationConsent === false)) {
		const ok = await askLocationConsent();
		if (!ok) return null;
	} else if (locationConsent === false) {
		return null;
	}
	try {
		return await currentPosition();
	} catch (err) {
		toast(err?.code === 1 ? t("gpsDenied") : t("gpsFailed"), "error");
		return null;
	}
}

function askLocationConsent() {
	return new Promise((resolve) => {
		const decide = async (granted) => {
			locationConsent = granted;
			await api("POST", "/auth/consent", { kind: "location", granted }).catch(() => {});
			resolve(granted);
		};
		modal(t("locationConsentTitle"), h("p", {}, t("locationConsentText")), [
			{ label: t("no"), run: () => decide(false) },
			{ label: t("yes"), primary: true, run: () => decide(true) },
		]);
	});
}
