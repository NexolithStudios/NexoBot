import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import type { DatabaseClient } from "../database/createDatabase.ts";
import type { Logger } from "../logging/createLogger.ts";
import type { ClaimedJob, JobQueue } from "./createJobQueue.ts";
import type { JobType } from "./defineJob.ts";

/** Shorter than a lease, so a job is always stopped before another worker could take it. */
const JOB_TIMEOUT_MS = 60_000;
const OUTAGE_PAUSE_MS = 5_000;

export interface JobContext {
  readonly id: string;
  readonly attempt: number;
  /** Aborts when the job has run for too long. Pass it to anything that can hang. */
  readonly signal: AbortSignal;
}

/** Must be safe to run twice: a crash after the work but before the save repeats the job. */
export type JobHandler<Payload> = (payload: Payload, context: JobContext) => Promise<void>;

export interface JobWorkerOptions {
  readonly queue: JobQueue;
  readonly client: DatabaseClient;
  readonly logger: Logger;
  readonly concurrency?: number;
  readonly pollIntervalMs?: number;
  readonly outagePauseMs?: number;
}

interface Schedule {
  readonly intervalMs: number;
  readonly offsetMs: number;
  readonly enqueue: (dedupeKey: string) => Promise<boolean>;
  readonly kind: string;
  lastSlot: number;
}

/** Trying again won't help: the payload will be just as wrong next time. */
class InvalidPayloadError extends Error {
  override readonly name = "InvalidPayloadError";
}

export type JobWorker = ReturnType<typeof createJobWorker>;

export function createJobWorker(options: JobWorkerOptions) {
  const { queue, client, logger } = options;
  const concurrency = options.concurrency ?? 5;
  const pollIntervalMs = options.pollIntervalMs ?? 1_000;
  const outagePauseMs = options.outagePauseMs ?? OUTAGE_PAUSE_MS;

  const handlers = new Map<string, (payload: unknown, context: JobContext) => Promise<void>>();
  const schedules: Schedule[] = [];
  const running = new Set<Promise<void>>();
  const stopping = new AbortController();
  let loop: Promise<void> | undefined;

  async function pause(ms: number): Promise<void> {
    await sleep(ms, undefined, { signal: stopping.signal }).catch(() => undefined);
  }

  async function runHandler(job: ClaimedJob): Promise<void> {
    const handler = handlers.get(job.kind);
    if (!handler) throw new Error(`Nothing handles jobs of kind "${job.kind}"`);

    const signal = AbortSignal.timeout(JOB_TIMEOUT_MS);
    const { promise: tooSlow, reject } = Promise.withResolvers<never>();
    signal.addEventListener("abort", () => {
      reject(new Error(`Took longer than ${JOB_TIMEOUT_MS / 1_000} seconds`));
    });
    await Promise.race([
      handler(job.payload, { id: job.id, attempt: job.attempt, signal }),
      tooSlow,
    ]);
  }

  /** Never throws. If the result can't be saved, the lease runs out and the job runs again. */
  async function run(job: ClaimedJob): Promise<void> {
    const log = logger.child({ job: job.kind, jobId: job.id, attempt: job.attempt });
    try {
      await runHandler(job);
      await queue.complete(job);
      log.debug("job done");
    } catch (error) {
      try {
        const retryAt = await queue.fail(job, error, !(error instanceof InvalidPayloadError));
        if (retryAt) log.warn({ err: error, retryAt }, "job failed, will retry");
        else log.error({ err: error }, "job failed for good");
      } catch (saveError) {
        log.error({ err: saveError, jobError: String(error) }, "could not save the job's result");
      }
    }
  }

  async function enqueueSchedules(): Promise<void> {
    for (const schedule of schedules) {
      const slot = Math.floor((Date.now() - schedule.offsetMs) / schedule.intervalMs);
      if (slot === schedule.lastSlot) continue;
      await schedule.enqueue(`${schedule.kind}:${slot}`);
      schedule.lastSlot = slot;
    }
  }

  async function poll(): Promise<void> {
    let failing = false;
    while (!stopping.signal.aborted) {
      try {
        await enqueueSchedules();
        const free = concurrency - running.size;
        const jobs = free > 0 ? await queue.claim(free) : [];
        for (const job of jobs) {
          const task = run(job).finally(() => running.delete(task));
          running.add(task);
        }
        if (failing) logger.info("job worker is running again");
        failing = false;

        // All slots were filled, so more jobs may be waiting: carry on as soon as one is free.
        if (running.size >= concurrency) await Promise.race([...running, pause(pollIntervalMs)]);
        else await pause(pollIntervalMs);
      } catch (error) {
        // Logged once per outage, not once per try.
        if (!failing)
          logger.error({ err: error }, "job worker can't check for work, will keep trying");
        failing = true;
        await pause(outagePauseMs);
      }
    }
  }

  return {
    handle<Payload>(type: JobType<Payload>, handler: JobHandler<Payload>): void {
      if (handlers.has(type.kind)) throw new Error(`"${type.kind}" already has a handler`);
      handlers.set(type.kind, async (payload, context) => {
        const result = type.payload.safeParse(payload);
        if (!result.success) throw new InvalidPayloadError(z.prettifyError(result.error));
        await handler(result.data, context);
      });
    },

    /**
     * Runs a job once per interval, counted from 1 January 1970 UTC plus `offsetMs`. Runs missed
     * while the bot was off are not made up.
     */
    every<Payload>(
      intervalMs: number,
      type: JobType<Payload>,
      payload: Payload,
      offsetMs = 0,
    ): void {
      schedules.push({
        intervalMs,
        offsetMs,
        kind: type.kind,
        enqueue: (dedupeKey) => queue.enqueue(client, type, payload, { dedupeKey }),
        lastSlot: -1,
      });
    },

    start(): void {
      loop ??= poll();
    },

    /** Takes no new jobs and waits for the running ones. */
    async stop(): Promise<void> {
      stopping.abort();
      await loop;
      await Promise.all(running);
    },
  };
}
