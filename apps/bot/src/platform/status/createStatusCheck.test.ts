import { afterEach, expect, test, vi } from "vitest";
import { createStatusCheck } from "./createStatusCheck.ts";

const startedAt = new Date("2026-12-25T12:00:00Z");
const discord = () => ({ up: true, latencyMs: 40 }) as const;

afterEach(() => {
  vi.useRealTimers();
});

test("reports how fast each service answers", async () => {
  const database = { ping: () => Promise.resolve(3) };
  const getStatus = createStatusCheck({ version: "0.1.0", startedAt, database, discord });

  expect(await getStatus()).toEqual({
    version: "0.1.0",
    startedAt,
    discord: { up: true, latencyMs: 40 },
    database: { up: true, latencyMs: 3 },
  });
});

test("reports a database that fails as down", async () => {
  const database = { ping: () => Promise.reject(new Error("ECONNREFUSED")) };
  const getStatus = createStatusCheck({ version: "0.1.0", startedAt, database, discord });
  expect((await getStatus()).database).toEqual({ up: false });
});

test("doesn't wait forever for a database that hangs", async () => {
  vi.useFakeTimers();
  const database = { ping: () => new Promise<number>(() => undefined) };
  const status = createStatusCheck({ version: "0.1.0", startedAt, database, discord })();

  await vi.advanceTimersByTimeAsync(2_000);
  expect((await status).database).toEqual({ up: false });
});
