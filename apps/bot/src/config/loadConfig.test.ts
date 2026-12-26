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

test("takes the GitHub App only as a whole", () => {
  const github = {
    GH_APP_ID: "1234",
    GH_PRIVATE_KEY: "-----BEGIN RSA PRIVATE KEY-----\n...",
    GH_WEBHOOK_SECRET: "a secret that only GitHub knows",
  };
  expect(loadConfig({ ...required, ...github }).github).toEqual({
    appId: "1234",
    privateKey: github.GH_PRIVATE_KEY,
    webhookSecret: github.GH_WEBHOOK_SECRET,
  });

  const load = () => loadConfig({ GH_APP_ID: "Lithos", GH_WEBHOOK_SECRET: "hunter2" });
  expect(load).toThrow("- GH_APP_ID must be a number");
  expect(load).toThrow("- GH_PRIVATE_KEY is missing");
  expect(load).toThrow("- GH_WEBHOOK_SECRET needs at least 20 characters");
  expect(load).toThrow("- DISCORD_TOKEN is missing");
  expect(load).not.toThrow(/hunter2/);
});
