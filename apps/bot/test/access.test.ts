import { afterAll, beforeEach, expect, test } from "vitest";
import type { Actor } from "../src/platform/access/actor.ts";
import { createAccess } from "../src/platform/access/createAccess.ts";
import { createAccessEditor } from "../src/platform/access/createAccessEditor.ts";
import type { TeamRole } from "../src/platform/access/teamRoles.ts";
import { createAuditLog } from "../src/platform/audit/createAuditLog.ts";
import { createJobQueue } from "../src/platform/jobs/createJobQueue.ts";
import { openDatabase } from "./support/openDatabase.ts";

const { client, close } = openDatabase();
const audit = createAuditLog(client, createJobQueue(client));
const teams = new Map<string, TeamRole>([["game", "lead"]]);
const access = createAccess(client, () => Promise.resolve(teams));
const editor = createAccessEditor(access, audit);

// Nothing can be deleted from the audit log, so every test gets a server of its own.
let serverId = "";
let servers = 0;
beforeEach(() => {
  servers += 1;
  serverId = `server ${servers}`;
});
afterAll(close);

const actor = (userId: string, ...roleIds: string[]): Actor => {
  return { serverId, userId, roleIds, ownsServer: userId === "owner" };
};
const member = (subjectId: string) => ({ subjectType: "member", subjectId }) as const;
const can = async (who: Actor) => (await access.explain(who, "settings.manage")).allowed;

test("a role gives access once it is chosen, and only in its own server", async () => {
  const ada = actor("ada", "staff");
  expect(await can(ada)).toBe(false);

  await editor.setRoles(actor("owner"), "administrator", ["staff", "leads"]);
  expect(await can(ada)).toBe(true);
  expect(await can({ ...ada, serverId: "elsewhere" })).toBe(false);

  await editor.setRoles(actor("owner"), "administrator", ["leads"]);
  expect(await can(ada)).toBe(false);
});

test("every change is recorded with what it was before", async () => {
  await editor.setRoles(actor("owner"), "tester", ["one"]);
  await editor.setRoles(actor("owner"), "tester", []);
  await editor.setOverride(actor("owner"), member("ada"), "settings.manage", true);

  expect(await audit.latest(serverId, 10)).toMatchObject([
    { summary: "allowed <@ada> to change settings", before: null, after: true },
    { summary: "set Tester to nobody", before: ["one"], after: [] },
    { summary: "set Tester to <@&one>", before: [], after: ["one"], actorId: "owner" },
  ]);
});

test("an exception can be made, turned around and removed", async () => {
  const ada = actor("ada");
  const set = (allowed: boolean | null) =>
    editor.setOverride(actor("owner"), member("ada"), "settings.manage", allowed);

  await set(true);
  await set(true);
  expect(await can(ada)).toBe(true);
  await set(false);
  expect(await access.explain(ada, "settings.manage")).toMatchObject({ by: "memberOverride" });
  await set(null);
  expect(await access.explain(ada, "settings.manage")).toMatchObject({ by: "nothing" });

  // The second "allow" changed nothing, so it isn't recorded.
  expect(await audit.latest(serverId, 10)).toHaveLength(3);
});

test("members without permission are refused, and nothing is saved", async () => {
  const change = editor.setRoles(actor("ada"), "tester", ["one"]);
  await expect(change).rejects.toThrow("You don't have permission to manage permissions.");
  expect(await access.rules(serverId)).toEqual({ bindings: [], overrides: [] });
  expect(await audit.latest(serverId, 10)).toEqual([]);
});

test("nobody can hand out more than they have", async () => {
  await editor.setRoles(actor("owner"), "administrator", ["staff"]);
  await editor.setOverride(actor("owner"), member("ada"), "permissions.manage", true);
  const refused = "You don't have permission to change settings.";

  const ada = actor("ada");
  await expect(editor.setRoles(ada, "administrator", ["one"])).rejects.toThrow(refused);
  const change = editor.setOverride(ada, member("ada"), "settings.manage", true);
  await expect(change).rejects.toThrow(refused);

  const admin = actor("grace", "staff");
  await expect(editor.setRoles(admin, "owner", ["staff"])).rejects.toThrow("Only an owner");
  await editor.setRoles(admin, "administrator", ["staff", "one"]);
});

test("everyone at once can't become staff", async () => {
  const change = editor.setRoles(actor("owner"), "tester", [serverId]);
  await expect(change).rejects.toThrow("You can't make everyone staff.");
});

test("an exception can count in one project only", async () => {
  const game = { id: "game", name: "The Game" };
  const other = actor("ada");
  await editor.setOverride(actor("owner"), member("ada"), "posts.publish", false, game);

  // Everyone is a lead of "game" in this file, and leads may publish.
  expect(await access.can(other, "posts.publish", "game")).toBe(false);
  expect(await access.can(actor("grace"), "posts.publish", "game")).toBe(true);
  expect(await access.can(actor("grace"), "posts.publish")).toBe(false);
  expect((await audit.latest(serverId, 1))[0]?.summary).toBe(
    "forbade <@ada> to publish updates in The Game",
  );
});
