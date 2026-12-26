import { EmbedBuilder } from "discord.js";
import { z } from "zod";
import type { DatabaseClient } from "../database/createDatabase.ts";
import type { Publisher } from "../discord/createPublisher.ts";
import type { JobWorker } from "../jobs/createJobWorker.ts";
import { defineJob } from "../jobs/defineJob.ts";

/** Posts a change in a staff log channel. */
export const announceChange = defineJob(
  "platform.announceChange",
  z.object({ entryId: z.string(), channelId: z.string() }),
);

export function registerStaffLog(
  worker: JobWorker,
  database: DatabaseClient,
  publisher: Publisher,
): void {
  worker.handle(announceChange, async ({ entryId, channelId }, job) => {
    const entry = await database.orm.platform.AuditEntry.first({ id: entryId });
    if (!entry) return;
    const embed = new EmbedBuilder()
      .setDescription(`<@${entry.actorId}> ${entry.summary}`)
      .setTimestamp(entry.createdAt);
    await publisher.send(channelId, { embeds: [embed] }, job.id);
  });
}
