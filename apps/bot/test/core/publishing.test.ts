import { all } from "@prisma/orm-postgres/orm-client";
import { afterAll, expect, test } from "vitest";
import { createSummaries } from "../../src/modules/core/services/createSummaries.ts";
import { openCore } from "../support/openCore.ts";

const core = await openCore("publishing");
const { posts, projects, tasks, reports, testing, documents, teams } = core;
const { owner, developer, member, actor, task, bug, client } = core;
afterAll(core.close);

const text = { title: "First look", body: "Here is the new boss.", image: "" };
const jobs = async () => (await client.orm.platform.Job.all()).map(({ payload }) => payload);

test("nothing goes out until someone who may do so publishes it", async () => {
  const project = await core.addProject("POST");
  await expect(posts.write(member, project.id, "devlog", text)).rejects.toThrow("publish updates");
  const id = await posts.write(developer, project.id, "devlog", text);
  await expect(posts.find(member, id)).rejects.toThrow("publish updates");
  await expect(posts.publish(developer, id)).rejects.toThrow("has no channel for devlogs yet");
  expect(await posts.published(project.id, 5)).toEqual([]);

  await projects.setChannel(owner, project.id, "devlogs", "500");
  await client.orm.platform.Job.where(all()).deleteAll();
  const both = await Promise.allSettled([
    posts.publish(developer, id),
    posts.publish(developer, id),
  ]);
  expect(both.some(({ status }) => status === "fulfilled")).toBe(true);
  expect(await jobs()).toEqual([{ kind: "post", id }]);
  expect(await posts.published(project.id, 5)).toMatchObject([{ title: "First look" }]);
});

test("a release collects finished work once, and gives it back when the draft is deleted", async () => {
  const project = await core.addProject("REL");
  await projects.setChannel(owner, project.id, "releases", "500");
  const finish = async (title: string) => {
    const id = await tasks.create(developer, project.id, task(title), []);
    await tasks.setStatus(developer, id, "done");
    return id;
  };
  await finish("New boss");
  await tasks.create(developer, project.id, task("Not done yet"), []);
  const bugId = await reports.send(member, project.id, bug("Boss is stuck"));
  const key = await reports.makeTask(developer, bugId);
  await tasks.setStatus(developer, (await tasks.find(developer, key)).id, "done");

  const draft = await posts.draftRelease(developer, project.id, "2.0.0");
  // The task that came from the bug report isn't listed a second time.
  const notes = "### New and improved\n- New boss\n\n### Fixed\n- Boss is stuck";
  expect((await posts.find(developer, draft)).body).toBe(notes);
  const again = posts.draftRelease(developer, project.id, "2.0.0");
  await expect(again).rejects.toThrow("already exists");
  const nothing = posts.addFinishedWork(developer, draft);
  await expect(nothing).rejects.toThrow("Nothing new was finished");

  await posts.remove(developer, draft);
  expect(await tasks.find(developer, "REL-1")).toMatchObject({ releaseId: null });
  const second = await posts.draftRelease(developer, project.id, "2.0.0");
  expect((await posts.find(developer, second)).body).toBe(notes);
  await finish("New sword");
  await posts.addFinishedWork(developer, second);
  expect((await posts.find(developer, second)).body).toContain("- New sword");

  await posts.publish(developer, second);
  expect(await projects.find(member, "REL")).toMatchObject({ version: "2.0.0" });
  expect((await reports.find(member, bugId)).release).toMatchObject({ version: "2.0.0" });
  const next = await posts.draftRelease(developer, project.id, "2.0.1");
  expect((await posts.find(developer, next)).body).toBe("Nothing is written yet.");

  // It isn't fixed after all, so the next release fixes it again.
  await reports.reopen(developer, bugId);
  expect((await reports.find(member, bugId)).release).toBeNull();
  await reports.finish(developer, bugId);
  await posts.addFinishedWork(developer, next);
  expect((await posts.find(developer, next)).body).toContain("### Fixed\n- Boss is stuck");
});

test("testers answer once per test, and may change their mind until it closes", async () => {
  const project = await core.addProject("TEST");
  await projects.setChannel(owner, project.id, "testing", "500");
  await teams.setMember(owner, project.id, "tester", { role: "tester", title: null });
  const tester = actor("tester");
  const goals = { version: "2.1.0-beta", goals: "The new boss" };
  await expect(testing.start(tester, project.id, goals)).rejects.toThrow("publish updates");
  const id = await testing.start(developer, project.id, goals);

  const answer = { rating: 2, notes: "Too hard" };
  await expect(testing.respond(member, id, answer)).rejects.toThrow("give test feedback");
  await testing.respond(tester, id, answer);
  await testing.respond(tester, id, { rating: 5, notes: "I got better" });
  expect((await testing.findToManage(developer, id)).feedback).toMatchObject([
    { userId: "tester", rating: 5, notes: "I got better" },
  ]);
  await testing.close(developer, id);
  await expect(testing.respond(tester, id, answer)).rejects.toThrow("This test is closed.");
});

test("documents keep their earlier versions, and any of them can come back", async () => {
  const project = await core.addProject("DOC");
  await teams.setMember(owner, project.id, "tester", { role: "tester", title: null });
  const tester = actor("tester");
  const first = { title: "Balance", body: "Swords do 5% damage_bonus" };
  const id = await documents.create(developer, project.id, first);
  await documents.create(developer, null, { title: "Studio rules", body: "Be kind" });

  await expect(documents.find(member, id)).rejects.toThrow("read internal documents");
  await expect(documents.edit(tester, id, first)).rejects.toThrow("write internal documents");
  await documents.edit(developer, id, { title: "Balance", body: "Swords do more" });
  const [earlier] = await documents.history(tester, id);
  expect(earlier).toMatchObject(first);
  await documents.restore(developer, id, earlier?.id ?? "");
  expect(await documents.find(tester, id)).toMatchObject(first);
  expect(await documents.history(tester, id)).toHaveLength(2);
  await documents.edit(developer, id, first);
  expect(await documents.history(tester, id)).toHaveLength(2);
  for (let index = 0; index < 25; index += 1) {
    await documents.edit(developer, id, { title: "Balance", body: `Version ${index}` });
  }
  const history = await documents.history(tester, id);
  expect(history).toHaveLength(25);
  expect(history[0]).toMatchObject({ body: "Version 23" });
  await documents.edit(developer, id, first);

  const titles = async (words: string) =>
    (await documents.search(tester, words, 10)).map(({ title }) => title);
  expect(await titles("5%")).toEqual(["Balance"]);
  expect(await titles("%")).toEqual(["Balance"]);
  // Testers of one project don't see what is written for the whole studio.
  expect(await titles("")).toEqual(["Balance"]);
  expect(await documents.search(developer, "kind", 10)).toMatchObject([{ title: "Studio rules" }]);
});

test("the weekly summary counts the last seven days, and skips a quiet project", async () => {
  const summaries = createSummaries(client);
  const project = await core.addProject("WEEK");
  await projects.setChannel(owner, project.id, "tasks", "500");
  expect(await summaries.of(project.id, new Date())).toBeUndefined();

  const id = await tasks.create(developer, project.id, task("New boss"), ["dev"]);
  await tasks.setStatus(developer, id, "done");
  await reports.send(member, project.id, bug("Boss is stuck"));
  expect(await summaries.of(project.id, new Date())).toMatchObject({
    done: [{ title: "New boss" }],
    reports: { received: 1, fixed: 0 },
    openTasks: 0,
  });
  const nextMonth = new Date(Date.now() + 30 * 24 * 60 * 60_000);
  expect(await summaries.of(project.id, nextMonth)).toBeUndefined();
  expect(await summaries.places()).toContainEqual({ projectId: project.id, channelId: "500" });
});
