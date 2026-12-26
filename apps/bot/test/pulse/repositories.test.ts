import { afterAll, expect, test } from "vitest";
import type { GitHub } from "../../src/modules/pulse/github/createGitHub.ts";
import { createRepositories } from "../../src/modules/pulse/services/createRepositories.ts";
import { openCore } from "../support/openCore.ts";

const core = await openCore("repositories");
const { owner, member } = core;
afterAll(core.close);

/** Stands in for GitHub. */
const github = {
  repositories: () => Promise.resolve([{ githubId: "7", fullName: "N/Mod" }]),
} as unknown as GitHub;
const projects = core.projects.directory;
const repositories = createRepositories(core, { projects }, github);

test("a repository is connected once, by people who manage the project", async () => {
  const project = await core.addProject("REPA");
  const id = await repositories.connect(owner, project.id, "n/mod ");
  expect(await repositories.connect(owner, "REPA", "N/Mod")).toBe(id);
  expect(await repositories.find(owner, id)).toMatchObject({ fullName: "N/Mod", feeds: [] });

  const refused = "manage projects";
  await expect(repositories.connect(member, project.id, "N/Mod")).rejects.toThrow(refused);
  await expect(repositories.setFeeds(member, id, ["push"], "1")).rejects.toThrow(refused);
  await expect(repositories.disconnect(member, id)).rejects.toThrow(refused);
  await expect(repositories.connect(owner, project.id, "N/Secret")).rejects.toThrow("public");
  const stranger = { ...owner, serverId: "another server" };
  await expect(repositories.find(stranger, id)).rejects.toThrow("can't find that project");

  await repositories.disconnect(owner, id);
  await expect(repositories.find(owner, id)).rejects.toThrow("isn't connected anymore");
});

test("each kind of news has a channel of its own", async () => {
  const project = await core.addProject("REPB");
  const id = await repositories.connect(owner, project.id, "N/Mod");
  await repositories.setFeeds(owner, id, ["push", "build", "pull"], "500");
  await repositories.setFeeds(owner, id, ["build"], "600");
  await repositories.setFeeds(owner, id, ["pull"], null);

  const { feeds } = await repositories.find(owner, id);
  expect(Object.fromEntries(feeds.map((feed) => [feed.kind, feed.channelId]))).toEqual({
    push: "500",
    build: "600",
  });
  expect(await core.audit.latest(core.serverId, 3)).toMatchObject([
    { summary: "switched off pull requests of N/Mod" },
    { summary: "sends builds of N/Mod to <#600>", before: { build: "500" } },
    { summary: "sends commits, builds, pull requests of N/Mod to <#500>", before: {} },
  ]);
});
