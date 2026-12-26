import { ContainerBuilder } from "discord.js";
import { text } from "../../../platform/discord/panel.ts";
import { itemKey } from "../domain/itemKey.ts";
import { postKinds } from "../domain/labels.ts";
import type { Summary } from "../services/createSummaries.ts";
import { lines, people } from "./format.ts";

/** What a project's team gets to read every Monday. */
export function summaryPanel({ project, done, published, reports, openTasks }: Summary) {
  const finished = done.slice(0, 10).map(({ number, title, assignees }) => {
    const names = people(assignees.map(({ userId }) => userId));
    return `- ${itemKey(project, number)} ${title}${names ? `, ${names}` : ""}`;
  });
  const more = done.length - finished.length;
  const news = published.slice(0, 8).map(({ kind, title }) => `- ${postKinds[kind]}: ${title}`);
  return new ContainerBuilder().addTextDisplayComponents(
    text(
      lines(
        `## ${project.name}: last week`,
        finished.length > 0 && `**Finished tasks (${done.length})**`,
        finished.join("\n"),
        more > 0 && `- and ${more} more`,
        news.length > 0 && `**Published**\n${news.join("\n")}`,
        `**Reports:** ${reports.received} new, ${reports.fixed} done`,
        `**Still open:** ${openTasks} ${openTasks === 1 ? "task" : "tasks"}`,
      ),
    ),
  );
}
