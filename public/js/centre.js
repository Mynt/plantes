import { t } from "../i18n.js";
import { h, requireSession, shell, tabs } from "./core.js";
import { renderGroups, renderReports, renderStudents, renderTeachers } from "./people.js";

const info = await requireSession(["school_admin"]);
if (info) {
	const header = shell({ title: t("centreTitle"), user: info.user });
	header.querySelector(".app-header-title").append(
		h("a", { class: "muted", href: "/profesor/" }, t("goTeacherPanel")),
	);
	tabs(document.getElementById("app"), [
		{ id: "teachers", label: () => t("teachers"), render: renderTeachers },
		{ id: "groups", label: () => t("groups"), render: (p) => renderGroups(p, { canEdit: true }) },
		{ id: "students", label: () => t("students"), render: renderStudents },
		{ id: "reports", label: () => t("reports"), render: (p) => renderReports(p, { school: true }) },
	]);
}
