import { z } from "zod";
import type { Logger } from "../logging/createLogger.ts";
import type { JobQueue } from "./createJobQueue.ts";
import type { JobWorker } from "./createJobWorker.ts";
import { defineJob } from "./defineJob.ts";

const DAY_MS = 24 * 60 * 60_000;
/** `every` learns from a finished job that it already ran, so this is also its longest interval. */
const KEEP_DONE_DAYS = 7;
const KEEP_FAILED_DAYS = 30;

const cleanUpJobs = defineJob("platform.cleanUpJobs", z.object({}));

/** Empties the jobs table once a day, so it doesn't grow forever. */
export function registerJobCleanup(worker: JobWorker, queue: JobQueue, logger: Logger): void {
  worker.handle(cleanUpJobs, async () => {
    const removed = await queue.removeFinished({
      done: new Date(Date.now() - KEEP_DONE_DAYS * DAY_MS),
      failed: new Date(Date.now() - KEEP_FAILED_DAYS * DAY_MS),
    });
    logger.info({ removed }, "removed old jobs");
  });
  worker.every(DAY_MS, cleanUpJobs, {});
}
