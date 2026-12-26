import {
  MessageFlags,
  type BaseInteraction,
  type ChatInputCommandInteraction,
  type ContainerBuilder,
  type MessageComponentInteraction,
  type MessageContextMenuCommandInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import { asMessage, note } from "./panel.ts";

type Answerable =
  | ChatInputCommandInteraction<"cached">
  | MessageContextMenuCommandInteraction<"cached">
  | MessageComponentInteraction<"cached">
  | ModalSubmitInteraction<"cached">;

/** A click, or a form that was opened from a panel, belongs to a message that is already there. */
export function cameFromMessage(interaction: BaseInteraction): boolean {
  return (
    interaction.isMessageComponent() || (interaction.isModalSubmit() && interaction.isFromMessage())
  );
}

async function acknowledge(interaction: Answerable): Promise<void> {
  if ("deferUpdate" in interaction && cameFromMessage(interaction)) await interaction.deferUpdate();
  else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
}

/**
 * Tells Discord right away that the bot is on it, then shows what `work` returns. After a click
 * that replaces the panel. Otherwise only the person who asked can see it.
 */
export async function answer(
  interaction: Answerable,
  work: () => Promise<ContainerBuilder | string>,
): Promise<void> {
  await acknowledge(interaction);
  const result = await work();
  const panel = typeof result === "string" ? note(result) : result;
  await interaction.editReply(asMessage(panel));
}

/** Makes a change, then shows what is saved now. Also after a refusal, so menus jump back. */
export async function save(
  interaction: Answerable,
  change: () => Promise<unknown>,
  panel: () => Promise<ContainerBuilder>,
): Promise<void> {
  await acknowledge(interaction);
  try {
    await change();
  } finally {
    await interaction.editReply(asMessage(await panel()));
  }
}
