import { z } from "zod";
import type { DatabaseClient } from "../../../platform/database/createDatabase.ts";
import type { JobQueue } from "../../../platform/jobs/createJobQueue.ts";
import { defineJob } from "../../../platform/jobs/defineJob.ts";
import { bringsNews } from "../domain/readEvent.ts";
import type { GitHub } from "../github/createGitHub.ts";

/** Works on something that GitHub sent. */
export const readDelivery = defineJob(
  "pulse.readDelivery",
  z.object({ event: z.string(), payload: z.unknown() }),
);

/** Leaves time for a delivery that is on its way, and for clocks that disagree. */
const MARGIN_MS = 10 * 60_000;

/** What was missed is worked on slowly, so that it is posted in the order it happened. */
const PACE_MS = 2_000;

export type Deliveries = ReturnType<typeof createDeliveries>;

const keyOf = (guid: string) => `github:${guid}`;

export function createDeliveries(client: DatabaseClient, queue: JobQueue, github: GitHub) {
  /** Everything that GitHub sent before this moment has arrived. */
  let completeUntil = 0;

  /** Saves what GitHub sent, to work on it later. The same delivery never counts twice. */
  async function accept(guid: string, event: string, payload: unknown, runAt = new Date()) {
    if (!bringsNews(event)) return;
    await queue.enqueue(
      client,
      readDelivery,
      { event, payload },
      { runAt, dedupeKey: keyOf(guid) },
    );
  }

  return {
    accept,

    /** Fetches what didn't arrive, for example because the bot was off. */
    async catchUp(): Promise<void> {
      const startedAt = Date.now();
      const missed: { id: number | bigint; guid: string; event: string }[] = [];
      for await (const sent of github.sent()) {
        const known = await queue.known(sent.map(({ guid }) => keyOf(guid)));
        missed.push(
          ...sent.filter(({ guid, event }) => bringsNews(event) && !known.has(keyOf(guid))),
        );
        const oldest = sent.at(-1);
        if (oldest && Date.parse(oldest.delivered_at) < completeUntil) break;
      }
      // GitHub starts with the newest, but the oldest has to come first.
      for (const [index, { id, guid, event }] of missed.reverse().entries()) {
        const runAt = new Date(startedAt + index * PACE_MS);
        await accept(guid, event, await github.payloadOf(id), runAt);
      }
      completeUntil = startedAt - MARGIN_MS;
    },
  };
}
