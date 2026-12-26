import { randomInt } from "node:crypto";
import {
  MessageFlags,
  type ChatInputCommandInteraction,
  type Interaction,
  type MessageComponentInteraction,
} from "discord.js";
import { Refusal } from "../access/refusal.ts";
import { isDatabaseUnavailable } from "../database/isDatabaseUnavailable.ts";
import type { Logger } from "../logging/createLogger.ts";
import type { Command } from "./command.ts";
import type { Component } from "./component.ts";

type Handled = ChatInputCommandInteraction | MessageComponentInteraction;

/** No 0, O, 1, I or L, so a code can be read out loud or typed from a screenshot. */
const REFERENCE_LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

function createReference(): string {
  return Array.from(
    { length: 6 },
    () => REFERENCE_LETTERS[randomInt(REFERENCE_LETTERS.length)],
  ).join("");
}

function explain(error: unknown, reference: string): string {
  if (error instanceof Refusal) return error.message;
  return isDatabaseUnavailable(error)
    ? `I can't reach my database right now, so that didn't work. Please try again in a few minutes. (Code: ${reference})`
    : `Something went wrong on my side. If it keeps happening, give staff this code: ${reference}`;
}

async function replyWithProblem(interaction: Handled, content: string): Promise<void> {
  // After a click, the "reply" is the panel itself, so the problem goes in a new message.
  if (interaction.deferred && interaction.isChatInputCommand())
    await interaction.editReply({ content });
  else if (interaction.deferred || interaction.replied)
    await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
  else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

/** Runs commands, buttons and menus. Every failure gets a clear reply and a line in the log. */
export function createInteractionHandler(
  commands: readonly Command[],
  logger: Logger,
  components: readonly Component[] = [],
) {
  const byName = new Map(commands.map((command) => [command.data.name, command]));
  const byId = new Map(components.map((component) => [component.id, component]));
  const running = new Set<Promise<void>>();

  async function execute(interaction: Handled): Promise<void> {
    if (!interaction.inCachedGuild()) throw new Refusal("This only works in a server.");
    if (interaction.isChatInputCommand()) {
      const command = byName.get(interaction.commandName);
      if (!command) throw new Error(`Unknown command "/${interaction.commandName}"`);
      await command.execute(interaction);
    } else {
      const [id = "", argument = ""] = interaction.customId.split(":");
      const component = byId.get(id);
      if (!component) throw new Refusal("This panel is out of date. Please open a new one.");
      await component.execute(interaction, argument);
    }
  }

  async function run(interaction: Handled): Promise<void> {
    try {
      await execute(interaction);
    } catch (error) {
      const reference = createReference();
      const command = interaction.isChatInputCommand()
        ? interaction.commandName
        : interaction.customId;
      const log = logger.child({ command, reference });
      if (error instanceof Refusal) log.info({ reason: error.message }, "refused");
      else log.error({ err: error }, "command failed");
      await replyWithProblem(interaction, explain(error, reference)).catch(
        (replyError: unknown) => {
          log.warn({ err: replyError }, "could not tell the member about it");
        },
      );
    }
  }

  return {
    /** Never throws. */
    async handle(interaction: Interaction): Promise<void> {
      if (!interaction.isChatInputCommand() && !interaction.isMessageComponent()) return;
      const task = run(interaction).finally(() => running.delete(task));
      running.add(task);
      await task;
    },

    /** Waits for the commands that are still running. */
    async drain(): Promise<void> {
      await Promise.all(running);
    },
  };
}
