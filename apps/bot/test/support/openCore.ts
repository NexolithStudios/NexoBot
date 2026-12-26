import type { Actor } from "../../src/platform/access/actor.ts";
import { createAccess } from "../../src/platform/access/createAccess.ts";
import { createAccessEditor } from "../../src/platform/access/createAccessEditor.ts";
import { createAuditLog } from "../../src/platform/audit/createAuditLog.ts";
import { createJobQueue } from "../../src/platform/jobs/createJobQueue.ts";
import { createDocuments } from "../../src/modules/core/services/createDocuments.ts";
import { createMilestones } from "../../src/modules/core/services/createMilestones.ts";
import { createPosts } from "../../src/modules/core/services/createPosts.ts";
import { createProjects } from "../../src/modules/core/services/createProjects.ts";
import { createReports, type ReportInput } from "../../src/modules/core/services/createReports.ts";
import { createStudio } from "../../src/modules/core/services/createStudio.ts";
import { createTasks, type TaskInput } from "../../src/modules/core/services/createTasks.ts";
import { createTeams } from "../../src/modules/core/services/createTeams.ts";
import { createTesting } from "../../src/modules/core/services/createTesting.ts";
import { createFindTeamRoles } from "../../src/modules/core/services/findTeamRoles.ts";
import { openDatabase } from "./openDatabase.ts";

let servers = 0;

/** All services of Core in a server of their own, with an owner, a developer and a member. */
export async function openCore(name: string) {
  const { client, close } = openDatabase();
  const queue = createJobQueue(client);
  const audit = createAuditLog(client, queue);
  const access = createAccess(client, createFindTeamRoles(client));
  const editor = createAccessEditor(access, audit);
  const dependencies = { client, queue, audit, access };

  const projects = createProjects(dependencies);
  const milestones = createMilestones(dependencies, projects);
  const tasks = createTasks(dependencies, projects);
  const reports = createReports(dependencies, projects, tasks);
  const posts = createPosts(dependencies, projects);
  const studio = createStudio(dependencies, { projects, milestones, tasks, reports, posts });

  servers += 1;
  const serverId = `${name} ${servers}`;
  const actor = (userId: string, ...roleIds: string[]): Actor => {
    return { serverId, userId, roleIds, ownsServer: userId === "owner" };
  };
  const owner = actor("owner");
  await editor.setRoles(owner, "developer", ["devs"]);

  /** Adds a project that everyone can see. */
  async function addProject(code: string) {
    const input = { name: `Project ${code}`, code, about: "A mod", links: "", version: "1.0.0" };
    const project = await projects.create(owner, input);
    await projects.setAnnounced(owner, project.id, true);
    return project;
  }

  const task = (title: string, more: Partial<TaskInput> = {}): TaskInput => {
    return { title, details: "", priority: "normal", milestoneId: null, dueOn: "", ...more };
  };
  const bug = (title: string, more: Partial<ReportInput> = {}): ReportInput => {
    const details = "It happens every time.";
    const input = { kind: "bug", severity: "minor", version: "", evidence: "" } as const;
    return { ...input, title, details, ...more };
  };

  return {
    ...{ client, close, audit, access, editor, serverId, actor, owner, addProject, task, bug },
    ...{ projects, milestones, tasks, reports, posts, studio },
    developer: actor("dev", "devs"),
    member: actor("member"),
    teams: createTeams(dependencies, projects),
    testing: createTesting(dependencies, projects),
    documents: createDocuments(dependencies, projects),
  };
}
