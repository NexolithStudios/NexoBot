import { ButtonStyle, ContainerBuilder } from "discord.js";
import { form, pickField, textField } from "../../../platform/discord/form.ts";
import { button, row, shorten, text } from "../../../platform/discord/panel.ts";
import type { Project } from "../services/createProjects.ts";
import type { TestSession } from "../services/createTesting.ts";
import { ago, lines } from "./format.ts";

const RATINGS = [
  { value: "5", label: "5: works great" },
  { value: "4", label: "4: good, with small problems" },
  { value: "3", label: "3: playable, but it needs work" },
  { value: "2", label: "2: bad" },
  { value: "1", label: "1: not playable" },
];

function describeAnswers({ feedback }: TestSession): string {
  const count = feedback.length;
  if (count === 0) return "No feedback yet";
  const average = feedback.reduce((sum, { rating }) => sum + rating, 0) / count;
  return `${count} ${count === 1 ? "answer" : "answers"}, ${average.toFixed(1)} of 5 on average`;
}

const titleOf = ({ project, version }: TestSession) => `Test of ${project.name} ${version}`;

/** The post in the testing channel. */
export function sessionCard(session: TestSession): ContainerBuilder {
  const { id, goals, authorId, closedAt, createdAt } = session;
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(
      lines(
        `## ${titleOf(session)}`,
        goals,
        "",
        `**${closedAt ? "Closed" : "Open"}:** ${describeAnswers(session)}`,
        `-# Started by <@${authorId}> ${ago(createdAt)}`,
      ),
    ),
  );
  if (closedAt) return panel;
  return panel.addActionRowComponents(
    row(button(`testing.respond:${id}`, "Give feedback", ButtonStyle.Primary)),
  );
}

/** What the testers said. Only for people who run tests. */
export function resultsPanel(session: TestSession): ContainerBuilder {
  const entries = session.feedback
    .slice(-12)
    .map(({ userId, rating, notes }) => `**${rating} of 5** <@${userId}>\n${shorten(notes, 250)}`);
  const hidden = session.feedback.length - entries.length;
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(
      lines(
        `## ${titleOf(session)}: results`,
        describeAnswers(session),
        "",
        entries.join("\n\n"),
        hidden > 0 && `-# These are the latest ${entries.length}. ${hidden} are older.`,
      ),
    ),
  );
  if (session.closedAt) return panel;
  return panel.addActionRowComponents(row(button(`testing.close:${session.id}`, "Close the test")));
}

export const sessionForm = (project: Project, version: string) =>
  form(
    `testing.start:${project.id}`,
    `Test of ${project.name}`,
    textField("version", "Version", { max: 30, value: version }),
    textField("goals", "What should people look at?", { max: 2_000, long: true }),
  );

export const feedbackForm = (session: TestSession) =>
  form(
    `testing.respond:${session.id}`,
    titleOf(session),
    pickField("rating", "How is it?", RATINGS),
    textField("notes", "What did you notice?", { max: 1_500, long: true }),
  );
