import { all } from "@prisma/orm-postgres/orm-client";
import { afterAll, beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { z } from "zod";
import type { Database } from "../src/platform/database/createDatabase.ts";
import { createJobQueue } from "../src/platform/jobs/createJobQueue.ts";
import { createJobWorker } from "../src/platform/jobs/createJobWorker.ts";
import { defineJob } from "../src/platform/jobs/defineJob.ts";
import { startDatabaseProxy } from "./support/databaseProxy.ts";
import { openDatabase, silent } from "./support/openDatabase.ts";

const database = openDatabase();
const queue = createJobQueue(database.client);
const jobs = database.client.orm.platform.Job;
const greet = defineJob("test.greet", z.object({ name: z.string() }));

function startWorker({ client }: Database = database) {
  const worker = createJobWorker({
    queue: createJobQueue(client),
    client,
    logger: silent,
    pollIntervalMs: 20,
    outagePauseMs: 20,
  });
  onTestFinished(() => worker.stop());
  return worker;
}

beforeEach(async () => {
  await jobs.where(all()).deleteAll();
});
afterAll(database.close);

test("runs a job with its payload and marks it done", async () => {
  const handler = vi.fn(() => Promise.resolve());
  const worker = startWorker();
  worker.handle(greet, handler);
  worker.start();
  await queue.enqueue(database.client, greet, { name: "Ada" });

  await vi.waitFor(async () => {
    expect(await jobs.first()).toMatchObject({ status: "done", attempts: 1 });
  });
  expect(handler).toHaveBeenCalledExactlyOnceWith(
    { name: "Ada" },
    expect.objectContaining({ attempt: 1 }),
  );
});

test("keeps a failed job for another try", async () => {
  const worker = startWorker();
  worker.handle(greet, () => Promise.reject(new Error("GitHub is down")));
  worker.start();
  await queue.enqueue(database.client, greet, { name: "Ada" });

  await vi.waitFor(async () => {
    expect(await jobs.first()).toMatchObject({
      status: "pending",
      attempts: 1,
      lastError: "Error: GitHub is down",
    });
  });
});

test("gives up at once on a payload that doesn't fit its type", async () => {
  const handler = vi.fn(() => Promise.resolve());
  const worker = startWorker();
  worker.handle(greet, handler);
  worker.start();
  await jobs.create({ kind: greet.kind, payload: { name: 5 } });

  await vi.waitFor(async () => {
    expect(await jobs.first()).toMatchObject({ status: "failed", attempts: 1 });
  });
  expect(handler).not.toHaveBeenCalled();
});

test("retries when a handler fails to read someone else's data", async () => {
  const worker = startWorker();
  worker.handle(greet, async () => {
    await z.object({ stars: z.number() }).parseAsync({ stars: "many" });
  });
  worker.start();
  await queue.enqueue(database.client, greet, { name: "Ada" });

  await vi.waitFor(async () => {
    expect(await jobs.first()).toMatchObject({ status: "pending", attempts: 1 });
    expect((await jobs.first())?.lastError).toContain("stars");
  });
});

test("runs a schedule once per interval, even with two workers", async () => {
  const handler = vi.fn(() => Promise.resolve());
  for (const worker of [startWorker(), startWorker()]) {
    worker.handle(greet, handler);
    worker.every(24 * 60 * 60_000, greet, { name: "daily" });
    worker.start();
  }

  await vi.waitFor(() => {
    expect(handler).toHaveBeenCalled();
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(handler).toHaveBeenCalledTimes(1);
});

test("finishes running jobs before it stops, and takes no new ones", async () => {
  const work = Promise.withResolvers<undefined>();
  const handler = vi.fn(() => work.promise);
  const worker = startWorker();
  worker.handle(greet, handler);
  worker.start();
  await queue.enqueue(database.client, greet, { name: "first" });
  await vi.waitFor(() => {
    expect(handler).toHaveBeenCalled();
  });

  const stopped = worker.stop();
  await queue.enqueue(database.client, greet, { name: "second" });
  work.resolve(undefined);
  await stopped;

  const statuses = (await jobs.orderBy((job) => job.createdAt.asc()).all()).map(
    (job) => job.status,
  );
  expect(statuses).toEqual(["done", "pending"]);
});

test("carries on by itself after a database outage", async () => {
  const proxy = await startDatabaseProxy();
  const unstable = openDatabase(proxy.url);
  const handler = vi.fn(() => Promise.resolve());
  const worker = startWorker(unstable);
  onTestFinished(async () => {
    await worker.stop();
    await unstable.close();
    await proxy.close();
  });
  worker.handle(greet, handler);
  worker.start();

  proxy.cut();
  await queue.enqueue(database.client, greet, { name: "Ada" });
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(handler).not.toHaveBeenCalled();

  proxy.restore();
  await vi.waitFor(() => {
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
