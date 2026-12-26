import type { ChatInputCommandInteraction, SlashCommandBuilder } from "discord.js";

export interface Command {
  readonly data: Pick<SlashCommandBuilder, "name" | "toJSON">;
  execute(interaction: ChatInputCommandInteraction<"cached">): Promise<void>;
}
