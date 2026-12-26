import { afterAll, expect, test } from "vitest";
import { openCore } from "../support/openCore.ts";

const core = await openCore("work");
const { tasks, reports, teams, owner, developer, member, actor, task, bug } = core;
const project = await core.addProject("FC");
afterAll(core.close);

test("tasks and reports created at the same time all get their own number", async () => {
  const twins = await core.addProject("TWIN");
  await Promise.all(
    Array.from({ length: 10 }, (_, index) => [
      tasks.create(owner, twins.id, task(`Task ${index}`), []),
      reports.send(owner, twins.id, bug(`Bug ${index}`)),
    ]).flat(),
  );
  const { Task, Report } = core.client.orm.core;
  const all = [
    ...(await Task.where({ projectId: twins.id }).all()),
    ...(await Report.where({ projectId: twins.id }).all()),
  ];
  const numbers = all.map(({ number }) => number).sort((a, b) => a - b);
  expect(numbers).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
});

test("tasks are for the team, and whoever has one may finish it", async () => {
  const tester = actor("tester");
  await teams.setMember(owner, project.id, "tester", { role: "tester", title: null });
  const id = await tasks.create(developer, project.id, task("Try the boss"), ["tester"]);

  await expect(tasks.find(member, id)).rejects.toThrow("see tasks and unannounced projects");
  await expect(tasks.edit(tester, id, task("Mine now"))).rejects.toThrow("manage tasks");
  await tasks.setStatus(tester, id, "done");
  expect(await tasks.find(tester, "fc-1")).toMatchObject({ status: "done", title: "Try the boss" });

  const other = await tasks.create(developer, project.id, task("Not yours"), []);
  await expect(tasks.setStatus(tester, other, "done")).rejects.toThrow("manage tasks");
});

test("a task has room for five people", async () => {
  const id = await tasks.create(developer, project.id, task("Big one"), ["a", "b", "c", "d"]);
  await tasks.assign(developer, id, "e");
  await tasks.assign(developer, id, "e");
  await expect(tasks.assign(developer, id, "f")).rejects.toThrow("up to 5 people");
  expect((await tasks.find(developer, id)).assignees).toHaveLength(5);
});

test("urgent work comes first, then what is due", async () => {
  const list = await core.addProject("LIST");
  const add = (title: string, more = {}) => tasks.create(owner, list.id, task(title, more), []);
  await add("whenever");
  await add("later", { dueOn: "2027-03-01" });
  await add("soon", { dueOn: "2027-02-01" });
  await add("now", { priority: "urgent" });
  const taken = await add("taken", { priority: "low" });
  await tasks.take(developer, taken);

  const open = await tasks.open(developer, { projectId: list.id });
  expect(open.map(({ title }) => title)).toEqual(["now", "soon", "later", "whenever", "taken"]);
  const mine = await tasks.open(developer, { projectId: list.id, userId: "dev" });
  expect(mine).toMatchObject([{ title: "taken", status: "doing" }]);
  await expect(tasks.open(member, {})).rejects.toThrow("You don't have permission to see tasks");
  await expect(tasks.open(member, { projectId: list.id })).rejects.toThrow("see tasks");
  const stranger = { ...developer, serverId: "another server", ownsServer: true };
  await expect(tasks.open(stranger, { projectId: list.id })).rejects.toThrow("can't find that");
});

test("a report goes from the member to a task to fixed", async () => {
  const id = await reports.send(member, project.id, bug("Boss is stuck", { severity: "major" }));
  await expect(reports.accept(member, id)).rejects.toThrow("answer reports");

  const [key, again] = await Promise.all([
    reports.makeTask(developer, id),
    reports.makeTask(developer, id),
  ]);
  expect(again).toBe(key);
  const linked = await tasks.find(developer, key);
  expect(linked).toMatchObject({ title: "Boss is stuck", priority: "high" });
  expect(await reports.find(member, id)).toMatchObject({ status: "accepted" });

  await tasks.setStatus(developer, linked.id, "done");
  expect(await reports.find(member, id)).toMatchObject({ status: "done" });
  await tasks.setStatus(developer, linked.id, "todo");
  expect(await reports.find(member, id)).toMatchObject({ status: "accepted", closedAt: null });
});

test("whatever happens to a report also happens to its task", async () => {
  const id = await reports.send(member, project.id, bug("Chest is empty"));
  const key = await reports.makeTask(developer, id);
  const statusOf = async () => (await tasks.find(developer, key)).status;

  await reports.decline(developer, id, "That's on purpose.");
  expect(await statusOf()).toBe("dropped");
  await reports.reopen(developer, id);
  expect(await statusOf()).toBe("todo");
  expect(await reports.find(member, id)).toMatchObject({ status: "accepted", answer: null });
  await reports.finish(developer, id);
  expect(await statusOf()).toBe("done");

  // Why something is declined is for people to say, so a dropped task leaves the report open.
  await reports.reopen(developer, id);
  await tasks.setStatus(developer, key, "dropped");
  expect(await reports.find(member, id)).toMatchObject({ status: "accepted" });
});

test("votes can be taken back, and a duplicate passes its reporter's vote on", async () => {
  const first = await reports.send(developer, project.id, bug("Crash on start"));
  await Promise.all([reports.vote(member, first), reports.vote(member, first)]);
  expect((await reports.find(member, first)).votes).toEqual([]);

  const second = await reports.send(actor("late"), project.id, bug("It crashes"));
  const { number } = await reports.find(member, first);
  await expect(reports.markDuplicate(developer, second, `FC-${number + 1}`)).rejects.toThrow(
    "can't be a duplicate of itself",
  );
  await reports.markDuplicate(developer, second, `fc-${number}`);
  expect(await reports.find(member, second)).toMatchObject({
    status: "duplicate",
    answer: `Already reported as FC-${number}.`,
  });
  expect((await reports.find(member, first)).votes).toEqual([{ userId: "late" }]);
  await expect(reports.vote(member, second)).rejects.toThrow("already closed");
});

test("members can't flood the team with reports, but the team itself isn't limited", async () => {
  const eager = actor("eager");
  for (let index = 0; index < 5; index += 1) {
    await reports.send(eager, project.id, bug(`Bug ${index}`));
    await reports.send(developer, project.id, bug(`Bug ${index}`));
  }
  const sixth = reports.send(eager, project.id, bug("One more"));
  await expect(sixth).rejects.toThrow("You sent 5 reports in the last hour.");
  await reports.send(developer, project.id, bug("One more"));
});

test("the studio panel shows what is waiting", async () => {
  const helper = actor("helper");
  await teams.setMember(owner, project.id, "helper", { role: "tester", title: null });
  const own = await core.studio.view(helper);
  expect(own.overview.map((entry) => entry.project.code)).toEqual(["FC"]);

  const view = await core.studio.view(developer);
  const entry = view.overview.find(({ project: { code } }) => code === "FC");
  expect(entry?.waiting).toBe(view.waiting.filter((r) => r.project.code === "FC").length);
  expect(view.waiting.length).toBeGreaterThan(0);
  expect(view.canEdit).toBe(false);
  await expect(core.studio.view(member)).rejects.toThrow("You don't have permission");

  await core.studio.edit(owner, { name: "Nexolith", about: "", links: "" });
  await core.studio.edit(owner, { name: "Nexolith Studios", about: "Mods", links: "" });
  expect((await core.studio.view(developer)).studio).toMatchObject({ name: "Nexolith Studios" });
});
