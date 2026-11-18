import { getLang, renderLangSwitcher } from "../i18n.js";

renderLangSwitcher(document.getElementById("lang-switch"));

const show = () => {
	for (const a of document.querySelectorAll("article[data-lang]")) a.hidden = a.dataset.lang !== getLang();
};
window.addEventListener("langchange", show);
show();
