import { expect, test } from "vitest";
import type { Actor } from "./actor.ts";
import { decide, type AccessRules, type Override } from "./decide.ts";

const actor: Actor = { serverId: "1", userId: "10", roleIds: ["20", "21"], ownsServer: false };
const permission = "settings.manage";

const admin: AccessRules["bindings"] = [{ discordRoleId: "20", studioRole: "administrator" }];
const role = (subjectId: string, allowed: boolean): Override => {
  return { subjectType: "role", subjectId, permission, allowed, projectId: "" };
};
const member = (allowed: boolean): Override => {
  return { subjectType: "member", subjectId: "10", permission, allowed, projectId: "" };
};

test("rules for someone else don't count, so the answer is no", () => {
  const bindings = [{ discordRoleId: "99", studioRole: "owner" }] as const;
  const decision = decide(actor, permission, { bindings, overrides: [role("99", true)] });
  expect(decision).toEqual({ allowed: false, by: "nothing" });
});

test("a studio role allows what it can do by default", () => {
  const decision = decide(actor, permission, { bindings: admin, overrides: [] });
  expect(decision).toEqual({ allowed: true, by: "studioRole", studioRole: "administrator" });
});

test("a role override beats the default, and a deny beats an allow", () => {
  const overrides = [role("20", true), role("21", false)];
  const decision = decide(actor, permission, { bindings: admin, overrides });
  expect(decision).toEqual({ allowed: false, by: "roleOverride", discordRoleId: "21" });
});

test("a member override beats a role override", () => {
  const overrides = [role("20", false), member(true)];
  const decision = decide(actor, permission, { bindings: [], overrides });
  expect(decision).toEqual({ allowed: true, by: "memberOverride" });
});

test("nothing can take a permission away from an owner", () => {
  const overrides = [member(false)];
  const owner = { allowed: true, by: "owner" };
  const serverOwner = { ...actor, ownsServer: true };
  expect(decide(serverOwner, permission, { bindings: [], overrides })).toEqual(owner);

  const bindings = [{ discordRoleId: "21", studioRole: "owner" }] as const;
  expect(decide(actor, permission, { bindings, overrides })).toEqual(owner);
});

test("an override for something else changes nothing", () => {
  const overrides = [{ ...member(true), permission: "permissions.manage" }];
  const decision = decide(actor, permission, { bindings: [], overrides });
  expect(decision.allowed).toBe(false);
});

test("an exception for the project beats one for the whole server", () => {
  const overrides = [member(false), { ...member(true), projectId: "p" }];
  const decision = decide(actor, permission, { bindings: [], overrides });
  expect(decision).toEqual({ allowed: true, by: "memberOverride" });

  // One level up, a member's own exception still beats the project's exception for a role.
  const mixed = [member(true), { ...role("20", false), projectId: "p" }];
  expect(decide(actor, permission, { bindings: [], overrides: mixed }).allowed).toBe(true);
});

test("a place on the team counts for what the team may do", () => {
  const none = { bindings: [], overrides: [] };
  const lead = { ...none, teamRole: "lead" } as const;
  const tester = { ...none, teamRole: "tester" } as const;
  expect(decide(actor, "projects.manage", lead)).toEqual({
    allowed: true,
    by: "teamRole",
    teamRole: "lead",
  });
  expect(decide(actor, "projects.manage", tester).allowed).toBe(false);
  expect(decide(actor, "testing.join", tester).allowed).toBe(true);
});

test("some things are for everyone, unless there is an exception", () => {
  const overrides = [{ ...member(false), permission: "reports.send" }];
  const rules = { bindings: [], overrides: [] };
  expect(decide(actor, "reports.send", rules)).toEqual({ allowed: true, by: "everyone" });
  expect(decide(actor, "reports.send", { ...rules, overrides }).allowed).toBe(false);
});
