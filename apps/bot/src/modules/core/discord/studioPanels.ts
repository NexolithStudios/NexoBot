import { ContainerBuilder } from "discord.js";
import { form, textField } from "../../../platform/discord/form.ts";
import { button, picker, row, shorten, text } from "../../../platform/discord/panel.ts";
import { projectStatuses } from "../domain/labels.ts";
import type { Studio, StudioView } from "../services/createStudio.ts";
import { day, lines, links } from "./format.ts";
import { reportKey } from "./reportPanels.ts";

type StudioInfo = Awaited<ReturnType<Studio["info"]>>;

/** With these limits, the panel always fits in one message, which has room for 4,000 characters. */
const MAX_ABOUT = 600;
const MAX_LINKS = 500;
const SHOWN_PROJECTS = 10;

/** What people see about the studio. Until someone writes it, that's the name of the server. */
export const introduction = (studio: StudioInfo, serverName: string) =>
  lines(`## ${studio?.name ?? serverName}`, studio?.about, studio && links(studio.links));

const count = (number: number, one: string, many: string) =>
  `${number} ${number === 1 ? one : many}`;

export function studioPanel(view: StudioView, serverName: string): ContainerBuilder {
  const { studio, overview, waiting, drafts, canEdit } = view;
  const shown = overview.slice(0, SHOWN_PROJECTS);
  const projects = shown.map(({ project, openTasks, waiting: open, milestone }) => {
    const state = [projectStatuses[project.status], project.version].filter(Boolean).join(", ");
    const work = [
      count(openTasks, "open task", "open tasks"),
      count(open, "report waiting", "reports waiting"),
      milestone &&
        `next: ${shorten(milestone.title, 40)} (${milestone.done} of ${milestone.total}${
          milestone.dueOn ? `, due ${day(milestone.dueOn)}` : ""
        })`,
    ].filter(Boolean);
    return `**${project.name}** · ${state}\n-# ${work.join(" · ")}`;
  });
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(introduction(studio, serverName)),
    text(projects.join("\n") || "There are no projects yet. `/project create` adds the first one."),
    ...(overview.length > shown.length ? [text("-# `/projects` shows the others.")] : []),
  );
  if (waiting.length > 0) {
    const options = waiting.map((report) => ({
      value: report.id,
      label: `${reportKey(report)} ${report.title}`,
      description: report.project.name,
    }));
    const placeholder = `Answer a report (${waiting.length} waiting)`;
    panel.addActionRowComponents(row(picker("report.open", placeholder, options)));
  }
  if (drafts.length > 0) {
    const options = drafts.map(({ id, title, project }) => ({
      value: id,
      label: title,
      description: project.name,
    }));
    const placeholder = `Continue a draft (${drafts.length})`;
    panel.addActionRowComponents(row(picker("post.open", placeholder, options)));
  }
  if (canEdit) panel.addActionRowComponents(row(button("studio.edit", "Edit the introduction")));
  return panel;
}

export function studioForm(studio: StudioInfo, serverName: string) {
  return form(
    "studio.edit",
    "Introduction of the studio",
    textField("name", "Name", { max: 80, value: studio?.name ?? serverName }),
    textField("about", "About the studio", {
      max: MAX_ABOUT,
      long: true,
      optional: true,
      value: studio?.about,
      hint: "Everyone sees this when they use /projects.",
    }),
    textField("links", "Links", {
      max: MAX_LINKS,
      long: true,
      optional: true,
      value: studio?.links,
      hint: "One per line, like this: GitHub https://github.com/...",
    }),
  );
}
