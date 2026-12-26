import { ComponentType } from "discord.js";
import { expect, test } from "vitest";
import type { SettingsView } from "./createServerSettings.ts";
import { settingsPanel } from "./settingsPanel.ts";

const empty: SettingsView = {
  bindings: [],
  overrides: [],
  changes: [],
  staffLogChannelId: null,
  projectNames: new Map([["p", "Fallen Crowns"]]),
};
const denied = { subjectType: "role", subjectId: "5", allowed: false, projectId: "" } as const;

const parts = (view: SettingsView) => settingsPanel(view).toJSON().components;
const text = (view: SettingsView) =>
  parts(view)
    .flatMap((part) => (part.type === ComponentType.TextDisplay ? [part.content] : []))
    .join("\n");

test("a chosen role is selected in the menu of its studio role", () => {
  const bindings = [{ discordRoleId: "7", studioRole: "tester" }] as const;
  const menus = JSON.stringify(parts({ ...empty, bindings })).split('"custom_id"');
  const chosen = menus.filter((menu) => menu.includes('"id":"7"'));
  expect(chosen).toEqual([expect.stringContaining('"settings.roles:tester"')]);
});

test("exceptions are shown in words", () => {
  const overrides = [
    { ...denied, permission: "settings.manage" },
    { ...denied, permission: "removed.later" },
    { ...denied, permission: "tasks.manage", projectId: "p" },
  ];
  expect(text({ ...empty, overrides })).toContain(
    "- <@&5> can't change settings\n- <@&5> can't removed.later\n- <@&5> can't manage tasks in Fallen Crowns",
  );
});

test("a busy server still fits in one message", () => {
  const override = { ...denied, subjectId: "5".repeat(20), permission: "permissions.manage" };
  const change = {
    id: "",
    serverId: "1",
    actorId: "6".repeat(20),
    action: "",
    summary: `set Administrator to ${`<@&${"7".repeat(20)}>, `.repeat(10)}`,
    before: null,
    after: null,
    createdAt: new Date(),
  };
  const content = text({
    ...empty,
    overrides: Array.from({ length: 200 }, () => override),
    changes: Array.from({ length: 5 }, () => change),
  });
  expect(content).toContain("- and 185 more");
  // Discord's limit for all text in a message.
  expect(content.length).toBeLessThan(4_000);
});
