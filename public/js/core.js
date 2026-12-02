import { t, hasKey, renderLangSwitcher } from "../i18n.js";

// ---------- DOM helper ----------
// h("div", {class: "x", onclick: fn}, "text", childNode, [more, children])
export function h(tag, attrs, ...children) {
	const el = document.createElement(tag);
	for (const [key, value] of Object.entries(attrs ?? {})) {
		if (value === undefined || value === null || value === false) continue;
		if (key.startsWith("on") && typeof value === "function") {
			el.addEventListener(key.slice(2).toLowerCase(), value);
		} else if (key === "class") {
			el.className = value;
		} else if (key === "value") {
			el.value = value;
		} else if (value === true) {
			el.setAttribute(key, "");
		} else {
			el.setAttribute(key, value);
		}
	}
	const add = (child) => {
		if (Array.isArray(child)) child.forEach(add);
		else if (child === null || child === undefined || child === false) return;
		else el.append(child instanceof Node ? child : document.createTextNode(String(child)));
	};
	children.forEach(add);
	return el;
}

// Like el.append, but accepts arrays and ignores null/false (native append would print "null").
export function append(parent, ...children) {
	const flat = children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false);
	parent.append(...flat);
	return parent;
}

export function clear(el) {
	el.replaceChildren();
	return el;
}

// ---------- API ----------
export class ApiError extends Error {
	constructor(status, code) {
		super(code);
		this.status = status;
		this.code = code;
	}
}

export async function api(method, path, body) {
	const headers = { "x-requested-with": "plantes" };
	let payload;
	if (body instanceof FormData) {
		payload = body;
	} else if (body !== undefined) {
		headers["content-type"] = "application/json";
		payload = JSON.stringify(body);
	}
	const res = await fetch(`/api${path}`, { method, headers, body: payload, credentials: "same-origin" });
	const type = res.headers.get("content-type") ?? "";
	const data = type.includes("json") ? await res.json() : null;
	if (!res.ok) {
		const code = data?.error ?? "server_error";
		if (res.status === 401 && !path.startsWith("/auth/")) location.href = "/";
		throw new ApiError(res.status, code);
	}
	return data;
}

export const errorText = (err) => {
	const key = `err_${err?.code ?? "server_error"}`;
	return hasKey(key) ? t(key) : t("err_server_error");
};

// ---------- session ----------
const HOME = {
	sysadmin: "/sistema/",
	school_admin: "/centre/",
	teacher: "/profesor/",
	student: "/alumne/",
};
export const homeFor = (role) => HOME[role] ?? "/";

export async function me() {
	return api("GET", "/auth/me");
}

// Verifies the session and the role; redirects to the portal otherwise.
export async function requireSession(roles) {
	let info;
	try {
		info = await me();
	} catch {
		location.href = "/";
		return null;
	}
	if (!info.user) {
		location.href = "/";
		return null;
	}
	if (!roles.includes(info.user.role)) {
		location.href = homeFor(info.user.role);
		return null;
	}
	if (info.user.must_change_password) {
		await forcePasswordChange();
		return requireSession(roles);
	}
	if (!info.privacyAccepted) await askPrivacy(info.privacyVersion, info.user.role === "student");
	return info;
}

export async function logout() {
	await api("POST", "/auth/logout").catch(() => {});
	location.href = "/";
}

// ---------- layout ----------
export function toast(message, kind = "info") {
	let box = document.getElementById("toasts");
	if (!box) {
		box = h("div", { id: "toasts", "aria-live": "polite" });
		document.body.append(box);
	}
	const item = h("div", { class: `toast toast-${kind}`, role: "status" }, message);
	box.append(item);
	setTimeout(() => item.remove(), kind === "error" ? 6000 : 3500);
}

export const fail = (err) => toast(errorText(err), "error");

// Header with logo, title, language switch and (optional) sign-out.
export function shell({ title, user }) {
	const lang = h("div", { id: "lang-switch" });
	const header = h(
		"header",
		{ class: "app-header" },
		h("img", { class: "app-header-logo", src: "/assets/apple-touch-icon.png", alt: "" }),
		h("div", { class: "app-header-title" }, h("strong", {}, title), user ? h("span", { class: "muted" }, user.name) : null),
		lang,
		user ? h("button", { class: "btn btn-secondary btn-small", type: "button", onclick: logout }, t("logout")) : null,
	);
	renderLangSwitcher(lang);
	document.body.prepend(header);
	return header;
}

// Tab bar. tabs = [{id, label(), render(container)}]; remembers the active one in the hash.
export function tabs(container, items) {
	const bar = h("nav", { class: "tabs", role: "tablist" });
	const panel = h("main", { class: "container" });
	container.append(bar, panel);
	let current = null;

	function show(id) {
		current = items.find((i) => i.id === id) ?? items[0];
		history.replaceState(null, "", `#${current.id}`);
		for (const b of bar.children) b.classList.toggle("active", b.dataset.id === current.id);
		clear(panel);
		Promise.resolve(current.render(panel)).catch(fail);
	}
	function drawBar() {
		clear(bar);
		for (const item of items) {
			bar.append(
				h("button", { type: "button", role: "tab", "data-id": item.id, onclick: () => show(item.id) }, item.label()),
			);
		}
		for (const b of bar.children) b.classList.toggle("active", current && b.dataset.id === current.id);
	}
	drawBar();
	window.addEventListener("langchange", () => {
		drawBar();
		if (current) show(current.id);
	});
	show(location.hash.slice(1) || items[0].id);
	return { show };
}

// ---------- dialogs ----------
export function modal(title, body, actions = []) {
	const dialog = h("dialog", { class: "modal" });
	const close = () => {
		dialog.close();
		dialog.remove();
	};
	dialog.append(
		h("h2", {}, title),
		h("div", { class: "modal-body" }, body),
		h("div", { class: "modal-actions" }, actions.map((a) =>
			h(
				"button",
				{
					type: "button",
					class: `btn ${a.primary ? "btn-primary" : "btn-secondary"}`,
					onclick: async () => {
						if (a.run) {
							const keepOpen = await a.run();
							if (keepOpen === true) return;
						}
						close();
					},
				},
				a.label,
			),
		)),
	);
	dialog.addEventListener("cancel", (e) => {
		if (actions.some((a) => a.required)) e.preventDefault();
	});
	document.body.append(dialog);
	dialog.showModal();
	return { close, dialog };
}

export function confirmDialog(message) {
	return new Promise((resolve) => {
		modal(message, [], [
			{ label: t("cancel"), run: () => resolve(false) },
			{ label: t("confirm"), primary: true, run: () => resolve(true) },
		]);
	});
}

// Shows a secret (temporary password or student code) once, with copy support.
export function secretDialog(title, rows) {
	const body = h(
		"div",
		{},
		h("p", { class: "muted" }, t("secretOnce")),
		h(
			"table",
			{ class: "table" },
			rows.map((r) =>
				h("tr", {}, h("td", {}, r.label), h("td", {}, h("code", { class: "secret" }, r.value))),
			),
		),
	);
	const text = rows.map((r) => `${r.label}\t${r.value}`).join("\n");
	modal(title, body, [
		{
			label: t("copy"),
			run: async () => {
				await navigator.clipboard?.writeText(text).catch(() => {});
				toast(t("copied"));
				return true;
			},
		},
		{ label: t("close"), primary: true },
	]);
}

// ---------- forced flows ----------
function forcePasswordChange() {
	return new Promise((resolve) => {
		const current = h("input", { type: "password", autocomplete: "current-password", required: true });
		const next = h("input", { type: "password", autocomplete: "new-password", required: true, minlength: "10" });
		const status = h("p", { class: "status-bad" });
		const body = h(
			"div",
			{},
			h("p", {}, t("mustChangePassword")),
			h("div", { class: "field" }, h("label", {}, t("currentPassword")), current),
			h("div", { class: "field" }, h("label", {}, t("newPassword")), next, h("small", { class: "muted" }, t("passwordRule"))),
			status,
		);
		const { close } = modal(t("changePassword"), body, [
			{
				label: t("save"),
				primary: true,
				required: true,
				run: async () => {
					try {
						await api("POST", "/auth/change-password", { current: current.value, next: next.value });
						resolve();
						return false;
					} catch (err) {
						status.textContent = errorText(err);
						return true;
					}
				},
			},
		]);
		void close;
	});
}

// Students are minors: they are informed, while consent comes from their guardians on paper.
function askPrivacy(version, isStudent) {
	return new Promise((resolve) => {
		const body = h(
			"div",
			{},
			h("p", {}, t(isStudent ? "privacyIntroStudent" : "privacyIntro")),
			h("p", {}, h("a", { href: "/privacitat.html", target: "_blank", rel: "noopener" }, t("readPrivacy"))),
		);
		modal(t("privacyTitle"), body, [
			...(isStudent ? [{ label: t("logout"), run: () => logout().then(() => true) }] : []),
			{
				label: t(isStudent ? "understood" : "acceptPrivacy"),
				primary: true,
				required: true,
				run: async () => {
					await api("POST", "/auth/consent", { kind: "privacy", granted: true, version });
					resolve();
					return false;
				},
			},
		]);
	});
}

// ---------- formatting ----------
export const colLabel = (col) => (hasKey(`col_${col.key}`) ? t(`col_${col.key}`) : col.label);

export function formatGrade(v) {
	return v === null || v === undefined ? "—" : Number(v).toLocaleString(undefined, { maximumFractionDigits: 1 });
}

export function formatDate(iso) {
	if (!iso) return "—";
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}

export function downloadCsv(path, filename) {
	return fetch(`/api${path}${path.includes("?") ? "&" : "?"}format=csv`, {
		headers: { "x-requested-with": "plantes" },
		credentials: "same-origin",
	})
		.then((r) => r.blob())
		.then((blob) => {
			const a = h("a", { href: URL.createObjectURL(blob), download: filename });
			a.click();
			setTimeout(() => URL.revokeObjectURL(a.href), 1000);
		});
}

export function dataTable(columns, rows, opts = {}) {
	return h(
		"div",
		{ class: "table-wrap" },
		h(
			"table",
			{ class: "table" },
			h("thead", {}, h("tr", {}, columns.map((c) => h("th", {}, c.label)))),
			h(
				"tbody",
				{},
				rows.length === 0
					? h("tr", {}, h("td", { colspan: columns.length, class: "muted" }, opts.empty ?? t("nothingYet")))
					: rows.map((r) =>
							h("tr", {}, columns.map((c) => h("td", {}, c.render ? c.render(r) : (r[c.key] ?? "—")))),
						),
			),
		),
	);
}
