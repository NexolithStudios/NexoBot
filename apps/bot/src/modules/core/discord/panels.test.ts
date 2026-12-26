import { ComponentType, type ContainerBuilder, type ModalBuilder } from "discord.js";
import { expect, test } from "vitest";
import type { Document } from "../services/createDocuments.ts";
import type { Milestone } from "../services/createMilestones.ts";
import { MAX_BODY, type Post } from "../services/createPosts.ts";
import type { Project } from "../services/createProjects.ts";
import type { Report } from "../services/createReports.ts";
import { MAX_ASSIGNEES, type Task } from "../services/createTasks.ts";
import type { TestSession } from "../services/createTesting.ts";
import * as documentPanels from "./documentPanels.ts";
import { link } from "./format.ts";
import * as postPanels from "./postPanels.ts";
import * as projectPanels from "./projectPanels.ts";
import * as reportPanels from "./reportPanels.ts";
import { introduction, studioForm, studioPanel } from "./studioPanels.ts";
import { summaryPanel } from "./summaryPanel.ts";
import * as taskPanels from "./taskPanels.ts";
import * as testingPanels from "./testingPanels.ts";

/** The longest text that a field of this form takes. */
function fill(form: ModalBuilder): (field: string) => string {
  const rooms = new Map(
    form.toJSON().components.flatMap((part) => {
      if (part.type !== ComponentType.Label) return [];
      const { component } = part;
      return component.type === ComponentType.TextInput
        ? [[component.custom_id, component.max_length ?? 0]]
        : [];
    }),
  );
  return (field) => {
    const room = rooms.get(field);
    if (!room) throw new Error(`There is no field "${field}"`);
    return "x".repeat(room);
  };
}

interface Part {
  readonly content?: string;
  readonly components?: readonly Part[];
}

/** Discord allows 4,000 characters and 40 parts in one message. */
function expectToFit(panel: ContainerBuilder) {
  let characters = 0;
  let parts = 0;
  const visit = ({ content = "", components = [] }: Part) => {
    characters += content.length;
    parts += 1;
    components.forEach(visit);
  };
  visit(panel.toJSON() as Part);
  expect(characters).toBeLessThanOrEqual(4_000);
  expect(parts).toBeLessThanOrEqual(40);
}

const many = <Item>(count: number, item: Item) => Array.from({ length: count }, () => item);

const id = "01a0f381-159c-761e-bec4-7ede5b99b9ca";
const userId = "1".repeat(20);
const now = new Date();
/** Short addresses without a label take up the most room compared to what was typed. */
const links = (room: number) => many(Math.floor(room / 11), "http://a.b").join("\n");

const typed = fill(projectPanels.projectForm());
const project = {
  id,
  serverId: "1",
  name: typed("name"),
  code: typed("code"),
  about: typed("about"),
  links: links(typed("links").length),
  version: typed("version"),
  status: "development",
  announced: false,
  pingRoleId: userId,
  lastNumber: 0,
  archivedAt: now,
  createdAt: now,
} satisfies Project;

const milestone = {
  ...{ id, projectId: id, createdAt: now, closedAt: null, dueOn: "2027-01-31" },
  title: fill(projectPanels.milestoneForm(project))("title"),
  done: 1_000,
  total: 2_000,
} satisfies Milestone;

const people = many(MAX_ASSIGNEES, { id, taskId: id, userId });
const newTask = fill(taskPanels.newTaskForm(project, [], ""));
const task = {
  ...{ id, project, milestone, assignees: people, priority: "normal", status: "todo" },
  ...{ number: 99_999, title: newTask("title"), details: newTask("details"), dueOn: "2027-01-31" },
  ...{ createdById: userId, createdAt: now, closedAt: null },
  report: { number: 99_999 },
  release: { version: project.version },
} as unknown as Task;

const newReport = fill(reportPanels.reportForm(project, "bug"));
const report = {
  ...{ id, project, kind: "bug", status: "declined", severity: "crash", number: 99_999 },
  ...{ title: newReport("title"), details: newReport("details"), version: newReport("version") },
  evidence: `https://${newReport("evidence")}`,
  answer: fill(reportPanels.declineForm({ id, project, number: 1 } as Report))("reason"),
  ...{ reporterId: userId, createdAt: now, closedAt: null, votes: many(500, { userId }) },
  tasks: [{ id, number: 99_999, status: "todo" }],
  release: { version: project.version, publishedAt: now },
} as unknown as Report;

test("a project fits in one message, however much there is to say", () => {
  const member = { id, projectId: id, userId, role: "developer", joinedAt: now } as const;
  const title = fill(projectPanels.memberForm(project))("title");
  const members = many(100, { ...member, title });
  const milestones = many(100, milestone);
  const view = { members, milestones, canManage: true };

  expectToFit(projectPanels.projectPanel(project, view));
  expectToFit(projectPanels.teamPanel(project, members));
  expectToFit(projectPanels.milestonesPanel(project, milestones));
  expectToFit(projectPanels.channelsPanel(project, new Map()));
});

test("the whole studio fits in one message", () => {
  const values = fill(studioForm(null, "Nexolith"));
  const studio = {
    ...{ serverId: "1", name: values("name"), about: values("about") },
    links: links(values("links").length),
  };
  const overview = many(30, { project, openTasks: 10_000, waiting: 10_000, milestone });
  const post = { id, title: "x".repeat(100), project } as unknown as Post;
  const lists = { waiting: many(100, report), drafts: many(100, post) };
  expectToFit(studioPanel({ studio, overview, ...lists, canEdit: true }, "Nexolith"));

  const view = { introduction: introduction(studio, "Nexolith"), canCreate: true };
  expectToFit(projectPanels.projectList(many(30, project), view));

  const reports = { received: 1_000, fixed: 1_000 };
  const published = many(100, { ...post, kind: "announcement" as const });
  const week = { project, done: many(100, task), published, reports, openTasks: 1_000 };
  expectToFit(summaryPanel(week));
});

test("cards and lists fit in one message", () => {
  expectToFit(taskPanels.taskCard(task));
  const view = {
    title: `Your open tasks: ${project.name}`,
    page: 1,
    pageId: (page: number) => `${page}`,
  };
  expectToFit(taskPanels.taskList(many(100, task), view));
  expectToFit(reportPanels.reportCard(report));

  const goals = fill(testingPanels.sessionForm(project, ""))("goals");
  const answers = many(100, { userId, rating: 5, notes: "x".repeat(1_500) });
  const session = {
    ...{ id, project, version: project.version, goals, authorId: userId, createdAt: now },
    ...{ closedAt: null, feedback: answers },
  } as unknown as TestSession;
  expectToFit(testingPanels.sessionCard(session));
  expectToFit(testingPanels.resultsPanel(session));
});

test("posts and documents fit in one message", () => {
  const values = fill(postPanels.newPostForm(project, "announcement"));
  expect(values("body")).toHaveLength(MAX_BODY);
  const post = {
    ...{ id, project, kind: "announcement", title: values("title"), body: values("body") },
    ...{ image: "https://a.example/image.png", authorId: userId, publishedAt: now },
  } as unknown as Post;
  expectToFit(postPanels.postPanel(post));
  expectToFit(postPanels.publicPost(post, userId));

  const written = fill(documentPanels.newDocumentForm(project));
  const [title, body] = [written("title"), written("body")];
  const document = {
    id,
    project,
    title,
    body,
    editorId: userId,
    editedAt: now,
  } as unknown as Document;
  const revision = { id, documentId: id, title, body, editorId: userId, createdAt: now };
  expectToFit(documentPanels.documentPanel(document, true));
  expectToFit(documentPanels.documentList(many(15, document), "x".repeat(100)));
  expectToFit(documentPanels.historyPanel(document, many(25, revision)));
  expectToFit(documentPanels.versionPanel(document, revision, true));
});

test("an address can't end its link too early", () => {
  expect(link("Open", "https://a.example/Boss_(big one)")).toBe(
    "[Open](https://a.example/Boss_%28big%20one%29)",
  );
});
