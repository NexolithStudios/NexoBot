import { expect, test } from "vitest";
import { loadConfig } from "./loadConfig.ts";

const required = {
  DATABASE_URL: "postgres://lithos:lithos@db:5432/lithos",
  DISCORD_TOKEN: "token",
};

test("fills in defaults", () => {
  expect(loadConfig(required)).toEqual({
    databaseUrl: required.DATABASE_URL,
    discordToken: "token",
    devServerId: undefined,
    logLevel: "info",
    port: 3000,
  });
});

test("treats a blank line in .env as not set", () => {
  expect(loadConfig({ ...required, DISCORD_DEV_SERVER_ID: "", PORT: "" })).toMatchObject({
    devServerId: undefined,
    port: 3000,
  });
});

test("names every problem at once, without repeating a value", () => {
  const load = () =>
    loadConfig({ DATABASE_URL: "mysql://root:hunter2@db", DISCORD_DEV_SERVER_ID: "Nexolith" });

  expect(load).toThrow("- DATABASE_URL must be a postgres:// address");
  expect(load).toThrow("- DISCORD_TOKEN is missing");
  expect(load).toThrow("- DISCORD_DEV_SERVER_ID must be a Discord server ID (17 to 20 digits)");
  expect(load).not.toThrow(/hunter2|Nexolith/);
});
