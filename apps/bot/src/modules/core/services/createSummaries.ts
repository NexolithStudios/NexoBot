import type { DatabaseClient } from "../../../platform/database/createDatabase.ts";

const WEEK_MS = 7 * 24 * 60 * 60_000;

export type Summary = NonNullable<Awaited<ReturnType<ReturnType<typeof createSummaries>["of"]>>>;

/** Looks back at the last seven days of a project, for its team. */
export function createSummaries(client: DatabaseClient) {
  return {
    /** Projects that have a tasks channel, which is where their summary goes. */
    async places() {
      const channels = await client.orm.core.ProjectChannel.where({ purpose: "tasks" })
        .include("project")
        .all();
      return channels
        .filter(({ project }) => project.archivedAt === null)
        .map(({ projectId, channelId }) => ({ projectId, channelId }));
    },

    /** Returns nothing after a quiet week. */
    async of(projectId: string, now: Date) {
      const since = new Date(now.getTime() - WEEK_MS);
      const { Project, Task, Report, Post } = client.orm.core;
      const [project, done, fixed, received, open, published] = await Promise.all([
        Project.first({ id: projectId }),
        Task.where({ projectId, status: "done" })
          .where((task) => task.closedAt.gt(since))
          .include("assignees")
          .orderBy((task) => task.closedAt.asc())
          .all(),
        Report.where({ projectId, status: "done" })
          .where((report) => report.closedAt.gt(since))
          .aggregate((totals) => ({ count: totals.count() })),
        Report.where({ projectId })
          .where((report) => report.createdAt.gt(since))
          .aggregate((totals) => ({ count: totals.count() })),
        Task.where({ projectId })
          .where((task) => task.status.in(["todo", "doing"]))
          .aggregate((totals) => ({ count: totals.count() })),
        Post.where({ projectId })
          .where((post) => post.publishedAt.gt(since))
          .orderBy((post) => post.publishedAt.asc())
          .all(),
      ]);
      const quiet = done.length + fixed.count + received.count + published.length === 0;
      if (!project || quiet) return undefined;
      return {
        project,
        done,
        published,
        reports: { fixed: fixed.count, received: received.count },
        openTasks: open.count,
      };
    },
  };
}
