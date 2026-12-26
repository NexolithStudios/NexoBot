import { ButtonStyle, ContainerBuilder } from "discord.js";
import { form, pickField, textField } from "../../../platform/discord/form.ts";
import { button, row, shorten, text } from "../../../platform/discord/panel.ts";
import { isWebAddress } from "../domain/input.ts";
import { itemKey } from "../domain/itemKey.ts";
import { optionsOf, severities, type ReportKind } from "../domain/labels.ts";
import type { Project } from "../services/createProjects.ts";
import type { Report } from "../services/createReports.ts";
import { ago, facts, lines, link } from "./format.ts";

const WORDS = {
  bug: { name: "Bug", vote: "I have this too", finish: "Fixed" },
  idea: { name: "Suggestion", vote: "I want this", finish: "Added" },
} as const;

export const reportKey = (report: Pick<Report, "project" | "number">) =>
  itemKey(report.project, report.number);

function describeStatus({ kind, status, answer }: Report): string {
  switch (status) {
    case "new":
      return "Waiting for an answer";
    case "accepted":
      return kind === "bug" ? "Confirmed, we're on it" : "Accepted, we want to do this";
    case "done":
      return WORDS[kind].finish;
    case "duplicate":
      return answer ?? "Duplicate";
    case "declined":
      return `Declined. ${answer ?? ""}`;
  }
}

/** The post that members see. Staff use the buttons in the second row. */
export function reportCard(report: Report): ContainerBuilder {
  const { id, kind, status, title, details, severity, version, evidence, tasks } = report;
  const words = WORDS[kind];
  const [task] = tasks;
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(
      lines(
        `### ${words.name} ${reportKey(report)}: ${title}`,
        shorten(details, 2_000),
        "",
        facts({
          Severity: severity && severities[severity],
          Version: version,
          Evidence: evidence && (isWebAddress(evidence) ? link("Open", evidence) : evidence),
        }),
        facts({
          Status: describeStatus(report),
          Task: task && itemKey(report.project, task.number),
          Release: report.release?.publishedAt ? report.release.version : null,
        }),
        `-# ${report.project.name}, sent by <@${report.reporterId}> ${ago(report.createdAt)}`,
      ),
    ),
  );
  if (report.closedAt) {
    return panel.addActionRowComponents(row(button(`report.reopen:${id}`, "Reopen")));
  }

  const count = report.votes.length;
  const staff =
    status === "new"
      ? [button(`report.accept:${id}`, "Accept", ButtonStyle.Success)]
      : [button(`report.finish:${id}`, words.finish, ButtonStyle.Success)];
  if (!task) staff.push(button(`report.task:${id}`, "Make a task"));
  staff.push(
    button(`report.duplicate:${id}`, "Duplicate"),
    button(`report.decline:${id}`, "Decline"),
  );
  return panel.addActionRowComponents(
    row(
      button(
        `report.vote:${id}`,
        count > 0 ? `${words.vote} (${count})` : words.vote,
        ButtonStyle.Primary,
      ),
    ),
    row(...staff),
  );
}

export function reportForm(project: Project, kind: ReportKind) {
  const id = `report.send:${project.id}:${kind}`;
  if (kind === "idea") {
    return form(
      id,
      `Suggestion for ${project.name}`,
      textField("title", "Your idea in one line", { max: 100 }),
      textField("details", "How would it work, and why would it be good?", {
        max: 2_000,
        long: true,
      }),
    );
  }
  return form(
    id,
    `Bug in ${project.name}`,
    textField("title", "What is wrong, in one line", { max: 100 }),
    textField("details", "What happened, and how can we make it happen?", {
      max: 2_000,
      long: true,
    }),
    pickField("severity", "How bad is it?", optionsOf(severities), "minor"),
    textField("version", "Which version?", { max: 30, optional: true, value: project.version }),
    textField("evidence", "Link to a screenshot, video or log", {
      max: 400,
      optional: true,
      hint: "Or post it in the chat, hold that message, and choose Apps, Report as bug.",
    }),
  );
}

/** Opens from the menu of a message, so it still has to ask for the project. */
export function reportFromMessageForm(
  projects: readonly Project[],
  message: { readonly address: string; readonly content: string },
) {
  return form(
    `report.fromMessage:${message.address}`,
    "Report this message as a bug",
    pickField(
      "project",
      "Project",
      projects.map(({ id, name }) => ({ value: id, label: name })),
    ),
    textField("title", "What is wrong, in one line", { max: 100 }),
    textField("details", "What happened?", { max: 2_000, long: true, value: message.content }),
    pickField("severity", "How bad is it?", optionsOf(severities), "minor"),
    textField("version", "Which version?", { max: 30, optional: true }),
  );
}

export const declineForm = (report: Report) =>
  form(
    `report.decline:${report.id}`,
    `Decline ${reportKey(report)}`,
    textField("reason", "Why? Everyone can read this.", { max: 300, long: true }),
  );

export const duplicateForm = (report: Report) =>
  form(
    `report.duplicate:${report.id}`,
    `${reportKey(report)} is a duplicate`,
    textField("original", "Of which report?", { max: 20, hint: "Its key, like FC-3." }),
  );
