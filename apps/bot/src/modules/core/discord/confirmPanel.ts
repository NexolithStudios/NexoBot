import { ButtonStyle, ContainerBuilder } from "discord.js";
import { button, row, text } from "../../../platform/discord/panel.ts";

/** Asks before something is deleted for good. */
export function confirmPanel(question: string, yesId: string, noId: string): ContainerBuilder {
  return new ContainerBuilder()
    .addTextDisplayComponents(text(question))
    .addActionRowComponents(
      row(button(yesId, "Delete it", ButtonStyle.Danger), button(noId, "Keep it")),
    );
}
