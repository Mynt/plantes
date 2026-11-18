import { t, renderLangSwitcher } from "../i18n.js";
import { api, h, errorText, homeFor, me, clear } from "./core.js";

renderLangSwitcher(document.getElementById("lang-switch"));
const root = document.getElementById("portal");

async function draw() {
	const info = await me().catch(() => ({ user: null }));
	if (info.user) {
		location.href = homeFor(info.user.role);
		return;
	}
	clear(root);

	const studentStatus = h("p", { class: "status-bad", role: "alert" });
	const code = h("input", {
		id: "code",
		autocomplete: "off",
		autocapitalize: "characters",
		spellcheck: "false",
		inputmode: "text",
		placeholder: "XXXX-XXXX",
		required: true,
		class: "code-input",
	});
	const studentForm = h(
		"form",
		{
			class: "card",
			onsubmit: async (e) => {
				e.preventDefault();
				studentStatus.textContent = "";
				try {
					await api("POST", "/auth/student-login", { code: code.value });
					location.href = "/alumne/";
				} catch (err) {
					studentStatus.textContent = errorText(err);
				}
			},
		},
		h("h1", {}, t("studentAccess")),
		h("p", { class: "muted" }, t("studentAccessHelp")),
		h("div", { class: "field" }, h("label", { for: "code" }, t("accessCode")), code),
		h("button", { class: "btn btn-primary", type: "submit" }, t("enter")),
		studentStatus,
	);

	const staffStatus = h("p", { class: "status-bad", role: "alert" });
	const email = h("input", { id: "email", type: "email", autocomplete: "username", required: true });
	const password = h("input", { id: "password", type: "password", autocomplete: "current-password", required: true });
	const staffForm = h(
		"form",
		{
			class: "card",
			onsubmit: async (e) => {
				e.preventDefault();
				staffStatus.textContent = "";
				try {
					await api("POST", "/auth/login", { email: email.value.trim(), password: password.value });
					await draw();
				} catch (err) {
					staffStatus.textContent = errorText(err);
				}
			},
		},
		h("h2", {}, t("staffAccess")),
		h("div", { class: "field" }, h("label", { for: "email" }, t("email")), email),
		h("div", { class: "field" }, h("label", { for: "password" }, t("password")), password),
		h("button", { class: "btn btn-secondary", type: "submit" }, t("enter")),
		staffStatus,
	);

	root.append(studentForm, staffForm);
}

window.addEventListener("langchange", draw);
draw();
