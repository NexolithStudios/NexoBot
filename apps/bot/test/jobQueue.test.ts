import { all } from "@prisma/orm-postgres/orm-client";
import { afterAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { createJobQueue, type ClaimedJob } from "../src/platform/jobs/createJobQueue.ts";
import { defineJob } from "../src/platform/jobs/defineJob.ts";
import { MAX_ATTEMPTS } from "../src/platform/jobs/retryDelay.ts";
import { openDatabase } from "./support/openDatabase.ts";

const { client, close } = openDatabase();
const queue = createJobQueue(client);
const greet = defineJob("test.greet", z.object({ name: z.string() }));
const jobs = client.orm.platform.Job;

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

async function claimOne(): Promise<ClaimedJob> {
  const [job] = await queue.claim(1);
  if (!job) throw new Error("Expected a job to be waiting");
  return job;
}

beforeEach(async () => {
  await jobs.where(all()).deleteAll();
});
afterAll(close);

test("a job disappears when the change it belongs to is rolled back", async () => {
  await client
    .transaction(async (tx) => {
      await queue.enqueue(tx, greet, { name: "Ada" });
      throw new Error("something else failed");
    })
    .catch(() => undefined);

  expect(await jobs.all()).toEqual([]);
});

test("a second job with the same key is skipped", async () => {
  expect(await queue.enqueue(client, greet, { name: "Ada" }, { dedupeKey: "a" })).toBe(true);
  expect(await queue.enqueue(client, greet, { name: "Ben" }, { dedupeKey: "a" })).toBe(false);
  expect(await queue.enqueue(client, greet, { name: "Cy" })).toBe(true);
  expect(await queue.enqueue(client, greet, { name: "Di" })).toBe(true);

  const names = (await jobs.all()).map((job) => job.payload);
  expect(names).toEqual([{ name: "Ada" }, { name: "Cy" }, { name: "Di" }]);
});

test("each job goes to one worker only", async () => {
  for (let index = 0; index < 40; index += 1) {
    await queue.enqueue(client, greet, { name: String(index) });
  }
  const claims = await Promise.all(Array.from({ length: 8 }, () => queue.claim(5)));
  const ids = claims.flat().map((job) => job.id);

  expect(new Set(ids).size).toBe(ids.length);
});

test("a job waits until it is due", async () => {
  await queue.enqueue(client, greet, { name: "Ada" }, { runAt: new Date(Date.now() + 60_000) });
  expect(await queue.claim(1)).toEqual([]);
});

test("a crashed worker's job is handed out again, and the crashed worker can't settle it", async () => {
  await queue.enqueue(client, greet, { name: "Ada" });
  const crashed = await claimOne();
  expect(await queue.claim(1)).toEqual([]);

  await jobs.where({ id: crashed.id }).updateFirst({ leasedUntil: minutesAgo(1) });
  const second = await claimOne();
  expect(second).toMatchObject({ id: crashed.id, attempt: 2 });

  await queue.complete(crashed);
  expect(await jobs.first({ id: crashed.id })).toMatchObject({ status: "pending" });
  await queue.complete(second);
  expect(await jobs.first({ id: crashed.id })).toMatchObject({ status: "done" });
});

test("a failed job is retried later, and given up after the last attempt", async () => {
  await queue.enqueue(client, greet, { name: "Ada" });
  const job = await claimOne();

  const retryAt = await queue.fail(job, new Error("GitHub is down"));
  expect(retryAt?.getTime()).toBeGreaterThan(Date.now());
  expect(await jobs.first({ id: job.id })).toMatchObject({
    status: "pending",
    leasedUntil: null,
    lastError: "Error: GitHub is down",
  });

  await jobs
    .where({ id: job.id })
    .updateFirst({ runAt: minutesAgo(1), attempts: MAX_ATTEMPTS - 1 });
  expect(await queue.fail(await claimOne(), new Error("still down"))).toBeUndefined();
  expect(await jobs.first({ id: job.id })).toMatchObject({ status: "failed" });
  expect(await queue.claim(1)).toEqual([]);
});

test("a job that keeps crashing the bot is given up as well", async () => {
  await queue.enqueue(client, greet, { name: "Ada" });
  await jobs
    .where({ status: "pending" })
    .updateFirst({ attempts: MAX_ATTEMPTS, leasedUntil: minutesAgo(1) });

  expect(await queue.claim(1)).toEqual([]);
  expect(await jobs.first()).toMatchObject({
    status: "failed",
    lastError: "The bot stopped during the last attempt",
  });
});

test("secrets are not saved with an error", async () => {
  await queue.enqueue(client, greet, { name: "Ada" });
  const job = await claimOne();
  await queue.fail(job, new Error("connect postgres://lithos:hunter2@db/lithos failed"));

  const saved = await jobs.first({ id: job.id });
  expect(saved?.lastError).toBe("Error: connect postgres://lithos:[hidden]@db/lithos failed");
});

test("clean-up removes finished jobs, but keeps recent failures and waiting jobs", async () => {
  const base = { kind: "test.greet", payload: {} };
  await jobs.createAll([
    { ...base, status: "done", finishedAt: minutesAgo(20), dedupeKey: "old done" },
    { ...base, status: "done", finishedAt: minutesAgo(1), dedupeKey: "new done" },
    { ...base, status: "failed", finishedAt: minutesAgo(20), dedupeKey: "new failure" },
    { ...base, status: "failed", finishedAt: minutesAgo(90), dedupeKey: "old failure" },
    { ...base, dedupeKey: "waiting", createdAt: minutesAgo(90) },
  ]);

  expect(await queue.removeFinished({ done: minutesAgo(10), failed: minutesAgo(60) })).toBe(2);
  const kept = (await jobs.all()).map((job) => job.dedupeKey);
  expect(kept.sort()).toEqual(["new done", "new failure", "waiting"]);
});
