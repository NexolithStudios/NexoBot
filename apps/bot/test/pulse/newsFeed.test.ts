import { afterAll, expect, test } from "vitest";
import type { News, NewsKind } from "../../src/modules/pulse/domain/news.ts";
import { createNewsFeed } from "../../src/modules/pulse/services/createNewsFeed.ts";
import { createJobQueue } from "../../src/platform/jobs/createJobQueue.ts";
import { openCore } from "../support/openCore.ts";

const core = await openCore("news");
const { client, owner, projects } = core;
afterAll(core.close);
const feed = createNewsFeed(client, createJobQueue(client));

const at = (minute: number) => new Date(Date.UTC(2026, 11, 26, 17, minute));
const about = { url: "https://github.com", author: "austin", commit: "b2", branch: "main" };
const push: News = { ...about, kind: "push", key: "main:b2", title: "1 commit", happenedAt: at(0) };
const build = (state: "running" | "passed", minute: number): News => {
  return { ...about, kind: "build", key: "5", title: "Build #12", state, happenedAt: at(minute) };
};

/** Connects a new repository, with a channel for some kinds of news. */
async function connect(code: string, channels: Partial<Record<NewsKind, string>>) {
  const project = await core.addProject(code);
  const repository = { githubId: code, fullName: `N/${code}` };
  const { Repository, Feed } = client.orm.pulse;
  const { id: repositoryId } = await Repository.create({ ...repository, projectId: project.id });
  await Feed.createAll(
    Object.entries(channels).map(([kind, channelId]) => {
      return { repositoryId, kind: kind as NewsKind, channelId };
    }),
  );
  /** Where each piece of news goes, by its key. */
  const places = async () => {
    const saved = await client.orm.pulse.News.where({ repositoryId }).all();
    const loaded = await Promise.all(saved.map(({ id }) => feed.load(id)));
    return Object.fromEntries(loaded.map((news) => [news?.key ?? "", news?.channelId]));
  };
  const find = async (kind: NewsKind) => {
    const found = await client.orm.pulse.News.first({ repositoryId, kind });
    return feed.load(found?.id ?? "");
  };
  return { project, repository, places, find };
}

test("one push makes one message, which also shows its builds", async () => {
  const { repository, places, find } = await connect("NEWA", { push: "500", build: "600" });
  await feed.save(repository, push);
  await feed.save(repository, build("running", 1));
  await feed.save(repository, { ...build("running", 1), key: "6", branch: "pets" });
  expect(await places()).toEqual({ "main:b2": "500", "5": null, "6": "600" });

  await feed.save(repository, build("passed", 2));
  expect(await find("push")).toMatchObject({ builds: [{ title: "Build #12", state: "passed" }] });
});

test("the same commit on another branch is a push of its own", async () => {
  const { repository, places } = await connect("NEWB", { push: "500" });
  await feed.save(repository, { ...push, branch: "pets", key: "pets:b2" });
  await feed.save(repository, push);
  expect(await places()).toEqual({ "pets:b2": "500", "main:b2": "500" });
});

test("older news never replaces newer news, in whatever order it comes", async () => {
  const { repository, find } = await connect("NEWC", { build: "600" });
  const moved = { ...repository, fullName: "N/New-Name" };
  await Promise.all([
    feed.save(moved, build("passed", 3)),
    feed.save(moved, build("running", 1)),
    feed.save(moved, build("running", 2)),
  ]);
  expect(await find("build")).toMatchObject({
    state: "passed",
    channelId: "600",
    repository: { fullName: "N/New-Name" },
  });
});

test("nothing is posted without a channel, or about an archived project", async () => {
  const { project, repository, places } = await connect("NEWD", { push: "500" });
  await feed.save(repository, push);
  await feed.save(repository, { ...build("passed", 1), branch: "pets" });
  expect(await places()).toEqual({ "main:b2": "500", "5": null });

  await projects.setArchived(owner, project.id, true);
  expect(await places()).toEqual({ "main:b2": null, "5": null });
});
