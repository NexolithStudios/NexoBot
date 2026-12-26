import { z } from "zod";
import type { DatabaseClient } from "../../../platform/database/createDatabase.ts";
import type { Announcement, Publisher } from "../../../platform/discord/createPublisher.ts";
import { asMessage } from "../../../platform/discord/panel.ts";
import type { JobQueue } from "../../../platform/jobs/createJobQueue.ts";
import type { JobWorker } from "../../../platform/jobs/createJobWorker.ts";
import { defineJob } from "../../../platform/jobs/defineJob.ts";
import { itemKey } from "../domain/itemKey.ts";
import type { ChannelPurpose } from "../domain/labels.ts";
import {
  announceAssignment,
  cardKey,
  removeCard,
  updateCard,
  type CardKind,
} from "../services/cards.ts";
import { postChannels, type Posts } from "../services/createPosts.ts";
import type { Projects } from "../services/createProjects.ts";
import type { Reports } from "../services/createReports.ts";
import { createSummaries } from "../services/createSummaries.ts";
import type { Tasks } from "../services/createTasks.ts";
import type { Testing } from "../services/createTesting.ts";
import { people } from "./format.ts";
import { publicPost } from "./postPanels.ts";
import { reportCard } from "./reportPanels.ts";
import { summaryPanel } from "./summaryPanel.ts";
import { taskCard } from "./taskPanels.ts";
import { sessionCard } from "./testingPanels.ts";

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;
/** 1 January 1970 was a Thursday, so this is Monday at 14:00 UTC: morning in New York. */
const MONDAY_MS = 4 * DAY_MS + 14 * HOUR_MS;

const weekly = defineJob("core.weekly", z.object({}));
const postSummary = defineJob(
  "core.postSummary",
  z.object({ projectId: z.string(), channelId: z.string() }),
);

interface CoreJobs {
  readonly client: DatabaseClient;
  readonly queue: JobQueue;
  readonly worker: JobWorker;
  readonly publisher: Publisher;
  readonly projects: Projects;
  readonly tasks: Tasks;
  readonly reports: Reports;
  readonly posts: Posts;
  readonly testing: Testing;
}

/** Everything Core posts in Discord by itself. */
export function registerCoreJobs(services: CoreJobs): void {
  const { client, queue, worker, publisher, projects } = services;
  const { tasks, reports, posts, testing } = services;

  async function channelFor(projectId: string, purpose: ChannelPurpose): Promise<string | null> {
    return (await projects.channels(projectId)).get(purpose) ?? null;
  }

  /** What a card says right now. Nothing when what it shows was deleted in the meantime. */
  const cards: Record<CardKind, (id: string) => Promise<Announcement | undefined>> = {
    async task(id) {
      const task = await tasks.load(id);
      if (!task) return undefined;
      return { channelId: await channelFor(task.projectId, "tasks"), panel: taskCard(task) };
    },
    async report(id) {
      const report = await reports.load(id);
      if (!report) return undefined;
      const purpose = report.kind === "bug" ? "reports" : "suggestions";
      return { channelId: await channelFor(report.projectId, purpose), panel: reportCard(report) };
    },
    async post(id) {
      const post = await posts.load(id);
      if (!post?.publishedAt) return undefined;
      const { pingRoleId } = post.project;
      return {
        channelId: await channelFor(post.projectId, postChannels[post.kind]),
        panel: publicPost(post, pingRoleId),
        pingRoleId,
      };
    },
    async session(id) {
      const session = await testing.load(id);
      if (!session) return undefined;
      const channelId = await channelFor(session.projectId, "testing");
      return { channelId, panel: sessionCard(session) };
    },
  };

  worker.handle(updateCard, ({ kind, id }, job) =>
    publisher.show(cardKey(kind, id), () => cards[kind](id), job.id),
  );

  worker.handle(removeCard, ({ key }) => publisher.remove(key));

  worker.handle(announceAssignment, async ({ taskId, userIds }, job) => {
    const task = await tasks.load(taskId);
    const channelId = task && (await channelFor(task.projectId, "tasks"));
    if (!task || !channelId) return;
    const what = `**${itemKey(task.project, task.number)}** is yours now: ${task.title}`;
    const message = {
      content: `${people(userIds)} ${what}`,
      allowedMentions: { users: userIds },
    };
    await publisher.send(channelId, message, job.id);
  });

  const summaries = createSummaries(client);
  worker.handle(weekly, async (_, job) => {
    for (const place of await summaries.places()) {
      const dedupeKey = `${job.id}:${place.projectId}`;
      await queue.enqueue(client, postSummary, place, { dedupeKey });
    }
  });
  worker.handle(postSummary, async ({ projectId, channelId }, job) => {
    const summary = await summaries.of(projectId, new Date());
    if (summary) await publisher.send(channelId, asMessage(summaryPanel(summary)), job.id);
  });
  worker.every(7 * DAY_MS, weekly, {}, MONDAY_MS);
}
