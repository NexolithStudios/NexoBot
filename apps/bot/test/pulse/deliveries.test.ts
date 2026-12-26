import { all } from "@prisma/orm-postgres/orm-client";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import type { GitHub } from "../../src/modules/pulse/github/createGitHub.ts";
import { createDeliveries } from "../../src/modules/pulse/services/createDeliveries.ts";
import { createJobQueue } from "../../src/platform/jobs/createJobQueue.ts";
import { openDatabase } from "../support/openDatabase.ts";

const { client, close } = openDatabase();
beforeEach(() => client.orm.platform.Job.where(all()).deleteAll());
afterAll(close);

const delivery = (id: number, event = "push") => {
  const delivered_at = new Date(Date.now() - 60 * 60_000).toISOString();
  return { id, guid: `guid ${id}`, event, delivered_at };
};
const saved = async () => {
  const jobs = await client.orm.platform.Job.orderBy((job) => job.runAt.asc()).all();
  return jobs.map(({ payload }) => payload);
};

test("what GitHub couldn't deliver is fetched later, oldest first and only once", async () => {
  const pages = [[delivery(5), delivery(99, "star")], [delivery(4)], [delivery(3), delivery(2)]];
  const payloadOf = vi.fn((id: number) => Promise.resolve({ id }));
  const github = { sent: () => pages, payloadOf } as unknown as GitHub;
  const deliveries = createDeliveries(client, createJobQueue(client), github);

  await deliveries.accept("guid 4", "push", { id: 4 });
  await deliveries.accept("guid 4", "push", { id: 4 });
  await deliveries.accept("guid 99", "star", { id: 99 });
  await deliveries.catchUp();
  expect(await saved()).toEqual([4, 2, 3, 5].map((id) => ({ event: "push", payload: { id } })));

  payloadOf.mockClear();
  await deliveries.catchUp();
  expect(payloadOf).not.toHaveBeenCalled();
});
