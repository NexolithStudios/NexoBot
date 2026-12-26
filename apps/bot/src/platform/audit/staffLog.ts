import { EmbedBuilder, type Client } from "discord.js";
import { z } from "zod";
import type { DatabaseClient } from "../database/createDatabase.ts";
import type { JobWorker } from "../jobs/createJobWorker.ts";
import { defineJob } from "../jobs/defineJob.ts";

/** Posts a change in a staff log channel. */
export const announceChange = defineJob(
  "platform.announceChange",
  z.object({ entryId: z.string(), channelId: z.string() }),
);

export function registerStaffLog(worker: JobWorker, database: DatabaseClient, discord: Client) {
  worker.handle(announceChange, async ({ entryId, channelId }, { id }) => {
    const entry = await database.orm.platform.AuditEntry.first({ id: entryId });
    const channel = await discord.channels.fetch(channelId);
    if (!entry || !channel?.isSendable()) return;
    const embed = new EmbedBuilder()
      .setDescription(`<@${entry.actorId}> ${entry.summary}`)
      .setTimestamp(entry.createdAt);
    // Discord remembers the nonce for a few minutes, so a job that runs twice posts once.
    await channel.send({ embeds: [embed], nonce: id.slice(-25), enforceNonce: true });
  });
}
