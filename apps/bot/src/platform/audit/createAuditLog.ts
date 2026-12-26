import type { Actor } from "../access/actor.ts";
import type { DatabaseClient, Transaction } from "../database/createDatabase.ts";
import type { JobQueue } from "../jobs/createJobQueue.ts";
import { announceChange } from "./staffLog.ts";

type Value = string | boolean | string[] | null;

export interface Change {
  /** The kind of change, such as `settings.staffLog`. */
  readonly action: string;
  /** Completes a sentence that starts with a name: "Ada ...". */
  readonly summary: string;
  readonly before: Value;
  readonly after: Value;
}

export type AuditLog = ReturnType<typeof createAuditLog>;

export function createAuditLog(client: DatabaseClient, queue: JobQueue) {
  return {
    /**
     * Makes a change and records it, or does neither. `work` returns what to record, or nothing
     * when there was nothing to change.
     */
    async change(
      { serverId, userId: actorId }: Actor,
      work: (tx: Transaction) => Promise<Change | undefined>,
    ): Promise<void> {
      await client.transaction(async (tx) => {
        // Also locks the row, so changes in one server happen one after the other.
        const before = await tx.orm.platform.Server.upsert({
          create: { id: serverId },
          update: { id: serverId },
        });
        const change = await work(tx);
        if (!change) return;
        const entry = await tx.orm.platform.AuditEntry.create({ serverId, actorId, ...change });

        // When the staff log itself moves, both channels hear about it.
        const after = await tx.orm.platform.Server.first({ id: serverId });
        for (const channelId of new Set([before.staffLogChannelId, after?.staffLogChannelId])) {
          if (channelId) await queue.enqueue(tx, announceChange, { entryId: entry.id, channelId });
        }
      });
    },

    /** Newest first. */
    async latest(serverId: string, limit: number) {
      return client.orm.platform.AuditEntry.where({ serverId })
        .orderBy((entry) => entry.createdAt.desc())
        .limit(limit)
        .all();
    },
  };
}
