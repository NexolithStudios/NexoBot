import { all } from "@prisma/orm-postgres/orm-client";
import type { Client } from "discord.js";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { registerStaffLog } from "../src/platform/audit/staffLog.ts";
import { createAuditLog } from "../src/platform/audit/createAuditLog.ts";
import { createPublisher } from "../src/platform/discord/createPublisher.ts";
import { createJobQueue } from "../src/platform/jobs/createJobQueue.ts";
import { createJobWorker } from "../src/platform/jobs/createJobWorker.ts";
import { openDatabase, silent } from "./support/openDatabase.ts";

const { client, close } = openDatabase();
const queue = createJobQueue(client);
const audit = createAuditLog(client, queue);
const { Server, AuditEntry, Job } = client.orm.platform;

const actor = { serverId: "audit", userId: "ada", roleIds: [], ownsServer: true };
const setStaffLog = (staffLogChannelId: string | null) =>
  audit.change(actor, async (tx, record) => {
    await tx.orm.platform.Server.where({ id: "audit" }).updateFirst({ staffLogChannelId });
    record({ action: "test", summary: "moved it", before: null, after: staffLogChannelId });
  });

beforeEach(async () => {
  await setStaffLog(null);
  await Job.where(all()).deleteAll();
});
afterAll(close);

test("a change that fails halfway is neither saved nor recorded", async () => {
  const change = audit.change({ ...actor, serverId: "new" }, () => {
    throw new Error("something else failed");
  });
  await expect(change).rejects.toThrow("something else failed");
  expect(await Server.first({ id: "new" })).toBeNull();
  expect(await audit.latest("new", 10)).toEqual([]);
});

test("the database refuses to change or delete an entry", async () => {
  const refused = "The audit log can only be added to";
  const entries = AuditEntry.where(all());
  await expect(entries.updateAll({ summary: "nothing" })).rejects.toThrow(refused);
  await expect(entries.deleteAll()).rejects.toThrow(refused);
});

test("moving the staff log is announced in the old and the new channel", async () => {
  await setStaffLog("one");
  await setStaffLog("two");
  await setStaffLog(null);

  const payloads = (await Job.all()).map((job) => job.payload as { channelId: string });
  expect(payloads.map(({ channelId }) => channelId).sort()).toEqual(["one", "one", "two", "two"]);
});

test("everyday work stays out of the staff log, but not out of the history", async () => {
  await setStaffLog("one");
  await Job.where(all()).deleteAll();
  await audit.change(actor, (_, record) => {
    record({ action: "test", summary: "finished it", before: null, after: null, quiet: true });
    return Promise.resolve();
  });
  expect(await Job.all()).toEqual([]);
  expect((await audit.latest("audit", 1))[0]?.summary).toBe("finished it");
});

test("the worker posts who changed what", async () => {
  const send = vi.fn(() => Promise.resolve());
  const channel = { isSendable: () => true, send };
  const discord = { channels: { fetch: () => Promise.resolve(channel) } } as unknown as Client;
  const worker = createJobWorker({ queue, client, logger: silent, pollIntervalMs: 20 });
  registerStaffLog(worker, client, createPublisher(client, discord));
  worker.start();

  await setStaffLog("one");
  await vi.waitFor(() => {
    expect(send).toHaveBeenCalledTimes(1);
  });
  await worker.stop();
  expect(JSON.stringify(send.mock.calls)).toContain("<@ada> moved it");
});
