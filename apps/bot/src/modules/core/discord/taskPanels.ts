import { ButtonStyle, ContainerBuilder } from "discord.js";
import { form, peopleField, pickField, textField } from "../../../platform/discord/form.ts";
import {
  button,
  MAX_OPTIONS,
  picker,
  row,
  shorten,
  text,
} from "../../../platform/discord/panel.ts";
import { itemKey } from "../domain/itemKey.ts";
import { optionsOf, taskPriorities, taskStatuses } from "../domain/labels.ts";
import type { Milestone } from "../services/createMilestones.ts";
import type { Project } from "../services/createProjects.ts";
import { MAX_ASSIGNEES, type Task } from "../services/createTasks.ts";
import { ago, day, facts, lines, people } from "./format.ts";

const PAGE = 10;
const MAX_DETAILS = 2_500;

export const taskKey = (task: Pick<Task, "project" | "number">) =>
  itemKey(task.project, task.number);

/** Looks the same in the tasks channel and in private, and has the same buttons. */
export function taskCard(task: Task): ContainerBuilder {
  const { id, title, details, status, priority, dueOn, project } = task;
  const closed = status === "done" || status === "dropped";
  const buttons = closed
    ? [button(`task.move:${id}:todo`, "Reopen")]
    : [
        ...(status === "todo"
          ? [button(`task.take:${id}`, "I'll do it", ButtonStyle.Primary)]
          : []),
        button(`task.move:${id}:done`, "Done", ButtonStyle.Success),
        button(`task.assign:${id}`, "Assign"),
        button(`task.edit:${id}`, "Edit"),
        button(`task.move:${id}:dropped`, "Drop"),
      ];
  return new ContainerBuilder()
    .addTextDisplayComponents(
      text(
        lines(
          `### ${taskKey(task)} ${title}`,
          shorten(details, MAX_DETAILS),
          "",
          facts({
            Status: taskStatuses[status],
            Priority: taskPriorities[priority],
            Due: dueOn && day(dueOn),
          }),
          facts({
            Milestone: task.milestone?.title,
            "From report": task.report && itemKey(project, task.report.number),
            Release: task.release?.version,
          }),
          facts({ "Assigned to": people(task.assignees.map(({ userId }) => userId)) || "Nobody" }),
          `-# ${project.name}, added by <@${task.createdById}> ${ago(task.createdAt)}`,
        ),
      ),
    )
    .addActionRowComponents(row(...buttons));
}

export function taskList(
  tasks: readonly Task[],
  view: {
    readonly title: string;
    readonly page: number;
    readonly pageId: (page: number) => string;
  },
): ContainerBuilder {
  const pages = Math.max(1, Math.ceil(tasks.length / PAGE));
  const page = Math.min(Math.max(view.page, 0), pages - 1);
  const shown = tasks.slice(page * PAGE, (page + 1) * PAGE);
  const entries = shown.map((task) => {
    const notes = [
      task.priority === "normal" ? null : taskPriorities[task.priority],
      task.status === "doing" ? taskStatuses.doing : null,
      task.dueOn && `due ${day(task.dueOn)}`,
      people(task.assignees.map(({ userId }) => userId)),
    ].filter(Boolean);
    return `- **${taskKey(task)}** ${task.title}${notes.length > 0 ? ` · ${notes.join(" · ")}` : ""}`;
  });
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(
      lines(
        `## ${view.title}`,
        entries.join("\n") || "Nothing is open. Nice!",
        pages > 1 && `-# Page ${page + 1} of ${pages}`,
      ),
    ),
  );
  if (shown.length > 0) {
    const options = shown.map((task) => ({
      value: task.id,
      label: `${taskKey(task)} ${task.title}`,
    }));
    panel.addActionRowComponents(row(picker("task.open", "Open a task", options)));
  }
  if (pages > 1) {
    panel.addActionRowComponents(
      row(
        button(view.pageId(page - 1), "Previous").setDisabled(page === 0),
        button(view.pageId(page + 1), "Next").setDisabled(page === pages - 1),
      ),
    );
  }
  return panel;
}

function milestoneField(milestones: readonly Milestone[], chosen?: string | null) {
  const open = milestones.filter(({ id, closedAt }) => !closedAt || id === chosen);
  if (open.length === 0) return [];
  const options = open.slice(0, MAX_OPTIONS).map(({ id, title }) => ({ value: id, label: title }));
  return [pickField("milestone", "Milestone", options, chosen, true)];
}

export function newTaskForm(project: Project, milestones: readonly Milestone[], dueOn: string) {
  return form(
    `task.create:${project.id}:${dueOn}`,
    `New task for ${project.name}`,
    textField("title", "Title", { max: 100 }),
    textField("details", "Details", { max: MAX_DETAILS, long: true, optional: true }),
    pickField("priority", "Priority", optionsOf(taskPriorities), "normal"),
    ...milestoneField(milestones),
    peopleField("people", "Who does it", MAX_ASSIGNEES),
  );
}

export function editTaskForm(task: Task, milestones: readonly Milestone[]) {
  return form(
    `task.edit:${task.id}`,
    `Edit ${taskKey(task)}`,
    textField("title", "Title", { max: 100, value: task.title }),
    textField("details", "Details", {
      max: MAX_DETAILS,
      long: true,
      optional: true,
      value: task.details,
    }),
    pickField("priority", "Priority", optionsOf(taskPriorities), task.priority),
    ...milestoneField(milestones, task.milestoneId),
    textField("due", "Due date", {
      max: 10,
      optional: true,
      value: task.dueOn,
      hint: "Year, month and day, like 2027-01-31.",
    }),
  );
}

export function assignForm(task: Task) {
  const chosen = task.assignees.map(({ userId }) => userId);
  return form(
    `task.assign:${task.id}`,
    `Assign ${taskKey(task)}`,
    peopleField("people", "Who does it", MAX_ASSIGNEES, chosen),
  );
}

/** Opens from the menu of a message, so it still has to ask for the project. */
export function taskFromMessageForm(
  projects: readonly Project[],
  message: { readonly address: string; readonly content: string },
) {
  return form(
    `task.fromMessage:${message.address}`,
    "New task from this message",
    pickField(
      "project",
      "Project",
      projects.map(({ id, name }) => ({ value: id, label: name })),
    ),
    textField("title", "Title", { max: 100 }),
    textField("details", "Details", {
      // Leaves room for the link to the message.
      max: MAX_DETAILS - 200,
      long: true,
      optional: true,
      value: message.content,
    }),
    pickField("priority", "Priority", optionsOf(taskPriorities), "normal"),
    peopleField("people", "Who does it", MAX_ASSIGNEES),
  );
}
