import { randomInt } from "node:crypto";
import { MessageFlags, type ChatInputCommandInteraction, type Interaction } from "discord.js";
import { isDatabaseUnavailable } from "../database/isDatabaseUnavailable.ts";
import type { Logger } from "../logging/createLogger.ts";
import type { Command } from "./command.ts";

/** No 0, O, 1, I or L, so a code can be read out loud or typed from a screenshot. */
const REFERENCE_LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

function createReference(): string {
  return Array.from(
    { length: 6 },
    () => REFERENCE_LETTERS[randomInt(REFERENCE_LETTERS.length)],
  ).join("");
}

function explain(error: unknown, reference: string): string {
  return isDatabaseUnavailable(error)
    ? `I can't reach my database right now, so that didn't work. Please try again in a few minutes. (Code: ${reference})`
    : `Something went wrong on my side. If it keeps happening, give staff this code: ${reference}`;
}

async function replyWithProblem(
  interaction: ChatInputCommandInteraction,
  content: string,
): Promise<void> {
  if (interaction.deferred) await interaction.editReply({ content });
  else if (interaction.replied)
    await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
  else await interaction.reply({ content, flags: MessageFlags.Ephemeral });
}

/** Runs commands and turns every failure into a clear reply plus a log entry with the same code. */
export function createInteractionHandler(commands: readonly Command[], logger: Logger) {
  const byName = new Map(commands.map((command) => [command.data.name, command]));
  const running = new Set<Promise<void>>();

  async function runCommand(interaction: ChatInputCommandInteraction): Promise<void> {
    try {
      const command = byName.get(interaction.commandName);
      if (!command) throw new Error(`Unknown command "/${interaction.commandName}"`);
      await command.execute(interaction);
    } catch (error) {
      const reference = createReference();
      const log = logger.child({ command: interaction.commandName, reference });
      log.error({ err: error }, "command failed");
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
      if (!interaction.isChatInputCommand()) return;
      const task = runCommand(interaction).finally(() => running.delete(task));
      running.add(task);
      await task;
    },

    /** Waits for the commands that are still running. */
    async drain(): Promise<void> {
      await Promise.all(running);
    },
  };
}
