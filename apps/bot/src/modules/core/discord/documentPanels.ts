import { ButtonStyle, ContainerBuilder } from "discord.js";
import { form, textField } from "../../../platform/discord/form.ts";
import { button, picker, row, shorten, text } from "../../../platform/discord/panel.ts";
import type { Document, Documents } from "../services/createDocuments.ts";
import type { Project } from "../services/createProjects.ts";
import { ago, lines } from "./format.ts";

type Revision = Awaited<ReturnType<Documents["history"]>>[number];

const MAX_BODY = 3_500;

const placeOf = ({ project }: Pick<Document, "project">) => project?.name ?? "The whole studio";

export function documentPanel(document: Document, canWrite: boolean): ContainerBuilder {
  const { id, title, body, editorId, editedAt } = document;
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(`## ${title}\n${body}`),
    text(`-# ${placeOf(document)}, last changed by <@${editorId}> ${ago(editedAt)}`),
  );
  const history = button(`docs.history:${id}`, "Earlier versions");
  if (!canWrite) return panel.addActionRowComponents(row(history));
  return panel.addActionRowComponents(
    row(
      button(`docs.edit:${id}`, "Edit", ButtonStyle.Primary),
      history,
      button(`docs.askDelete:${id}`, "Delete", ButtonStyle.Danger),
    ),
  );
}

export function documentList(documents: readonly Document[], typed: string): ContainerBuilder {
  const heading = typed ? `## Documents with “${shorten(typed, 60)}”` : "## Latest documents";
  const entries = documents.map((document) => {
    const { title, editedAt } = document;
    return `- **${title}** · ${placeOf(document)}, changed ${ago(editedAt)}`;
  });
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(lines(heading, entries.join("\n") || "Nothing found. `/docs new` writes one.")),
  );
  if (documents.length === 0) return panel;
  const options = documents.map((document) => ({
    value: document.id,
    label: document.title,
    description: placeOf(document),
  }));
  return panel.addActionRowComponents(row(picker("docs.pick", "Open a document", options)));
}

export function historyPanel(document: Document, revisions: readonly Revision[]) {
  const back = button(`docs.open:${document.id}`, "Back to the document");
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(
      lines(
        `## ${document.title}: earlier versions`,
        revisions.length === 0 && "It hasn't been edited yet.",
        ...revisions
          .slice(0, 15)
          .map(({ createdAt, editorId }) => `- By <@${editorId}> ${ago(createdAt)}`),
      ),
    ),
  );
  if (revisions.length > 0) {
    const options = revisions.map(({ id, title, createdAt }) => ({
      value: id,
      label: `${createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC`,
      description: title,
    }));
    panel.addActionRowComponents(
      row(picker(`docs.version:${document.id}`, "Read an earlier version", options)),
    );
  }
  return panel.addActionRowComponents(row(back));
}

export function versionPanel(document: Document, revision: Revision, canWrite: boolean) {
  const { id, title, body, editorId, createdAt } = revision;
  const back = button(`docs.history:${document.id}`, "Back");
  const restore = button(`docs.restore:${document.id}:${id}`, "Bring this back");
  return new ContainerBuilder()
    .addTextDisplayComponents(
      text(`## ${title}\n${body}`),
      text(`-# An earlier version by <@${editorId}> ${ago(createdAt)}`),
    )
    .addActionRowComponents(canWrite ? row(restore, back) : row(back));
}

const fields = (document?: Document) => [
  textField("title", "Title", { max: 100, value: document?.title }),
  textField("body", "Text", { max: MAX_BODY, long: true, value: document?.body }),
];

export const newDocumentForm = (project?: Project) =>
  form(
    `docs.new${project ? `:${project.id}` : ""}`,
    project ? `New document for ${project.name}` : "New document",
    ...fields(),
  );

export const editDocumentForm = (document: Document) =>
  form(`docs.edit:${document.id}`, `Edit ${document.title}`, ...fields(document));
