import { MessageFlags, SlashCommandBuilder } from "discord.js";
import type { Command } from "../discord/command.ts";
import type { GetStatus } from "../status/createStatusCheck.ts";
import { aboutPanel } from "./aboutPanel.ts";

export function createAboutCommand(getStatus: GetStatus): Command {
  return {
    data: new SlashCommandBuilder()
      .setName("about")
      .setDescription("Show the bot's version, uptime and service status"),

    async execute(interaction) {
      // Checking a database that is down can take longer than Discord waits for a first reply.
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await interaction.editReply({
        components: [aboutPanel(await getStatus())],
        flags: MessageFlags.IsComponentsV2,
      });
    },
  };
}
