import { expect, test } from "vitest";
import { aboutPanel } from "./aboutPanel.ts";

const status = {
  version: "0.1.0",
  startedAt: new Date("2026-12-25T12:00:00Z"),
  discord: { up: true, latencyMs: 40 },
  database: { up: true, latencyMs: 3 },
} as const;

const text = (panel: ReturnType<typeof aboutPanel>) => JSON.stringify(panel.toJSON());

test("shows the version, start time and how fast each service answers", () => {
  const panel = text(aboutPanel(status));
  expect(panel).toContain("Version 0.1.0, started <t:1798200000:R>");
  expect(panel).toContain("**Discord:** Connected, 40 ms");
  expect(panel).toContain("**Database:** Connected, 3 ms");
});

test("says so when the database is down", () => {
  expect(text(aboutPanel({ ...status, database: { up: false } }))).toContain(
    "**Database:** Not reachable. Anything that needs saved data won't work until it's back.",
  );
});

test("leaves out a speed that isn't known yet", () => {
  const panel = text(aboutPanel({ ...status, discord: { up: true, latencyMs: null } }));
  expect(panel).toContain("**Discord:** Connected\\n");
});
