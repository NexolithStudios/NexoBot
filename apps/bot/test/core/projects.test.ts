import { afterAll, expect, test } from "vitest";
import { openCore } from "../support/openCore.ts";

const core = await openCore("projects");
const { projects, teams, milestones, tasks, access, owner, developer, member, actor } = core;
afterAll(core.close);

const input = { name: "Secret Mod", code: "sm", about: "Shh", links: "", version: "" };

test("only the team sees a project until it is announced", async () => {
  const { id, code } = await projects.create(owner, input);
  expect(code).toBe("SM");
  await expect(projects.find(member, "SM")).rejects.toThrow("I can't find that project.");
  expect((await projects.find(developer, "sm")).id).toBe(id);

  await teams.setMember(owner, id, "member", { role: "tester", title: null });
  expect((await projects.find(member, "secret mod")).id).toBe(id);
  await teams.removeMember(owner, id, "member");
  await projects.setAnnounced(owner, id, true);
  expect(await projects.list(member)).toMatchObject([{ id }]);

  const stranger = { ...member, serverId: "another server" };
  await expect(projects.find(stranger, id)).rejects.toThrow("I can't find that project.");
});

test("a name or a short code can't be used twice, but a project may keep its own", async () => {
  const project = await core.addProject("ONE");
  const same = { ...input, name: "project one", code: "TWO" };
  await expect(projects.create(owner, same)).rejects.toThrow("already is a project called");
  const taken = { ...input, name: "Another", code: "one" };
  await expect(projects.create(owner, taken)).rejects.toThrow("already uses the short code ONE");

  await projects.edit(owner, project.id, { ...input, name: "Project ONE", code: "ONE" });
  expect(await projects.find(owner, "ONE")).toMatchObject({ about: "Shh", version: null });
});

test("a lead manages their own project and no other", async () => {
  const [mine, other] = [await core.addProject("MINE"), await core.addProject("OTHR")];
  const lead = actor("lead");
  await teams.setMember(owner, mine.id, "lead", { role: "lead", title: "Founder" });

  await projects.setStatus(lead, mine.id, "released");
  await teams.setMember(lead, mine.id, "friend", { role: "developer", title: null });
  await projects.setChannel(lead, mine.id, "tasks", "500");
  expect(await projects.channels(mine.id)).toEqual(new Map([["tasks", "500"]]));

  const refused = "You don't have permission to manage projects.";
  await expect(projects.setStatus(lead, other.id, "released")).rejects.toThrow(refused);
  await expect(projects.create(lead, { ...input, code: "NEW" })).rejects.toThrow(refused);
  await expect(projects.setStatus(actor("friend"), mine.id, "paused")).rejects.toThrow(refused);
  expect(await access.can(actor("friend"), "tasks.manage", mine.id)).toBe(true);
  expect(await access.can(actor("friend"), "tasks.manage", other.id)).toBe(false);
});

test("nobody can put someone on a team with more rights than they have themselves", async () => {
  const project = await core.addProject("LIM");
  const helper = actor("helper");
  const subject = { subjectType: "member", subjectId: "helper" } as const;
  await core.editor.setOverride(owner, subject, "projects.manage", true, project);

  await projects.setStatus(helper, project.id, "testing");
  const promotion = teams.setMember(helper, project.id, "helper", { role: "lead", title: null });
  await expect(promotion).rejects.toThrow("You don't have permission to see tasks");
  expect(await teams.members(project.id)).toEqual([]);
});

test("changing what someone does keeps their place on the team", async () => {
  const project = await core.addProject("TEAM");
  for (const name of ["first", "second"]) {
    await teams.setMember(owner, project.id, name, { role: "tester", title: null });
  }
  await teams.setMember(owner, project.id, "first", { role: "developer", title: "3D artist" });
  expect(await teams.members(project.id)).toMatchObject([
    { userId: "first", role: "developer", title: "3D artist" },
    { userId: "second", role: "tester" },
  ]);
});

test("an archived project leaves the list and takes in nothing new", async () => {
  const project = await core.addProject("OLD");
  await projects.setArchived(owner, project.id, true);

  expect((await projects.list(owner)).map(({ code }) => code)).not.toContain("OLD");
  await expect(tasks.create(owner, project.id, core.task("Late"), [])).rejects.toThrow("archived");
  await projects.setArchived(owner, project.id, false);
  await tasks.create(owner, project.id, core.task("In time"), []);
});

test("a milestone counts its tasks, without the dropped ones", async () => {
  const project = await core.addProject("GOAL");
  const goal = { title: "Boss update", dueOn: "2027-01-31", closed: false };
  await milestones.save(owner, project.id, goal);
  await expect(milestones.save(owner, project.id, goal)).rejects.toThrow("already is a milestone");
  const [milestone] = await milestones.list(project.id);
  const inGoal = { milestoneId: milestone?.id ?? "" };

  const ids = [];
  for (const title of ["one", "two", "three"]) {
    ids.push(await tasks.create(owner, project.id, core.task(title, inGoal), []));
  }
  await tasks.setStatus(owner, ids[0] ?? "", "done");
  await tasks.setStatus(owner, ids[1] ?? "", "dropped");
  expect(await milestones.list(project.id)).toMatchObject([
    { title: "Boss update", dueOn: "2027-01-31", done: 1, total: 2 },
  ]);

  await milestones.remove(owner, project.id, inGoal.milestoneId);
  expect(await milestones.list(project.id)).toEqual([]);
  expect(await tasks.find(owner, "GOAL-3")).toMatchObject({ title: "three", milestone: null });
});

test("a task can't use a milestone of another project, and a date has to exist", async () => {
  const [project, other] = [await core.addProject("HERE"), await core.addProject("ELSE")];
  const goal = { title: "Boss update", dueOn: "", closed: false };
  await milestones.save(owner, project.id, goal);
  const inGoal = { milestoneId: (await milestones.list(project.id))[0]?.id ?? "" };
  const wrong = tasks.create(owner, other.id, core.task("lost", inGoal), []);
  await expect(wrong).rejects.toThrow("That milestone belongs to another project.");
  const tomorrow = { ...goal, title: "Later", dueOn: "tomorrow" };
  await expect(milestones.save(owner, project.id, tomorrow)).rejects.toThrow("2027-01-31");
});
