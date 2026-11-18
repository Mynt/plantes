import { t } from "../i18n.js";
import { h, requireSession, shell, tabs } from "./core.js";
import { renderGroups, renderReports, renderStudents } from "./people.js";
import { renderLists } from "./lists.js";
import { renderReview } from "./review.js";

const info = await requireSession(["teacher", "school_admin"]);
if (info) {
	const header = shell({ title: t("teacherTitle"), user: info.user });
	if (info.user.role === "school_admin") {
		header.querySelector(".app-header-title").append(
			h("a", { class: "muted", href: "/centre/" }, t("goCentrePanel")),
		);
	}
	tabs(document.getElementById("app"), [
		{ id: "review", label: () => t("review"), render: renderReview },
		{ id: "lists", label: () => t("lists"), render: renderLists },
		{ id: "students", label: () => t("students"), render: renderStudents },
		{ id: "groups", label: () => t("groups"), render: (p) => renderGroups(p, { canEdit: false }) },
		{ id: "reports", label: () => t("reports"), render: (p) => renderReports(p, { school: false }) },
	]);
}
