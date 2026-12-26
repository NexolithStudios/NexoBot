import { ButtonStyle, ChannelSelectMenuBuilder, ChannelType, ContainerBuilder } from "discord.js";
import { button, row, text } from "../../../platform/discord/panel.ts";
import { lines, link } from "../../core/index.ts";
import { newsKinds } from "../domain/news.ts";
import type { Repository } from "../services/createRepositories.ts";

/** Chooses where the news of a repository goes. */
export function repositoryPanel(repository: Repository): ContainerBuilder {
  const { id, fullName, version, project, feeds } = repository;
  const kinds = { all: "Everything", ...newsKinds };
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text(
      lines(
        `## ${link(fullName, `https://github.com/${fullName}`)}`,
        `Connected to **${project.name}**${version ? `, now at ${version}` : ""}.`,
        "Choose where its news goes: everything at once, or each kind by itself.",
      ),
    ),
  );
  for (const [kind, label] of Object.entries(kinds)) {
    const chosen = feeds.find((feed) => feed.kind === kind)?.channelId;
    const menu = new ChannelSelectMenuBuilder()
      .setCustomId(`repo.feed:${id}:${kind}`)
      .setPlaceholder(kind === "all" ? "Everything in one channel" : `${label}: off`)
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setMinValues(0);
    if (chosen) menu.setDefaultChannels(chosen);
    panel.addTextDisplayComponents(text(`**${label}**`)).addActionRowComponents(row(menu));
  }
  return panel.addActionRowComponents(
    row(button(`repo.disconnect:${id}`, "Disconnect", ButtonStyle.Danger)),
  );
}
