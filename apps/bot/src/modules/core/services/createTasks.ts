import type { Actor } from "../../../platform/access/actor.ts";
import { Refusal } from "../../../platform/access/refusal.ts";
import type { Change } from "../../../platform/audit/createAuditLog.ts";
import type { Transaction } from "../../../platform/database/createDatabase.ts";
import { isId, optionalDay, requireText } from "../domain/input.ts";
import { itemKey, readItemKey } from "../domain/itemKey.ts";
import {
  taskPriorities,
  taskStatuses,
  type TaskPriority,
  type TaskStatus,
} from "../domain/labels.ts";
import { announceAssignment, updateCard } from "./cards.ts";
import type { Project, Projects } from "./createProjects.ts";
import type { Dependencies } from "./dependencies.ts";
import { nextNumber } from "./nextNumber.ts";

export interface TaskInput {
  readonly title: string;
  readonly details: string;
  readonly priority: TaskPriority;
  readonly milestoneId: string | null;
  readonly dueOn: string;
}

export type Tasks = ReturnType<typeof createTasks>;
export type Task = Awaited<ReturnType<Tasks["find"]>>;

type Recorder = (change: Change) => void;

/** Whether there is still something to do. */
export const isOpen = (status: TaskStatus) => status === "todo" || status === "doing";

/** As many as fit on a card and in the form that chooses them. */
export const MAX_ASSIGNEES = 5;

const URGENCY = Object.keys(taskPriorities).reverse();

export function createTasks(dependencies: Dependencies, projects: Projects) {
  const { client, queue, access, audit } = dependencies;

  /** Tasks with everything that their cards show. */
  const detailed = () =>
    client.orm.core.Task.include("project")
      .include("milestone")
      .include("assignees")
      .include("report")
      .include("release");

  async function check(tx: Transaction, project: Project, input: TaskInput) {
    const { milestoneId } = input;
    const found = milestoneId && (await tx.orm.core.Milestone.first({ id: milestoneId }));
    if (milestoneId && (!found || found.projectId !== project.id)) {
      throw new Refusal("That milestone belongs to another project.");
    }
    return {
      title: requireText("The title", input.title),
      details: input.details.trim(),
      priority: input.priority,
      dueOn: optionalDay(input.dueOn),
      milestoneId,
    };
  }

  /** Finds a task by its ID or its key, such as FC-12. Tasks are only for the team. */
  async function find(actor: Actor, reference: string) {
    const key = readItemKey(reference);
    const project = key && (await projects.find(actor, key.code));
    const task = project
      ? await detailed().where({ projectId: project.id, number: key.number }).first()
      : isId(reference)
        ? await detailed().where({ id: reference }).first()
        : null;
    if (task?.project.serverId !== actor.serverId) {
      throw new Refusal(
        "I can't find that task. Pick one from the list, or type a key like FC-12.",
      );
    }
    await access.demand(actor, "projects.view", task.projectId);
    return task;
  }

  /** Whoever a task is assigned to can always move it along. */
  async function findToMove(actor: Actor, reference: string) {
    const task = await find(actor, reference);
    if (!task.assignees.some(({ userId }) => userId === actor.userId)) {
      await access.demand(actor, "tasks.manage", task.projectId);
    }
    return task;
  }

  async function findToEdit(actor: Actor, reference: string) {
    const task = await find(actor, reference);
    await access.demand(actor, "tasks.manage", task.projectId);
    return task;
  }

  const refresh = (tx: Transaction, id: string) =>
    queue.enqueue(tx, updateCard, { kind: "task", id });

  /** Adds a task inside a change that is already running, such as accepting a report. */
  async function add(
    tx: Transaction,
    record: Recorder,
    actor: Actor,
    project: Project,
    input: TaskInput,
    {
      assigneeIds = [],
      reportId = null,
    }: { assigneeIds?: string[]; reportId?: string | null } = {},
  ) {
    const values = await check(tx, project, input);
    const number = await nextNumber(tx, project.id);
    const task = await tx.orm.core.Task.create({
      ...values,
      number,
      reportId,
      projectId: project.id,
      createdById: actor.userId,
    });
    await tx.orm.core.TaskAssignee.createAll(
      assigneeIds.map((userId) => ({ taskId: task.id, userId })),
    );
    const key = itemKey(project, number);
    const summary = `added the task ${key}: ${values.title}`;
    record({ action: "task.create", summary, before: null, after: values.title, quiet: true });
    await refresh(tx, task.id);
    await tell(tx, actor, task.id, assigneeIds);
    return { ...task, key };
  }

  /** Nobody needs a ping about what they just did themselves. */
  async function tell(tx: Transaction, actor: Actor, taskId: string, userIds: string[]) {
    const others = userIds.filter((userId) => userId !== actor.userId);
    if (others.length === 0) return;
    // A moment later, so that the card is there first.
    const runAt = new Date(Date.now() + 2_000);
    await queue.enqueue(tx, announceAssignment, { taskId, userIds: others }, { runAt });
  }

  async function setAssignees(actor: Actor, task: Task, userIds: string[]): Promise<void> {
    if (userIds.length > MAX_ASSIGNEES) {
      throw new Refusal(`A task can have up to ${MAX_ASSIGNEES} people.`);
    }
    const before = task.assignees.map(({ userId }) => userId);
    await audit.change(actor, async (tx, record) => {
      await tx.orm.core.TaskAssignee.where({ taskId: task.id }).deleteAll();
      await tx.orm.core.TaskAssignee.createAll(
        userIds.map((userId) => ({ taskId: task.id, userId })),
      );
      const names = userIds.map((userId) => `<@${userId}>`).join(", ") || "nobody";
      const summary = `assigned ${itemKey(task.project, task.number)} to ${names}`;
      record({ action: "task.assign", summary, before, after: userIds, quiet: true });
      await refresh(tx, task.id);
      await tell(
        tx,
        actor,
        task.id,
        userIds.filter((userId) => !before.includes(userId)),
      );
    });
  }

  /** Moves a task inside a change that is already running, such as closing its report. */
  async function move(
    tx: Transaction,
    record: Recorder,
    task: { readonly id: string; readonly key: string; readonly status: TaskStatus },
    status: TaskStatus,
  ): Promise<void> {
    await tx.orm.core.Task.where({ id: task.id }).updateFirst({
      status,
      closedAt: isOpen(status) ? null : new Date(),
      // Work that has to be done again belongs in a later release.
      ...(status === "done" ? {} : { releaseId: null }),
    });
    record({
      action: "task.status",
      summary: `moved ${task.key} to ${taskStatuses[status]}`,
      before: task.status,
      after: status,
      quiet: true,
    });
    await refresh(tx, task.id);
  }

  async function setStatus(actor: Actor, reference: string, status: TaskStatus): Promise<void> {
    const task = await findToMove(actor, reference);
    if (task.status === status) return;
    await audit.change(actor, async (tx, record) => {
      const { id, project, number, report } = task;
      await move(tx, record, { id, key: itemKey(project, number), status: task.status }, status);

      // The report that led to this task moves along with it. Why a report is declined is for
      // people to say, so dropping the task leaves it open.
      if (!report) return;
      const values =
        status === "done" && report.status === "accepted"
          ? ({ status: "done", closedAt: new Date() } as const)
          : isOpen(status) && report.status === "done"
            ? ({ status: "accepted", closedAt: null, releaseId: null } as const)
            : undefined;
      if (!values) return;
      await tx.orm.core.Report.where({ id: report.id }).updateFirst(values);
      await queue.enqueue(tx, updateCard, { kind: "report", id: report.id });
    });
  }

  return {
    find,
    add,
    move,
    setStatus,

    /** Without a permission check, for the job that keeps its message up to date. */
    load: (id: string) => detailed().first({ id }),

    async create(
      actor: Actor,
      projectId: string,
      input: TaskInput,
      assigneeIds: string[],
    ): Promise<string> {
      const project = await projects.findOpen(actor, projectId);
      await access.demand(actor, "tasks.manage", project.id);
      const task = await audit.change(actor, (tx, record) =>
        add(tx, record, actor, project, input, { assigneeIds }),
      );
      return task.id;
    },

    async edit(actor: Actor, id: string, input: TaskInput): Promise<void> {
      const task = await findToEdit(actor, id);
      await audit.change(actor, async (tx, record) => {
        const values = await check(tx, task.project, input);
        await tx.orm.core.Task.where({ id: task.id }).updateFirst(values);
        const { title, details, priority, dueOn, milestoneId } = task;
        record({
          action: "task.edit",
          summary: `edited ${itemKey(task.project, task.number)}: ${values.title}`,
          before: { title, details, priority, dueOn, milestoneId },
          after: values,
          quiet: true,
        });
        await refresh(tx, task.id);
      });
    },

    /** Replaces everyone a task is assigned to. */
    async assignTo(actor: Actor, id: string, userIds: string[]): Promise<void> {
      await setAssignees(actor, await findToEdit(actor, id), userIds);
    },

    /** Adds one person to those a task is assigned to. */
    async assign(actor: Actor, reference: string, userId: string): Promise<string> {
      const task = await findToEdit(actor, reference);
      const current = task.assignees.map((assignee) => assignee.userId);
      if (!current.includes(userId)) await setAssignees(actor, task, [...current, userId]);
      return task.id;
    },

    async take(actor: Actor, id: string): Promise<void> {
      const task = await findToEdit(actor, id);
      const current = task.assignees.map(({ userId }) => userId);
      if (!current.includes(actor.userId)) {
        await setAssignees(actor, task, [...current, actor.userId]);
      }
      if (task.status === "todo") await setStatus(actor, id, "doing");
    },

    /** Open tasks, the most urgent first. Without a project, from every project the actor sees. */
    async open(actor: Actor, filter: { projectId?: string | undefined; userId?: string }) {
      const { projectId, userId } = filter;
      const chosen = projectId
        ? [await projects.find(actor, projectId)]
        : await projects.mine(actor);
      const ids = chosen.map(({ id }) => id);
      if (ids.length === 0) return [];
      if (projectId) await access.demand(actor, "projects.view", ids[0]);
      const tasks = await detailed()
        .where((task) => task.projectId.in(ids))
        .where((task) => task.status.in(["todo", "doing"]))
        .all();
      return tasks
        .filter((task) => !userId || task.assignees.some((person) => person.userId === userId))
        .sort(
          (a, b) =>
            URGENCY.indexOf(a.priority) - URGENCY.indexOf(b.priority) ||
            (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") ||
            a.createdAt.getTime() - b.createdAt.getTime(),
        );
    },
  };
}
