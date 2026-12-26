import type { ModalSubmitInteraction } from "discord.js";
import type { Actor } from "../../../platform/access/actor.ts";
import type { Access } from "../../../platform/access/createAccess.ts";
import { Refusal } from "../../../platform/access/refusal.ts";
import { actorOf } from "../../../platform/discord/actorOf.ts";
import { answer, save } from "../../../platform/discord/answer.ts";
import type { Feature } from "../../../platform/discord/feature.ts";
import type { Documents } from "../services/createDocuments.ts";
import type { Projects } from "../services/createProjects.ts";
import { confirmPanel } from "./confirmPanel.ts";
import * as panels from "./documentPanels.ts";
import { choice, command, optionalProjectOption, suggestProjects } from "./options.ts";

interface Services {
  readonly access: Access;
  readonly projects: Projects;
  readonly documents: Documents;
}

const LISTED = 15;

const readDocument = ({ fields }: ModalSubmitInteraction<"cached">) => ({
  title: fields.getTextInputValue("title"),
  body: fields.getTextInputValue("body"),
});

export function createDocumentsFeature({ access, projects, documents }: Services): Feature {
  const canWrite = (actor: Actor, projectId: string | null) =>
    access.can(actor, "docs.write", projectId ?? undefined);

  async function open(actor: Actor, id: string) {
    const document = await documents.find(actor, id);
    return panels.documentPanel(document, await canWrite(actor, document.projectId));
  }

  const history = async (actor: Actor, id: string) =>
    panels.historyPanel(await documents.find(actor, id), await documents.history(actor, id));

  const data = command("docs", "team", "Internal documents of the studio")
    .addSubcommand((sub) =>
      sub
        .setName("open")
        .setDescription("Read a document, or change it")
        .addStringOption((option) =>
          option
            .setName("document")
            .setDescription("Its title")
            .setRequired(true)
            .setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("search")
        .setDescription("Find documents by their title or text")
        .addStringOption((option) =>
          option.setName("words").setDescription("Leave it out for the latest").setMaxLength(100),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName("new").setDescription("Write a document").addStringOption(optionalProjectOption),
    );

  return {
    commands: [
      {
        data,

        async autocomplete(interaction) {
          const { name, value } = interaction.options.getFocused(true);
          if (name === "project") return suggestProjects(projects, interaction, "docs.write");
          const found = await documents.search(actorOf(interaction.member), value, 25);
          return found.map(({ id, title, project }) =>
            choice(project ? `${title} (${project.name})` : title, id),
          );
        },

        async execute(interaction) {
          const actor = actorOf(interaction.member);
          const { options } = interaction;
          switch (options.getSubcommand()) {
            case "open":
              await answer(interaction, () => open(actor, options.getString("document", true)));
              return;
            case "search":
              await answer(interaction, async () => {
                const words = options.getString("words") ?? "";
                return panels.documentList(await documents.search(actor, words, LISTED), words);
              });
              return;
            case "new": {
              const reference = options.getString("project");
              const project = reference ? await projects.findOpen(actor, reference) : undefined;
              await access.demand(actor, "docs.write", project?.id);
              await interaction.showModal(panels.newDocumentForm(project));
              return;
            }
          }
        },
      },
    ],

    components: [
      {
        id: "docs.pick",
        async execute(interaction) {
          const [id = ""] = interaction.isStringSelectMenu() ? interaction.values : [];
          await answer(interaction, () => open(actorOf(interaction.member), id));
        },
      },
      {
        id: "docs.open",
        execute: (interaction, id = "") =>
          answer(interaction, () => open(actorOf(interaction.member), id)),
      },
      {
        id: "docs.history",
        execute: (interaction, id = "") =>
          answer(interaction, () => history(actorOf(interaction.member), id)),
      },
      {
        id: "docs.version",
        async execute(interaction, id = "") {
          const actor = actorOf(interaction.member);
          const [versionId] = interaction.isStringSelectMenu() ? interaction.values : [];
          await answer(interaction, async () => {
            const document = await documents.find(actor, id);
            const revisions = await documents.history(actor, id);
            const revision = revisions.find((known) => known.id === versionId);
            if (!revision) throw new Refusal("That version doesn't exist anymore.");
            const writable = await canWrite(actor, document.projectId);
            return panels.versionPanel(document, revision, writable);
          });
        },
      },
      {
        id: "docs.restore",
        async execute(interaction, id = "", versionId = "") {
          const actor = actorOf(interaction.member);
          await save(
            interaction,
            () => documents.restore(actor, id, versionId),
            () => open(actor, id),
          );
        },
      },
      {
        id: "docs.edit",
        async execute(interaction, id = "") {
          const actor = actorOf(interaction.member);
          const document = await documents.find(actor, id, "docs.write");
          await interaction.showModal(panels.editDocumentForm(document));
        },
      },
      {
        id: "docs.askDelete",
        async execute(interaction, id = "") {
          await answer(interaction, async () => {
            const actor = actorOf(interaction.member);
            const { title } = await documents.find(actor, id, "docs.write");
            const question = `Delete **${title}** and all its earlier versions for good?`;
            return confirmPanel(question, `docs.delete:${id}`, `docs.open:${id}`);
          });
        },
      },
      {
        id: "docs.delete",
        async execute(interaction, id = "") {
          await answer(interaction, async () => {
            await documents.remove(actorOf(interaction.member), id);
            return "It's deleted.";
          });
        },
      },
    ],

    forms: [
      {
        id: "docs.new",
        async execute(interaction, projectId) {
          const actor = actorOf(interaction.member);
          await answer(interaction, async () => {
            const input = readDocument(interaction);
            return open(actor, await documents.create(actor, projectId ?? null, input));
          });
        },
      },
      {
        id: "docs.edit",
        async execute(interaction, id = "") {
          const actor = actorOf(interaction.member);
          await save(
            interaction,
            () => documents.edit(actor, id, readDocument(interaction)),
            () => open(actor, id),
          );
        },
      },
    ],
  };
}
