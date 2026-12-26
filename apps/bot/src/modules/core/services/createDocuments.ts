import { or } from "@prisma/orm-postgres/orm-client";
import type { Actor } from "../../../platform/access/actor.ts";
import type { Permission } from "../../../platform/access/permissions.ts";
import { Refusal } from "../../../platform/access/refusal.ts";
import { isId, requireText } from "../domain/input.ts";
import type { Projects } from "./createProjects.ts";
import type { Dependencies } from "./dependencies.ts";

export interface DocumentInput {
  readonly title: string;
  readonly body: string;
}

export type Documents = ReturnType<typeof createDocuments>;
export type Document = Awaited<ReturnType<Documents["find"]>>;

/** As many as fit in the menu that opens them. */
const KEPT_REVISIONS = 25;

function check({ title, body }: DocumentInput) {
  return { title: requireText("The title", title), body: requireText("The text", body) };
}

/** Internal documentation, for the whole studio or for one project. */
export function createDocuments(dependencies: Dependencies, projects: Projects) {
  const { client, access, audit } = dependencies;

  async function find(actor: Actor, id: string, permission: Permission = "docs.read") {
    const document = isId(id)
      ? await client.orm.core.Document.include("project").first({ id })
      : null;
    if (document?.serverId !== actor.serverId) {
      throw new Refusal("I can't find that document. Pick one from the list while you type.");
    }
    await access.demand(actor, permission, document.projectId ?? undefined);
    return document;
  }

  async function edit(actor: Actor, id: string, input: DocumentInput): Promise<void> {
    const document = await find(actor, id, "docs.write");
    const values = check(input);
    const { title, body, editorId, editedAt } = document;
    if (values.title === title && values.body === body) return;
    await audit.change(actor, async (tx, record) => {
      await tx.orm.core.DocumentRevision.create({
        documentId: document.id,
        title,
        body,
        editorId,
        createdAt: editedAt,
      });
      const old = await tx.orm.core.DocumentRevision.where({ documentId: document.id })
        .orderBy((revision) => revision.createdAt.desc())
        .offset(KEPT_REVISIONS)
        .select("id")
        .all();
      const oldIds = old.map((revision) => revision.id);
      if (oldIds.length > 0) {
        await tx.orm.core.DocumentRevision.where((revision) => revision.id.in(oldIds)).deleteAll();
      }
      await tx.orm.core.Document.where({ id: document.id }).updateFirst({
        ...values,
        editorId: actor.userId,
        editedAt: new Date(),
      });
      const summary = `edited the document ${values.title}`;
      record({ action: "document.edit", summary, before: title, after: values.title, quiet: true });
    });
  }

  return {
    find,
    edit,

    async create(actor: Actor, projectId: string | null, input: DocumentInput): Promise<string> {
      const project = projectId ? await projects.findOpen(actor, projectId) : undefined;
      await access.demand(actor, "docs.write", project?.id);
      const values = check(input);
      return audit.change(actor, async (tx, record) => {
        const { serverId, userId: editorId } = actor;
        const key = { serverId, projectId: project?.id ?? null, editorId };
        const document = await tx.orm.core.Document.create({ ...key, ...values });
        const summary = `wrote the document ${values.title}`;
        record({
          action: "document.create",
          summary,
          before: null,
          after: values.title,
          quiet: true,
        });
        return document.id;
      });
    },

    async remove(actor: Actor, id: string): Promise<void> {
      const document = await find(actor, id, "docs.write");
      await audit.change(actor, async (tx, record) => {
        await tx.orm.core.Document.where({ id: document.id }).deleteFirst();
        const { title, body } = document;
        record({
          action: "document.delete",
          summary: `deleted the document ${title}`,
          before: { title, body },
          after: null,
        });
      });
    },

    /** Documents with these words in their title or text. Without words, the latest ones. */
    async search(actor: Actor, typed: string, limit: number) {
      const words = `%${typed.trim().replace(/[\\%_]/g, "\\$&")}%`;
      const [documents, decide] = await Promise.all([
        client.orm.core.Document.where({ serverId: actor.serverId })
          .where((document) => or(document.title.ilike(words), document.body.ilike(words)))
          .include("project")
          .orderBy((document) => document.editedAt.desc())
          .limit(200)
          .all(),
        access.decider(actor),
      ]);
      return documents
        .filter(({ projectId }) => decide("docs.read", projectId ?? undefined).allowed)
        .slice(0, limit);
    },

    /** Earlier versions, newest first. */
    async history(actor: Actor, id: string) {
      const document = await find(actor, id);
      return client.orm.core.DocumentRevision.where({ documentId: document.id })
        .orderBy((revision) => revision.createdAt.desc())
        .all();
    },

    /** Brings back an earlier version. What it replaces is kept as well. */
    async restore(actor: Actor, id: string, revisionId: string): Promise<void> {
      const { id: documentId } = await find(actor, id, "docs.write");
      const key = { id: revisionId, documentId };
      const revision = await client.orm.core.DocumentRevision.first(key);
      if (!revision) throw new Refusal("That version doesn't exist anymore.");
      await edit(actor, documentId, revision);
    },
  };
}
