import type { ChatInputCommandInteraction } from "discord.js";
import type { ProjectDirectory } from "../../../platform/access/projectDirectory.ts";
import { actorOf } from "../../../platform/discord/actorOf.ts";
import { answer, save } from "../../../platform/discord/answer.ts";
import type { Feature } from "../../../platform/discord/feature.ts";
import { demandPosting } from "../../../platform/discord/ownPermissions.ts";
import { choice, command, projectOption } from "../../core/index.ts";
import { newsKinds, type NewsKind } from "../domain/news.ts";
import type { GitHub } from "../github/createGitHub.ts";
import type { Repositories } from "../services/createRepositories.ts";
import { repositoryPanel } from "./repositoryPanel.ts";

type Someone = Pick<ChatInputCommandInteraction<"cached">, "member" | "guild">;

/** `/repo` connects a GitHub repository to a project, and opens it again afterwards. */
export function createRepoFeature(
  projects: ProjectDirectory,
  repositories: Repositories,
  github: GitHub,
): Feature {
  async function show({ member, guild }: Someone, id: string) {
    const found = await repositories.find(actorOf(member), id);
    // A channel that was deleted in Discord can't be shown in a menu.
    const feeds = found.feeds.filter(({ channelId }) => guild.channels.cache.has(channelId));
    return repositoryPanel({ ...found, feeds });
  }

  return {
    commands: [
      {
        data: command("repo", "administrators", "Connect a GitHub repository to a project")
          .addStringOption(projectOption)
          .addStringOption((option) =>
            option
              .setName("repository")
              .setDescription("A public repository that has the GitHub App")
              .setRequired(true)
              .setAutocomplete(true),
          ),
        async execute(interaction) {
          const project = interaction.options.getString("project", true);
          const name = interaction.options.getString("repository", true);
          await answer(interaction, async () => {
            const id = await repositories.connect(actorOf(interaction.member), project, name);
            return show(interaction, id);
          });
        },
        async autocomplete({ member, options }) {
          const { name, value } = options.getFocused(true);
          if (name === "project") {
            const found = await projects.search(actorOf(member), value);
            return found.map((project) => choice(project.name, project.id));
          }
          const wanted = value.toLowerCase();
          return (await github.repositories())
            .filter(({ fullName }) => fullName.toLowerCase().includes(wanted))
            .map(({ fullName }) => choice(fullName, fullName));
        },
      },
    ],
    components: [
      {
        id: "repo.feed",
        async execute(interaction, id = "", kind) {
          const [channelId = null] = interaction.isChannelSelectMenu() ? interaction.values : [];
          const kinds = kind === "all" ? Object.keys(newsKinds) : [kind];
          await save(
            interaction,
            async () => {
              if (channelId) demandPosting(interaction.guild, channelId);
              const actor = actorOf(interaction.member);
              await repositories.setFeeds(actor, id, kinds as NewsKind[], channelId);
            },
            () => show(interaction, id),
          );
        },
      },
      {
        id: "repo.disconnect",
        async execute(interaction, id = "") {
          await answer(interaction, async () => {
            await repositories.disconnect(actorOf(interaction.member), id);
            return "Disconnected. What was posted so far stays where it is.";
          });
        },
      },
    ],
  };
}
