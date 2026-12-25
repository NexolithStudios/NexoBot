import { expect, test } from "vitest";
import type { Status } from "../status/createStatusCheck.ts";
import { createHttpApp } from "./createHttpApp.ts";

const healthy: Status = {
  version: "0.1.0",
  startedAt: new Date("2026-12-25T12:00:00Z"),
  discord: { up: true, latencyMs: 40 },
  database: { up: true, latencyMs: 3 },
};

test("/health answers 200 while everything works", async () => {
  const response = await createHttpApp(() => Promise.resolve(healthy)).request("/health");
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ healthy: true, version: "0.1.0" });
});

test("/health answers 503 when a service is down, but /live stays 200", async () => {
  const app = createHttpApp(() => Promise.resolve({ ...healthy, database: { up: false } }));
  expect((await app.request("/health")).status).toBe(503);
  expect((await app.request("/live")).status).toBe(200);
});
