import type { Actor } from "../../../platform/access/actor.ts";
import { Refusal } from "../../../platform/access/refusal.ts";
import type { Change } from "../../../platform/audit/createAuditLog.ts";
import type { Transaction } from "../../../platform/database/createDatabase.ts";
import { isId, optionalAddress, requireText } from "../domain/input.ts";
import { postKinds, type ChannelPurpose, type PostKind } from "../domain/labels.ts";
import { writeChangelog, type FinishedWork } from "../domain/writeChangelog.ts";
import { cardKey, removeCard, updateCard } from "./cards.ts";
import type { Projects } from "./createProjects.ts";
import type { Dependencies } from "./dependencies.ts";

export interface PostInput {
  readonly title: string;
  readonly body: string;
  readonly image: string;
}

export type Posts = ReturnType<typeof createPosts>;
export type Post = Awaited<ReturnType<Posts["find"]>>;

/** Where each kind of post goes. */
export const postChannels: Readonly<Record<PostKind, ChannelPurpose>> = {
  devlog: "devlogs",
  announcement: "announcements",
  release: "releases",
};

/** Long enough for a real devlog, short enough for one Discord message. */
export const MAX_BODY = 3_500;

function check(input: PostInput) {
  return {
    title: requireText("The title", input.title),
    body: requireText("The text", input.body),
    image: optionalAddress("The image", input.image),
  };
}

export function createPosts(dependencies: Dependencies, projects: Projects) {
  const { client, queue, access, audit } = dependencies;

  /** Without a permission check, for the job that keeps its message up to date. */
  const load = (id: string) => client.orm.core.Post.include("project").first({ id });

  /** Everything here is for people who may publish. Others read the posts in their channels. */
  async function find(actor: Actor, id: string) {
    const post = isId(id) ? await load(id) : null;
    if (post?.project.serverId !== actor.serverId) {
      throw new Refusal("I can't find that. Pick one from the list while you type.");
    }
    await access.demand(actor, "posts.publish", post.projectId);
    return post;
  }

  const describe = (kind: PostKind, title: string) =>
    `the ${postKinds[kind].toLowerCase()} ${title}`;

  async function start(
    tx: Transaction,
    record: (change: Change) => void,
    { userId: authorId }: Actor,
    values: { projectId: string; kind: PostKind; title: string; body: string; version?: string },
  ) {
    const post = await tx.orm.core.Post.create({ authorId, ...values });
    record({
      action: "post.draft",
      summary: `started ${describe(post.kind, post.title)}`,
      before: null,
      after: post.title,
      quiet: true,
    });
    return post;
  }

  /** Puts finished work that isn't in any release yet into this one. Returns what it added. */
  async function collect(
    tx: Transaction,
    { id: releaseId, projectId }: { id: string; projectId: string },
  ): Promise<FinishedWork[]> {
    const { Task, Report } = tx.orm.core;
    const finished = { projectId, status: "done", releaseId: null } as const;
    const tasks = await Task.where(finished)
      .orderBy((task) => task.number.asc())
      .all();
    const reports = await Report.where(finished)
      .orderBy((report) => report.number.asc())
      .all();
    if (tasks.length > 0) await Task.where(finished).updateAll({ releaseId });
    if (reports.length > 0) await Report.where(finished).updateAll({ releaseId });
    return [
      // A task that came from a report is told as that report, in the reporter's words.
      ...tasks
        .filter(({ reportId }) => !reportId)
        .map(({ title }) => ({ title, kind: "task" as const })),
      ...reports.map(({ title, kind }) => ({ title, kind })),
    ];
  }

  /** The cards of tasks and reports say which version they came out with. */
  async function refreshWork(tx: Transaction, releaseId: string): Promise<void> {
    const tasks = await tx.orm.core.Task.where({ releaseId }).select("id").all();
    const reports = await tx.orm.core.Report.where({ releaseId }).select("id").all();
    for (const { id } of tasks) await queue.enqueue(tx, updateCard, { kind: "task", id });
    for (const { id } of reports) await queue.enqueue(tx, updateCard, { kind: "report", id });
  }

  return {
    find,
    load,

    async write(
      actor: Actor,
      projectId: string,
      kind: Exclude<PostKind, "release">,
      input: PostInput,
    ): Promise<string> {
      const project = await projects.findOpen(actor, projectId);
      await access.demand(actor, "posts.publish", project.id);
      const values = { projectId: project.id, kind, ...check(input) };
      const post = await audit.change(actor, (tx, record) => start(tx, record, actor, values));
      return post.id;
    },

    /** Starts a release with notes made from finished tasks and reports. */
    async draftRelease(actor: Actor, projectId: string, typedVersion: string): Promise<string> {
      const project = await projects.findOpen(actor, projectId);
      await access.demand(actor, "posts.publish", project.id);
      const version = requireText("The version", typedVersion);
      return audit.change(actor, async (tx, record) => {
        const key = { projectId: project.id, kind: "release", version } as const;
        const title = `${project.name} ${version}`;
        if (await tx.orm.core.Post.first(key)) {
          throw new Refusal(`${title} already exists. Open it with \`/release open\`.`);
        }
        const post = await start(tx, record, actor, { ...key, title, body: "" });
        const notes = writeChangelog(await collect(tx, post), MAX_BODY);
        await tx.orm.core.Post.where({ id: post.id }).updateFirst({
          body: notes || "Nothing is written yet.",
        });
        return post.id;
      });
    },

    /** Adds work that was finished after the release was drafted to the end of its notes. */
    async addFinishedWork(actor: Actor, id: string): Promise<void> {
      const post = await find(actor, id);
      if (post.kind !== "release" || post.publishedAt) {
        throw new Refusal("Only a release that isn't out yet can take in more work.");
      }
      await audit.change(actor, async (tx, record) => {
        const work = await collect(tx, post);
        if (work.length === 0) throw new Refusal("Nothing new was finished since the last time.");
        const notes = writeChangelog(work, MAX_BODY - post.body.length - 2);
        if (!notes) throw new Refusal("The notes are full. Shorten them first, then try again.");
        const body = `${post.body}\n\n${notes}`;
        await tx.orm.core.Post.where({ id: post.id }).updateFirst({ body });
        record({
          action: "post.edit",
          summary: `added newly finished work to ${describe(post.kind, post.title)}`,
          before: post.body,
          after: body,
          quiet: true,
        });
      });
    },

    /** Changes a post. If it is already out, the message in Discord changes with it. */
    async edit(actor: Actor, id: string, input: PostInput): Promise<void> {
      const post = await find(actor, id);
      const values = check(input);
      await audit.change(actor, async (tx, record) => {
        await tx.orm.core.Post.where({ id: post.id }).updateFirst(values);
        const { title, body, image } = post;
        record({
          action: "post.edit",
          summary: `edited ${describe(post.kind, values.title)}`,
          before: { title, body, image },
          after: values,
          quiet: post.publishedAt === null,
        });
        if (post.publishedAt) await queue.enqueue(tx, updateCard, { kind: "post", id: post.id });
      });
    },

    async publish(actor: Actor, id: string): Promise<void> {
      const post = await find(actor, id);
      if (post.publishedAt) throw new Refusal("This is already published.");
      await projects.requireChannel(post.project, postChannels[post.kind]);
      await audit.change(actor, async (tx, record) => {
        const publishedAt = new Date();
        // Two people may press Publish at the same time. Only the first one gets through.
        const published = await tx.orm.core.Post.where({
          id: post.id,
          publishedAt: null,
        }).updateAndCount({ publishedAt });
        if (published === 0) return;
        record({
          action: "post.publish",
          summary: `published ${describe(post.kind, post.title)}`,
          before: null,
          after: post.title,
        });
        await queue.enqueue(tx, updateCard, { kind: "post", id: post.id });
        if (post.kind !== "release") return;

        const { version } = post;
        await tx.orm.core.Project.where({ id: post.projectId }).updateFirst({ version });
        await refreshWork(tx, post.id);
      });
    },

    /** Deletes a post, and its message if it was out. Work in a release can go in another one. */
    async remove(actor: Actor, id: string): Promise<void> {
      const post = await find(actor, id);
      await audit.change(actor, async (tx, record) => {
        await refreshWork(tx, post.id);
        await tx.orm.core.Post.where({ id: post.id }).deleteFirst();
        const { title, body } = post;
        record({
          action: "post.delete",
          summary: `deleted ${describe(post.kind, title)}`,
          before: { title, body },
          after: null,
          quiet: post.publishedAt === null,
        });
        if (post.publishedAt) {
          await queue.enqueue(tx, removeCard, { key: cardKey("post", post.id) });
        }
      });
    },

    /** Drafts first, then the newest, where the actor may publish. */
    async search(actor: Actor, typed: string, kind?: PostKind) {
      const ids = (await projects.list(actor, "posts.publish")).map(({ id }) => id);
      if (ids.length === 0) return [];
      const posts = await client.orm.core.Post.include("project")
        .where((post) => post.projectId.in(ids))
        .orderBy((post) => post.createdAt.desc())
        .limit(200)
        .all();
      const wanted = typed.trim().toLowerCase();
      return posts
        .filter((post) => !kind || post.kind === kind)
        .filter((post) => `${post.project.name} ${post.title}`.toLowerCase().includes(wanted))
        .sort((a, b) => Number(a.publishedAt !== null) - Number(b.publishedAt !== null));
    },

    /** What a project has published, newest first. Everyone who sees the project may see this. */
    async published(projectId: string, limit: number) {
      return client.orm.core.Post.where({ projectId })
        .where((post) => post.publishedAt.isNotNull())
        .orderBy((post) => post.publishedAt.desc())
        .limit(limit)
        .all();
    },
  };
}
