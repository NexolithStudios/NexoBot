import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  ContextMenuCommandBuilder,
  MessageComponentInteraction,
  MessageContextMenuCommandInteraction,
  ModalSubmitInteraction,
  SlashCommandBuilder,
} from "discord.js";

export interface Choice {
  readonly name: string;
  readonly value: string;
}

export interface Command {
  readonly data: Pick<SlashCommandBuilder, "name" | "toJSON">;
  execute(interaction: ChatInputCommandInteraction<"cached">): Promise<void>;
  /** What Discord offers while someone types in an option. */
  autocomplete?(interaction: AutocompleteInteraction<"cached">): Promise<readonly Choice[]>;
}

/** A command in the menu that opens with a right click, or a long press, on a message. */
export interface MessageCommand {
  readonly data: Pick<ContextMenuCommandBuilder, "name" | "toJSON">;
  execute(interaction: MessageContextMenuCommandInteraction<"cached">): Promise<void>;
}

/** A button or a menu. A custom ID such as `task.done:7` calls the component `task.done` with "7". */
export interface Component {
  readonly id: string;
  execute(
    interaction: MessageComponentInteraction<"cached">,
    ...args: (string | undefined)[]
  ): Promise<void>;
}

/** Handles a form that was sent. Its custom ID works like that of a component. */
export interface Form {
  readonly id: string;
  execute(
    interaction: ModalSubmitInteraction<"cached">,
    ...args: (string | undefined)[]
  ): Promise<void>;
}

/** Everything that one part of the bot answers to. */
export interface Feature {
  readonly commands?: readonly Command[];
  readonly messageCommands?: readonly MessageCommand[];
  readonly components?: readonly Component[];
  readonly forms?: readonly Form[];
}
