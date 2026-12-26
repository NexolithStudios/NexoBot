import type { Access } from "../../../platform/access/createAccess.ts";
import { actorOf } from "../../../platform/discord/actorOf.ts";
import { answer, save } from "../../../platform/discord/answer.ts";
import type { Feature } from "../../../platform/discord/feature.ts";
import { demandPosting } from "../../../platform/discord/ownPermissions.ts";
import type { Projects } from "../services/createProjects.ts";
import type { Testing } from "../services/createTesting.ts";
import { choice, command, projectOption, suggestProjects } from "./options.ts";
import * as panels from "./testingPanels.ts";

interface Services {
  readonly access: Access;
  readonly projects: Projects;
  readonly testing: Testing;
}

export function createTestingFeature({ access, projects, testing }: Services): Feature {
  const data = command("testing", "team", "Ask testers to try a version")
    .addSubcommand((sub) =>
      sub.setName("start").setDescription("Start a test").addStringOption(projectOption),
    )
    .addSubcommand((sub) =>
      sub
        .setName("results")
        .setDescription("Read the feedback, and close the test")
        .addStringOption((option) =>
          option
            .setName("test")
            .setDescription("Open tests come first")
            .setRequired(true)
            .setAutocomplete(true),
        ),
    );

  return {
    commands: [
      {
        data,

        async autocomplete(interaction) {
          const { name, value } = interaction.options.getFocused(true);
          if (name === "project") return suggestProjects(projects, interaction, "posts.publish");
          const found = await testing.search(actorOf(interaction.member), value);
          return found.map(({ id, project, version, closedAt }) =>
            choice(`${project.name} ${version}${closedAt ? " (closed)" : ""}`, id),
          );
        },

        async execute(interaction) {
          const actor = actorOf(interaction.member);
          const { options } = interaction;
          if (options.getSubcommand() === "results") {
            const id = options.getString("test", true);
            await answer(interaction, async () =>
              panels.resultsPanel(await testing.findToManage(actor, id)),
            );
            return;
          }
          const project = await projects.findOpen(actor, options.getString("project", true));
          await access.demand(actor, "posts.publish", project.id);
          demandPosting(interaction.guild, await projects.requireChannel(project, "testing"));
          await interaction.showModal(panels.sessionForm(project, project.version ?? ""));
        },
      },
    ],

    components: [
      {
        id: "testing.respond",
        async execute(interaction, id = "") {
          const actor = actorOf(interaction.member);
          const session = await testing.find(actor, id);
          await access.demand(actor, "testing.join", session.projectId);
          await interaction.showModal(panels.feedbackForm(session));
        },
      },
      {
        id: "testing.close",
        async execute(interaction, id = "") {
          const actor = actorOf(interaction.member);
          await save(
            interaction,
            () => testing.close(actor, id),
            async () => panels.resultsPanel(await testing.findToManage(actor, id)),
          );
        },
      },
    ],

    forms: [
      {
        id: "testing.start",
        async execute(interaction, projectId = "") {
          const { fields, member } = interaction;
          await answer(interaction, async () => {
            await testing.start(actorOf(member), projectId, {
              version: fields.getTextInputValue("version"),
              goals: fields.getTextInputValue("goals"),
            });
            return "The test is open. Read the feedback with `/testing results`.";
          });
        },
      },
      {
        id: "testing.respond",
        async execute(interaction, id = "") {
          const actor = actorOf(interaction.member);
          const { fields } = interaction;
          const rating = Number(fields.getStringSelectValues("rating")[0] ?? 3);
          await save(
            interaction,
            () => testing.respond(actor, id, { rating, notes: fields.getTextInputValue("notes") }),
            async () => panels.sessionCard(await testing.find(actor, id)),
          );
        },
      },
    ],
  };
}
