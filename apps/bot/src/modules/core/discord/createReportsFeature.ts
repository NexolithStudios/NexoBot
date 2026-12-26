import {
  ApplicationCommandType,
  ContextMenuCommandBuilder,
  InteractionContextType,
  type ModalSubmitInteraction,
} from "discord.js";
import type { Actor } from "../../../platform/access/actor.ts";
import type { Access } from "../../../platform/access/createAccess.ts";
import { Refusal } from "../../../platform/access/refusal.ts";
import { actorOf } from "../../../platform/discord/actorOf.ts";
import { answer, save } from "../../../platform/discord/answer.ts";
import type { Command, Component, Feature, Form } from "../../../platform/discord/feature.ts";
import type { ReportKind, Severity } from "../domain/labels.ts";
import type { Projects } from "../services/createProjects.ts";
import type { ReportInput, Reports } from "../services/createReports.ts";
import { messageAddress, messageLink } from "./messageAddress.ts";
import { command, projectOption, suggestProjects } from "./options.ts";
import * as panels from "./reportPanels.ts";

interface Services {
  readonly access: Access;
  readonly projects: Projects;
  readonly reports: Reports;
}

function readBug({ fields }: ModalSubmitInteraction<"cached">, evidence: string): ReportInput {
  return {
    kind: "bug",
    title: fields.getTextInputValue("title"),
    details: fields.getTextInputValue("details"),
    severity: (fields.getStringSelectValues("severity")[0] ?? "minor") as Severity,
    version: fields.getTextInputValue("version"),
    evidence,
  };
}

export function createReportsFeature({ access, projects, reports }: Services): Feature {
  const card = async (actor: Actor, id: string) => panels.reportCard(await reports.find(actor, id));

  /** Says thanks, and where the report can be followed. */
  async function send(actor: Actor, projectId: string, input: ReportInput): Promise<string> {
    const report = await reports.find(actor, await reports.send(actor, projectId, input));
    const channels = await projects.channels(report.projectId);
    const channelId = channels.get(input.kind === "bug" ? "reports" : "suggestions");
    const follow = channelId ? ` You can follow it in <#${channelId}>.` : "";
    return `Thank you! This is **${panels.reportKey(report)}** now.${follow}`;
  }

  const changes = (
    id: string,
    change: (actor: Actor, reportId: string) => Promise<unknown>,
  ): Component => ({
    id,
    async execute(interaction, reportId = "") {
      const actor = actorOf(interaction.member);
      await save(
        interaction,
        () => change(actor, reportId),
        () => card(actor, reportId),
      );
    },
  });

  const asks = (id: string, open: typeof panels.declineForm): Component => ({
    id,
    async execute(interaction, reportId = "") {
      const actor = actorOf(interaction.member);
      const report = await reports.find(actor, reportId);
      await access.demand(actor, "reports.answer", report.projectId);
      await interaction.showModal(open(report));
    },
  });

  const components: Component[] = [
    changes("report.vote", (actor, id) => reports.vote(actor, id)),
    changes("report.accept", (actor, id) => reports.accept(actor, id)),
    changes("report.finish", (actor, id) => reports.finish(actor, id)),
    changes("report.reopen", (actor, id) => reports.reopen(actor, id)),
    changes("report.task", (actor, id) => reports.makeTask(actor, id)),
    asks("report.decline", panels.declineForm),
    asks("report.duplicate", panels.duplicateForm),
    {
      id: "report.open",
      async execute(interaction) {
        const [id = ""] = interaction.isStringSelectMenu() ? interaction.values : [];
        await answer(interaction, () => card(actorOf(interaction.member), id));
      },
    },
  ];

  const forms: Form[] = [
    {
      id: "report.send",
      async execute(interaction, projectId = "", kind = "") {
        const { fields } = interaction;
        const input: ReportInput =
          kind === "idea"
            ? {
                kind,
                title: fields.getTextInputValue("title"),
                details: fields.getTextInputValue("details"),
                severity: null,
                version: "",
                evidence: "",
              }
            : readBug(interaction, fields.getTextInputValue("evidence"));
        await answer(interaction, () => send(actorOf(interaction.member), projectId, input));
      },
    },
    {
      id: "report.fromMessage",
      async execute(interaction, channelId = "", messageId = "") {
        const actor = actorOf(interaction.member);
        const [projectId = ""] = interaction.fields.getStringSelectValues("project");
        const evidence = messageLink(actor.serverId, channelId, messageId);
        await answer(interaction, () => send(actor, projectId, readBug(interaction, evidence)));
      },
    },
    {
      id: "report.decline",
      async execute(interaction, id = "") {
        const actor = actorOf(interaction.member);
        const reason = interaction.fields.getTextInputValue("reason");
        await save(
          interaction,
          () => reports.decline(actor, id, reason),
          () => card(actor, id),
        );
      },
    },
    {
      id: "report.duplicate",
      async execute(interaction, id = "") {
        const actor = actorOf(interaction.member);
        const original = interaction.fields.getTextInputValue("original");
        await save(
          interaction,
          () => reports.markDuplicate(actor, id, original),
          () => card(actor, id),
        );
      },
    },
  ];

  const opensForm = (name: string, description: string, kind: ReportKind): Command => ({
    data: command(name, "everyone", description).addStringOption(projectOption),
    autocomplete: (interaction) => suggestProjects(projects, interaction, "reports.send"),
    async execute(interaction) {
      const actor = actorOf(interaction.member);
      const reference = interaction.options.getString("project", true);
      const project = await projects.findOpen(actor, reference);
      await access.demand(actor, "reports.send", project.id);
      await interaction.showModal(panels.reportForm(project, kind));
    },
  });

  return {
    commands: [
      opensForm("report", "Tell us about a bug", "bug"),
      opensForm("suggest", "Send us an idea", "idea"),
    ],
    messageCommands: [
      {
        data: new ContextMenuCommandBuilder()
          .setName("Report as bug")
          .setType(ApplicationCommandType.Message)
          .setContexts(InteractionContextType.Guild),
        async execute(interaction) {
          const actor = actorOf(interaction.member);
          const possible = await projects.list(actor, "reports.send");
          if (possible.length === 0) throw new Refusal("There is no project to report bugs for.");
          const { targetMessage } = interaction;
          const address = messageAddress(targetMessage);
          const message = { address, content: targetMessage.content };
          await interaction.showModal(panels.reportFromMessageForm(possible, message));
        },
      },
    ],
    components,
    forms,
  };
}
