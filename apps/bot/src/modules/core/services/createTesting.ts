import type { Actor } from "../../../platform/access/actor.ts";
import { Refusal } from "../../../platform/access/refusal.ts";
import { isId, requireText } from "../domain/input.ts";
import { updateCard } from "./cards.ts";
import type { Projects } from "./createProjects.ts";
import type { Dependencies } from "./dependencies.ts";

export type Testing = ReturnType<typeof createTesting>;
export type TestSession = Awaited<ReturnType<Testing["find"]>>;

export function createTesting(dependencies: Dependencies, projects: Projects) {
  const { client, queue, access, audit } = dependencies;

  /** Without a permission check, for the job that keeps its message up to date. */
  const load = (id: string) =>
    client.orm.core.TestSession.include("project")
      .include("feedback", (feedback) => feedback.orderBy((answer) => answer.createdAt.asc()))
      .first({ id });

  async function find(actor: Actor, id: string) {
    const session = isId(id) ? await load(id) : null;
    if (session?.project.serverId === actor.serverId) return session;
    throw new Refusal("I can't find that test. Pick one from the list while you type.");
  }

  async function findToManage(actor: Actor, id: string) {
    const session = await find(actor, id);
    await access.demand(actor, "posts.publish", session.projectId);
    return session;
  }

  return {
    find,
    findToManage,
    load,

    async start(
      actor: Actor,
      projectId: string,
      input: { version: string; goals: string },
    ): Promise<string> {
      const project = await projects.findOpen(actor, projectId);
      await access.demand(actor, "posts.publish", project.id);
      await projects.requireChannel(project, "testing");
      const version = requireText("The version", input.version);
      const goals = requireText("What to test", input.goals);
      return audit.change(actor, async (tx, record) => {
        const session = await tx.orm.core.TestSession.create({
          projectId: project.id,
          authorId: actor.userId,
          version,
          goals,
        });
        record({
          action: "testing.start",
          summary: `started a test of ${project.name} ${version}`,
          before: null,
          after: version,
        });
        await queue.enqueue(tx, updateCard, { kind: "session", id: session.id });
        return session.id;
      });
    },

    async close(actor: Actor, id: string): Promise<void> {
      const session = await findToManage(actor, id);
      if (session.closedAt) return;
      await audit.change(actor, async (tx, record) => {
        await tx.orm.core.TestSession.where({ id }).updateFirst({ closedAt: new Date() });
        record({
          action: "testing.close",
          summary: `closed the test of ${session.project.name} ${session.version}`,
          before: null,
          after: session.feedback.length,
        });
        await queue.enqueue(tx, updateCard, { kind: "session", id });
      });
    },

    /** Saves what a tester thinks. Sending it again replaces the earlier answer. */
    async respond(
      actor: Actor,
      id: string,
      { rating, notes }: { rating: number; notes: string },
    ): Promise<void> {
      const session = await find(actor, id);
      await access.demand(actor, "testing.join", session.projectId);
      if (session.closedAt) throw new Refusal("This test is closed. Thank you for looking at it!");
      const key = { sessionId: session.id, userId: actor.userId };
      const values = { rating, notes: requireText("The feedback", notes) };
      await client.transaction(async (tx) => {
        await tx.orm.core.TestFeedback.upsert({
          create: { ...key, ...values },
          update: values,
          conflictOn: ["sessionId", "userId"],
        });
        await queue.enqueue(tx, updateCard, { kind: "session", id: session.id });
      });
    },

    /** Open tests first, then the newest, where the actor may manage them. */
    async search(actor: Actor, typed: string) {
      const ids = (await projects.list(actor, "posts.publish")).map(({ id }) => id);
      if (ids.length === 0) return [];
      const sessions = await client.orm.core.TestSession.include("project")
        .where((session) => session.projectId.in(ids))
        .orderBy((session) => session.createdAt.desc())
        .limit(100)
        .all();
      const wanted = typed.trim().toLowerCase();
      return sessions
        .filter(({ project, version }) =>
          `${project.name} ${version}`.toLowerCase().includes(wanted),
        )
        .sort((a, b) => Number(a.closedAt !== null) - Number(b.closedAt !== null));
    },
  };
}
