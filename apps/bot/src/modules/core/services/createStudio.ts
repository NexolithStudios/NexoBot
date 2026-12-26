import type { Actor } from "../../../platform/access/actor.ts";
import { requireText } from "../domain/input.ts";
import { requireLinks } from "../domain/links.ts";
import type { Milestones } from "./createMilestones.ts";
import type { Posts } from "./createPosts.ts";
import type { Projects } from "./createProjects.ts";
import type { Reports } from "./createReports.ts";
import type { Tasks } from "./createTasks.ts";
import type { Dependencies } from "./dependencies.ts";

export interface StudioInput {
  readonly name: string;
  readonly about: string;
  readonly links: string;
}

interface Services {
  readonly projects: Projects;
  readonly milestones: Milestones;
  readonly tasks: Tasks;
  readonly reports: Reports;
  readonly posts: Posts;
}

export type Studio = ReturnType<typeof createStudio>;
export type StudioView = Awaited<ReturnType<Studio["view"]>>;

export function createStudio({ client, access, audit }: Dependencies, services: Services) {
  const { projects, milestones, tasks, reports, posts } = services;

  const info = (serverId: string) => client.orm.core.Studio.first({ serverId });

  return {
    info,

    /** Everything the team wants to see at a glance, about the projects that the actor works on. */
    async view(actor: Actor) {
      const mine = await projects.mine(actor);
      const [studio, open, waiting, written, canEdit] = await Promise.all([
        info(actor.serverId),
        tasks.open(actor, {}),
        reports.waiting(actor),
        posts.search(actor, ""),
        access.can(actor, "settings.manage"),
      ]);
      const overview = await Promise.all(
        mine.map(async (project) => ({
          project,
          openTasks: open.filter(({ projectId }) => projectId === project.id).length,
          waiting: waiting.filter(({ projectId }) => projectId === project.id).length,
          milestone: (await milestones.list(project.id)).find(({ closedAt }) => !closedAt),
        })),
      );
      const drafts = written.filter(({ publishedAt }) => !publishedAt);
      return { studio, overview, waiting, drafts, canEdit };
    },

    async edit(actor: Actor, input: StudioInput): Promise<void> {
      await access.demand(actor, "settings.manage");
      const { serverId } = actor;
      const values = {
        name: requireText("The name", input.name),
        about: input.about.trim(),
        links: requireLinks(input.links),
      };
      await audit.change(actor, async (tx, record) => {
        const known = await tx.orm.core.Studio.first({ serverId });
        const before = known && { name: known.name, about: known.about, links: known.links };
        await tx.orm.core.Studio.upsert({ create: { serverId, ...values }, update: values });
        record({
          action: "studio.edit",
          summary: "changed what the studio panel says",
          before,
          after: values,
        });
      });
    },
  };
}
