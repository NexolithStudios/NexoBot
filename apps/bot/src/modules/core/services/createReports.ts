import { and } from "@prisma/orm-postgres/orm-client";
import type { Actor } from "../../../platform/access/actor.ts";
import { Refusal } from "../../../platform/access/refusal.ts";
import type { Transaction } from "../../../platform/database/createDatabase.ts";
import { isId, optionalText, requireText } from "../domain/input.ts";
import { itemKey, readItemKey } from "../domain/itemKey.ts";
import type {
  ReportKind,
  ReportStatus,
  Severity,
  TaskPriority,
  TaskStatus,
} from "../domain/labels.ts";
import { updateCard } from "./cards.ts";
import type { Projects } from "./createProjects.ts";
import { isOpen, type Tasks } from "./createTasks.ts";
import type { Dependencies } from "./dependencies.ts";
import { nextNumber } from "./nextNumber.ts";

export interface ReportInput {
  readonly kind: ReportKind;
  readonly title: string;
  readonly details: string;
  readonly severity: Severity | null;
  readonly version: string;
  readonly evidence: string;
}

export type Reports = ReturnType<typeof createReports>;
export type Report = Awaited<ReturnType<Reports["find"]>>;

interface Answer {
  readonly status: ReportStatus;
  /** Completes a sentence that starts with a name: "Ada ... FC-12". */
  readonly words: string;
  readonly answer?: string | null;
}

const HOUR_MS = 60 * 60_000;
const REPORTS_PER_HOUR = 5;

/** Where the task of a report goes when the report gets an answer, so the two never disagree. */
const TASK_AFTER: Readonly<Record<ReportStatus, TaskStatus>> = {
  new: "todo",
  accepted: "todo",
  done: "done",
  declined: "dropped",
  duplicate: "dropped",
};

/** Saves nothing when the same person already voted. */
const ONCE_PER_PERSON = { onConflict: "skip", conflictOn: ["reportId", "userId"] } as const;

const PRIORITIES: Readonly<Record<Severity, TaskPriority>> = {
  crash: "urgent",
  major: "high",
  minor: "normal",
  cosmetic: "low",
};

export function createReports(dependencies: Dependencies, projects: Projects, tasks: Tasks) {
  const { client, queue, access, audit } = dependencies;

  /** Reports with everything that their cards show. */
  const detailed = () =>
    client.orm.core.Report.include("project")
      .include("votes", (votes) => votes.select("userId"))
      .include("tasks", (linked) => linked.select("id", "number", "status"))
      .include("release");

  /** Finds a report by its ID or its key, such as FC-12. */
  async function find(actor: Actor, reference: string) {
    const key = readItemKey(reference);
    const project = key && (await projects.find(actor, key.code));
    const report = project
      ? await detailed().where({ projectId: project.id, number: key.number }).first()
      : isId(reference)
        ? await detailed().where({ id: reference }).first()
        : null;
    // Going through the project also hides reports of unannounced ones.
    if (report) await projects.find(actor, report.projectId);
    if (report?.project.serverId === actor.serverId) return report;
    throw new Refusal("I can't find that report. Its key looks like FC-12.");
  }

  const refresh = (tx: Transaction, id: string) =>
    queue.enqueue(tx, updateCard, { kind: "report", id });

  async function answer(
    actor: Actor,
    id: string,
    { status, words, answer: text = null }: Answer,
    alongside?: (tx: Transaction, report: Report) => Promise<void>,
  ): Promise<void> {
    const report = await find(actor, id);
    await access.demand(actor, "reports.answer", report.projectId);
    if (report.status === status) return;
    await audit.change(actor, async (tx, record) => {
      await tx.orm.core.Report.where({ id: report.id }).updateFirst({
        status,
        closedAt: status === "new" || status === "accepted" ? null : new Date(),
        answer: text,
        ...(status === "done" ? {} : { releaseId: null }),
      });
      for (const { id: taskId, number, status: before } of report.tasks) {
        const after = TASK_AFTER[status];
        if (isOpen(before) === isOpen(after)) continue;
        const task = { id: taskId, key: itemKey(report.project, number), status: before };
        await tasks.move(tx, record, task, after);
      }
      await alongside?.(tx, report);
      const key = itemKey(report.project, report.number);
      record({
        action: "report.answer",
        summary: `${words} ${key}: ${report.title}`,
        before: report.status,
        after: status,
      });
      await refresh(tx, report.id);
    });
  }

  async function demandPatience(actor: Actor, projectId: string): Promise<void> {
    if (await access.can(actor, "reports.answer", projectId)) return;
    const since = new Date(Date.now() - HOUR_MS);
    const { sent } = await client.orm.core.Report.where((report) =>
      and(report.reporterId.eq(actor.userId), report.createdAt.gt(since)),
    ).aggregate((totals) => ({ sent: totals.count() }));
    if (sent >= REPORTS_PER_HOUR) {
      throw new Refusal(`You sent ${sent} reports in the last hour. Please wait a little.`);
    }
  }

  return {
    find,

    /** Without a permission check, for the job that keeps its message up to date. */
    load: (id: string) => detailed().first({ id }),

    async send(actor: Actor, projectId: string, input: ReportInput): Promise<string> {
      const project = await projects.findOpen(actor, projectId);
      await access.demand(actor, "reports.send", project.id);
      await demandPatience(actor, project.id);
      const values = {
        kind: input.kind,
        severity: input.severity,
        title: requireText("The title", input.title),
        details: requireText("The description", input.details),
        version: optionalText(input.version),
        evidence: optionalText(input.evidence),
      };
      return client.transaction(async (tx) => {
        const number = await nextNumber(tx, project.id);
        const reporterId = actor.userId;
        const key = { projectId: project.id, number, reporterId };
        const report = await tx.orm.core.Report.create({ ...key, ...values });
        await refresh(tx, report.id);
        return report.id;
      });
    },

    /** Adds the actor's vote, or takes it back. */
    async vote(actor: Actor, id: string): Promise<void> {
      const report = await find(actor, id);
      await access.demand(actor, "reports.send", report.projectId);
      if (report.closedAt) throw new Refusal("This one is already closed.");
      const vote = { reportId: report.id, userId: actor.userId };
      await client.transaction(async (tx) => {
        const added = await tx.orm.core.ReportVote.createAndCount([vote], ONCE_PER_PERSON);
        if (added === 0) await tx.orm.core.ReportVote.where(vote).deleteAll();
        await refresh(tx, report.id);
      });
    },

    accept: (actor: Actor, id: string) =>
      answer(actor, id, { status: "accepted", words: "accepted" }),

    finish: (actor: Actor, id: string) =>
      answer(actor, id, { status: "done", words: "marked as done" }),

    async reopen(actor: Actor, id: string): Promise<void> {
      // With a task, someone already decided that this is worth doing.
      const { tasks: linked } = await find(actor, id);
      const status = linked.length > 0 ? "accepted" : "new";
      await answer(actor, id, { status, words: "reopened" });
    },

    async decline(actor: Actor, id: string, reason: string): Promise<void> {
      const text = requireText("The reason", reason);
      await answer(actor, id, { status: "declined", words: "declined", answer: text });
    },

    /** Closes a report in favour of an earlier one, which gets its reporter's vote. */
    async markDuplicate(actor: Actor, id: string, reference: string): Promise<void> {
      const original = await find(actor, reference);
      const text = `Already reported as ${itemKey(original.project, original.number)}.`;
      const given = { status: "duplicate", words: "closed as a duplicate", answer: text } as const;
      if (original.id === id) throw new Refusal("A report can't be a duplicate of itself.");
      await answer(actor, id, given, async (tx, report) => {
        const vote = { reportId: original.id, userId: report.reporterId };
        if (report.reporterId === original.reporterId) return;
        await tx.orm.core.ReportVote.createAndCount([vote], ONCE_PER_PERSON);
        await refresh(tx, original.id);
      });
    },

    /** Accepts a report and opens a task for it. Finishing the task finishes the report. */
    async makeTask(actor: Actor, id: string): Promise<string> {
      const report = await find(actor, id);
      await access.demand(actor, "reports.answer", report.projectId);
      await access.demand(actor, "tasks.manage", report.projectId);
      return audit.change(actor, async (tx, record) => {
        // When two people press the button at the same time, the second one gets the same task.
        const existing = await tx.orm.core.Task.first({ reportId: report.id });
        if (existing) return itemKey(report.project, existing.number);

        const values = { status: "accepted", closedAt: null } as const;
        await tx.orm.core.Report.where({ id: report.id }).updateFirst(values);
        const { title, details, severity } = report;
        const priority = severity ? PRIORITIES[severity] : "normal";
        const input = { title, details, priority, milestoneId: null, dueOn: "" };
        const options = { reportId: report.id };
        const task = await tasks.add(tx, record, actor, report.project, input, options);
        const key = itemKey(report.project, report.number);
        record({
          action: "report.task",
          summary: `accepted ${key} and opened ${task.key} for it`,
          before: report.status,
          after: "accepted",
        });
        await refresh(tx, report.id);
        return task.key;
      });
    },

    /** Reports that nobody has answered yet, oldest first, where the actor may answer them. */
    async waiting(actor: Actor) {
      const ids = (await projects.list(actor, "reports.answer")).map(({ id }) => id);
      if (ids.length === 0) return [];
      return detailed()
        .where({ status: "new" })
        .where((report) => report.projectId.in(ids))
        .orderBy((report) => report.createdAt.asc())
        .all();
    },
  };
}
