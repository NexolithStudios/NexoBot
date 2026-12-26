import type { Access } from "../../platform/access/createAccess.ts";
import type { AuditLog } from "../../platform/audit/createAuditLog.ts";
import type { DatabaseClient } from "../../platform/database/createDatabase.ts";
import { createMessageLinks } from "../../platform/discord/createMessageLinks.ts";
import type { Publisher } from "../../platform/discord/createPublisher.ts";
import type { Feature } from "../../platform/discord/feature.ts";
import type { JobQueue } from "../../platform/jobs/createJobQueue.ts";
import type { JobWorker } from "../../platform/jobs/createJobWorker.ts";
import { createDocumentsFeature } from "./discord/createDocumentsFeature.ts";
import { createPostsFeature } from "./discord/createPostsFeature.ts";
import { createProjectsFeature } from "./discord/createProjectsFeature.ts";
import { createReportsFeature } from "./discord/createReportsFeature.ts";
import { createStudioFeature } from "./discord/createStudioFeature.ts";
import { createTasksFeature } from "./discord/createTasksFeature.ts";
import { createTestingFeature } from "./discord/createTestingFeature.ts";
import { registerCoreJobs } from "./discord/registerCoreJobs.ts";
import { createDocuments } from "./services/createDocuments.ts";
import { createMilestones } from "./services/createMilestones.ts";
import { createPosts } from "./services/createPosts.ts";
import { createProjects } from "./services/createProjects.ts";
import { createReports } from "./services/createReports.ts";
import { createStudio } from "./services/createStudio.ts";
import { createTasks } from "./services/createTasks.ts";
import { createTeams } from "./services/createTeams.ts";
import { createTesting } from "./services/createTesting.ts";

export { ago, facts, lines, link } from "./discord/format.ts";
export { choice, command, optionalProjectOption, projectOption } from "./discord/options.ts";
export { createFindTeamRoles } from "./services/findTeamRoles.ts";

export interface CoreOptions {
  readonly client: DatabaseClient;
  readonly queue: JobQueue;
  readonly worker: JobWorker;
  readonly publisher: Publisher;
  readonly access: Access;
  readonly audit: AuditLog;
}

export type Core = ReturnType<typeof createCore>;

/** Everything about the studio's own work: projects, tasks, reports, updates, tests, documents. */
export function createCore(options: CoreOptions) {
  const { client, queue, worker, publisher, access } = options;

  const projects = createProjects(options);
  const teams = createTeams(options, projects);
  const milestones = createMilestones(options, projects);
  const tasks = createTasks(options, projects);
  const reports = createReports(options, projects, tasks);
  const posts = createPosts(options, projects);
  const testing = createTesting(options, projects);
  const documents = createDocuments(options, projects);
  const studio = createStudio(options, { projects, milestones, tasks, reports, posts });

  registerCoreJobs({
    ...{ client, queue, worker, publisher },
    ...{ projects, tasks, reports, posts, testing },
  });

  const linksTo = createMessageLinks(client);
  const features: Feature[] = [
    createProjectsFeature({ access, projects, teams, milestones, posts, studio, linksTo }),
    createStudioFeature({ access, studio }),
    createTasksFeature({ access, projects, milestones, tasks }),
    createReportsFeature({ access, projects, reports }),
    createPostsFeature({ access, projects, posts }),
    createTestingFeature({ access, projects, testing }),
    createDocumentsFeature({ access, projects, documents }),
  ];
  return { features, projects: projects.directory };
}
