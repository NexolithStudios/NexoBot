import { afterAll, beforeAll, expect, test } from "vitest";
import type { Database } from "../src/platform/database/createDatabase.ts";
import { isDatabaseUnavailable } from "../src/platform/database/isDatabaseUnavailable.ts";
import { startDatabaseProxy, type DatabaseProxy } from "./support/databaseProxy.ts";
import { openDatabase } from "./support/openDatabase.ts";

let proxy: DatabaseProxy;
let database: Database;

beforeAll(async () => {
  proxy = await startDatabaseProxy();
  database = openDatabase(proxy.url);
});
afterAll(async () => {
  await database.close();
  await proxy.close();
});

const failure = (work: Promise<unknown>) =>
  work.then(
    () => undefined,
    (error: unknown) => error,
  );

test("recognizes an outage, and works again afterwards", async () => {
  await database.ping();
  proxy.cut();
  expect(isDatabaseUnavailable(await failure(database.ping()))).toBe(true);
  expect(isDatabaseUnavailable(await failure(database.client.orm.platform.Job.first()))).toBe(true);

  proxy.restore();
  expect(await database.ping()).toBeGreaterThanOrEqual(0);
});

test("survives losing the connection in the middle of a transaction", async () => {
  const error = await failure(
    database.client.transaction(async (tx) => {
      await tx.orm.platform.Job.first();
      proxy.cut();
      await tx.orm.platform.Job.first();
    }),
  );
  expect(isDatabaseUnavailable(error)).toBe(true);
  proxy.restore();
});

test("a rejected value is not mistaken for an outage", async () => {
  const error = await failure(
    database.client.orm.platform.Job.create({ kind: "test", payload: {}, attempts: -1 }),
  );
  expect(error).toBeInstanceOf(Error);
  expect(isDatabaseUnavailable(error)).toBe(false);
});
