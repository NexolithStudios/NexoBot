import { and, or } from "@prisma/orm-postgres/orm-client";
import type { DatabaseClient, Transaction } from "../database/createDatabase.ts";
import { hideSecrets } from "../logging/describeError.ts";
import type { JobType } from "./defineJob.ts";
import { MAX_ATTEMPTS, retryDelayMs } from "./retryDelay.ts";

/** How long a worker may hold a job before another one can take it. */
export const LEASE_MS = 90_000;

const LONGEST_ERROR = 2_000;

export interface EnqueueOptions {
  readonly runAt?: Date;
  /** Skips the job when one with the same key was already saved. */
  readonly dedupeKey?: string;
}

export interface ClaimedJob {
  readonly id: string;
  readonly kind: string;
  readonly payload: unknown;
  /** Which attempt this is, starting at 1. */
  readonly attempt: number;
}

export type JobQueue = ReturnType<typeof createJobQueue>;

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/** What the value looks like after a trip through a JSON column: dates become text, for example. */
function toJson(value: unknown): Json {
  return JSON.parse(JSON.stringify(value)) as Json;
}

export function createJobQueue(client: DatabaseClient) {
  /** Only the worker that holds this attempt may settle it. */
  const heldBy = (job: ClaimedJob) => ({
    id: job.id,
    attempts: job.attempt,
    status: "pending" as const,
  });

  return {
    /**
     * Saves a job. Pass the transaction that makes the related change, so that either both are
     * saved or neither is. Returns false when `dedupeKey` was already used.
     */
    async enqueue<Payload>(
      database: DatabaseClient | Transaction,
      type: JobType<Payload>,
      payload: Payload,
      options: EnqueueOptions = {},
    ): Promise<boolean> {
      const job = {
        kind: type.kind,
        payload: toJson(type.payload.parse(payload)),
        runAt: options.runAt ?? new Date(),
      };
      if (options.dedupeKey === undefined) {
        await database.orm.platform.Job.create(job);
        return true;
      }
      const added = await database.orm.platform.Job.createAndCount(
        [{ ...job, dedupeKey: options.dedupeKey }],
        { onConflict: "skip", conflictOn: ["dedupeKey"] },
      );
      return added === 1;
    },

    /** Which of these keys were already used. */
    async known(dedupKeys: string[]): Promise<ReadonlySet<string | null>> {
      const jobs = await client.orm.platform.Job.where((job) => job.dedupeKey.in(dedupKeys)).all();
      return new Set(jobs.map((job) => job.dedupeKey));
    },

    /** Takes up to `limit` due jobs. Two workers never get the same one. */
    async claim(limit: number): Promise<ClaimedJob[]> {
      const now = new Date();
      return client.transaction(async (tx) => {
        const due = await tx.orm.platform.Job.where({ status: "pending" })
          .where((job) =>
            and(job.runAt.lte(now), or(job.leasedUntil.isNull(), job.leasedUntil.lte(now))),
          )
          .orderBy([(job) => job.runAt.asc(), (job) => job.id.asc()])
          .limit(limit)
          .forUpdate({ skipLocked: true })
          .all();

        const claimed: ClaimedJob[] = [];
        for (const { id, kind, payload, attempts } of due) {
          const job = tx.orm.platform.Job.where({ id });
          // Only a crash leaves a job here with no attempts left. Without this, a job that takes
          // the whole bot down would do so again after every restart.
          if (attempts >= MAX_ATTEMPTS) {
            await job.updateFirst({
              status: "failed",
              leasedUntil: null,
              lastError: "The bot stopped during the last attempt",
              finishedAt: now,
            });
            continue;
          }
          const leasedUntil = new Date(now.getTime() + LEASE_MS);
          await job.updateFirst({ attempts: attempts + 1, leasedUntil });
          claimed.push({ id, kind, payload, attempt: attempts + 1 });
        }
        return claimed;
      });
    },

    async complete(job: ClaimedJob): Promise<void> {
      await client.orm.platform.Job.where(heldBy(job)).updateFirst({
        status: "done",
        leasedUntil: null,
        lastError: null,
        finishedAt: new Date(),
      });
    },

    /** Schedules a retry, or gives up. Returns when the job will run again, if it will. */
    async fail(job: ClaimedJob, error: unknown, canRetry = true): Promise<Date | undefined> {
      const lastError = hideSecrets(String(error)).slice(0, LONGEST_ERROR);
      const retryAt =
        canRetry && job.attempt < MAX_ATTEMPTS
          ? new Date(Date.now() + retryDelayMs(job.attempt))
          : undefined;

      await client.orm.platform.Job.where(heldBy(job)).updateFirst(
        retryAt
          ? { runAt: retryAt, leasedUntil: null, lastError }
          : { status: "failed", leasedUntil: null, lastError, finishedAt: new Date() },
      );
      return retryAt;
    },

    /** Deletes finished jobs. Failed ones are kept longer so they can be looked into. */
    async removeFinished(before: { readonly done: Date; readonly failed: Date }): Promise<number> {
      return client.orm.platform.Job.where((job) =>
        or(
          and(job.status.eq("done"), job.finishedAt.lt(before.done)),
          and(job.status.eq("failed"), job.finishedAt.lt(before.failed)),
        ),
      ).deleteAndCount();
    },
  };
}
