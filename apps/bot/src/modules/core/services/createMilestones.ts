import type { Actor } from "../../../platform/access/actor.ts";
import { Refusal } from "../../../platform/access/refusal.ts";
import { optionalDay, requireText } from "../domain/input.ts";
import type { Projects } from "./createProjects.ts";
import type { Dependencies } from "./dependencies.ts";

export interface MilestoneInput {
  readonly title: string;
  readonly dueOn: string;
  readonly closed: boolean;
}

export type Milestones = ReturnType<typeof createMilestones>;
export type Milestone = Awaited<ReturnType<Milestones["list"]>>[number];

export function createMilestones({ client, access, audit }: Dependencies, projects: Projects) {
  /** Open ones first, by date, each with how many of its tasks are done. */
  async function list(projectId: string) {
    const milestones = await client.orm.core.Milestone.where({ projectId })
      .include("tasks", (tasks) => tasks.select("status"))
      .orderBy((milestone) => milestone.createdAt.asc())
      .all();
    return milestones
      .map(({ tasks, ...milestone }) => ({
        ...milestone,
        done: tasks.filter(({ status }) => status === "done").length,
        total: tasks.filter(({ status }) => status !== "dropped").length,
      }))
      .sort(
        (a, b) =>
          Number(a.closedAt !== null) - Number(b.closedAt !== null) ||
          (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"),
      );
  }

  return {
    list,

    /** Changes the milestone with `id`, or adds a new one without it. */
    async save(actor: Actor, projectId: string, input: MilestoneInput, id?: string): Promise<void> {
      const project = await projects.find(actor, projectId);
      await access.demand(actor, "projects.manage", project.id);
      const title = requireText("The title", input.title);
      const dueOn = optionalDay(input.dueOn);

      await audit.change(actor, async (tx, record) => {
        const known = await tx.orm.core.Milestone.where({ projectId: project.id }).all();
        const before = known.find((milestone) => milestone.id === id);
        if (id && !before) throw new Refusal("That milestone doesn't exist anymore.");
        const twin = known.find((other) => other.title.toLowerCase() === title.toLowerCase());
        if (twin && twin.id !== id) throw new Refusal(`There already is a milestone ${title}.`);

        const closedAt = input.closed ? (before?.closedAt ?? new Date()) : null;
        const values = { title, dueOn, closedAt };
        if (before) await tx.orm.core.Milestone.where({ id: before.id }).updateFirst(values);
        else await tx.orm.core.Milestone.create({ projectId: project.id, ...values });

        const verb = !before
          ? "added"
          : input.closed && !before.closedAt
            ? "reached"
            : !input.closed && before.closedAt
              ? "reopened"
              : "changed";
        record({
          action: "milestone.save",
          summary: `${verb} the milestone ${title} in ${project.name}`,
          before: before
            ? { title: before.title, dueOn: before.dueOn, closed: before.closedAt !== null }
            : null,
          after: { title, dueOn, closed: input.closed },
        });
      });
    },

    /** Its tasks stay, without a milestone. */
    async remove(actor: Actor, projectId: string, id: string): Promise<void> {
      const project = await projects.find(actor, projectId);
      await access.demand(actor, "projects.manage", project.id);
      await audit.change(actor, async (tx, record) => {
        const milestone = tx.orm.core.Milestone.where({ id, projectId: project.id });
        const before = await milestone.first();
        if (!before) return;
        await milestone.deleteAll();
        record({
          action: "milestone.delete",
          summary: `deleted the milestone ${before.title} from ${project.name}`,
          before: { title: before.title, dueOn: before.dueOn },
          after: null,
        });
      });
    },
  };
}
