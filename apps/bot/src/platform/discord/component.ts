import type { MessageComponentInteraction } from "discord.js";

/** A button or a menu. */
export interface Component {
  /** The part of the custom ID before the colon. `execute` gets the part after it. */
  readonly id: string;
  execute(interaction: MessageComponentInteraction<"cached">, argument: string): Promise<void>;
}
