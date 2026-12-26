import type { Actor } from "../access/actor.ts";
import type { DatabaseClient, Transaction } from "../database/createDatabase.ts";
import type { JobQueue } from "../jobs/createJobQueue.ts";
import { announceChange } from "./staffLog.ts";

type Value = string | number | boolean | null | Value[] | { [key: string]: Value };

export interface Change {
  /** The kind of change, such as `settings.staffLog`. */
  readonly action: string;
  /** Completes a sentence that starts with a name: "Ada ...". */
  readonly summary: string;
  readonly before: Value;
  readonly after: Value;
  /** Keeps everyday work, such as finishing a task, out of the staff log channel. */
  readonly quiet?: boolean;
}

export type AuditLog = ReturnType<typeof createAuditLog>;

export function createAuditLog(client: DatabaseClient, queue: JobQueue) {
  return {
    /** Makes a change and saves what `work` records about it, or does neither. */
    async change<Result>(
      { serverId, userId: actorId }: Actor,
      work: (tx: Transaction, record: (change: Change) => void) => Promise<Result>,
    ): Promise<Result> {
      return client.transaction(async (tx) => {
        // Also locks the row, so changes in one server happen one after the other.
        const before = await tx.orm.platform.Server.upsert({
          create: { id: serverId },
          update: { id: serverId },
        });
        const changes: Change[] = [];
        const result = await work(tx, (change) => {
          changes.push(change);
        });

        // When the staff log itself moves, both channels hear about it.
        const after = await tx.orm.platform.Server.first({ id: serverId });
        const channelIds = new Set([before.staffLogChannelId, after?.staffLogChannelId]);
        for (const { quiet = false, ...change } of changes) {
          const entry = await tx.orm.platform.AuditEntry.create({ serverId, actorId, ...change });
          for (const channelId of quiet ? [] : channelIds) {
            if (channelId) {
              await queue.enqueue(tx, announceChange, { entryId: entry.id, channelId });
            }
          }
        }
        return result;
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
