import { randomInt } from "node:crypto";
import {
  AttachmentBuilder,
  ComponentType,
  MessageFlags,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
  type Interaction,
  type MessageComponentInteraction,
  type MessageContextMenuCommandInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import { Refusal } from "../access/refusal.ts";
import { isDatabaseUnavailable } from "../database/isDatabaseUnavailable.ts";
import type { Logger } from "../logging/createLogger.ts";
import { cameFromMessage } from "./answer.ts";
import { createRateLimit } from "./createRateLimit.ts";
import type { Feature } from "./feature.ts";

type Handled =
  | ChatInputCommandInteraction
  | MessageContextMenuCommandInteraction
  | MessageComponentInteraction
  | ModalSubmitInteraction;

/** Discord shows at most this many suggestions while someone types. */
const MAX_CHOICES = 25;

/** Plenty for someone clicking through panels, too few for a script. */
const CLICKS = 20;
const CLICK_WINDOW_MS = 20_000;

/** Anything longer comes back when a form couldn't be saved. */
const QUICK_TO_RETYPE = 100;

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

function nameOf(interaction: Handled): string {
  return interaction.isCommand() ? interaction.commandName : interaction.customId;
}

/** The long parts of a form, as a file to copy them from. Discord doesn't keep what was typed. */
function longTexts(interaction: Handled): AttachmentBuilder[] {
  if (!interaction.isModalSubmit()) return [];
  const texts = [...interaction.fields.fields.values()].flatMap((field) =>
    field.type === ComponentType.TextInput && field.value.length > QUICK_TO_RETYPE
      ? [field.value]
      : [],
  );
  if (texts.length === 0) return [];
  return [new AttachmentBuilder(Buffer.from(texts.join("\n\n")), { name: "your-text.txt" })];
}

async function replyWithProblem(interaction: Handled, problem: string): Promise<void> {
  const files = longTexts(interaction);
  const content = files.length > 0 ? `${problem}\nWhat you wrote is in this file.` : problem;
  // Once a panel is showing, the problem goes in a new message. After a click that's always so.
  if (interaction.deferred && !interaction.replied && !cameFromMessage(interaction)) {
    await interaction.editReply({ content, files });
  } else if (interaction.deferred || interaction.replied) {
    await interaction.followUp({ content, files, flags: MessageFlags.Ephemeral });
  } else {
    await interaction.reply({ content, files, flags: MessageFlags.Ephemeral });
  }
}

/** Finds the feature for whatever someone used. Every failure gets a clear reply and a log entry. */
export function createInteractionHandler(features: readonly Feature[], logger: Logger) {
  const commands = new Map(
    features
      .flatMap(({ commands = [] }) => commands)
      .map((command) => [command.data.name, command]),
  );
  const messageCommands = new Map(
    features
      .flatMap(({ messageCommands = [] }) => messageCommands)
      .map((command) => [command.data.name, command]),
  );
  const components = new Map(
    features.flatMap(({ components = [] }) => components).map((part) => [part.id, part]),
  );
  const forms = new Map(features.flatMap(({ forms = [] }) => forms).map((form) => [form.id, form]));
  const running = new Set<Promise<void>>();
  const allow = createRateLimit(CLICKS, CLICK_WINDOW_MS);

  async function execute(interaction: Handled): Promise<void> {
    if (!interaction.inCachedGuild()) throw new Refusal("This only works in a server.");
    if (!allow(interaction.user.id)) {
      throw new Refusal("That's a lot of clicks. Please wait a few seconds.");
    }

    if (interaction.isChatInputCommand()) {
      const command = commands.get(interaction.commandName);
      if (!command) throw new Error(`Unknown command "/${interaction.commandName}"`);
      await command.execute(interaction);
      return;
    }
    if (interaction.isMessageContextMenuCommand()) {
      const command = messageCommands.get(interaction.commandName);
      if (!command) throw new Error(`Unknown message command "${interaction.commandName}"`);
      await command.execute(interaction);
      return;
    }

    const [id = "", ...args] = interaction.customId.split(":");
    if (interaction.isModalSubmit()) {
      const form = forms.get(id);
      if (!form) throw new Refusal("This form is out of date. Please open a new one.");
      await form.execute(interaction, ...args);
    } else {
      const component = components.get(id);
      if (!component) throw new Refusal("This panel is out of date. Please open a new one.");
      await component.execute(interaction, ...args);
    }
  }

  async function run(interaction: Handled): Promise<void> {
    try {
      await execute(interaction);
    } catch (error) {
      const reference = createReference();
      const log = logger.child({ command: nameOf(interaction), reference });
      if (error instanceof Refusal) log.info({ reason: error.message }, "refused");
      else log.error({ err: error }, "command failed");
      await replyWithProblem(interaction, explain(error, reference)).catch(
        (replyError: unknown) => {
          log.warn({ err: replyError }, "could not tell the member about it");
        },
      );
    }
  }

  /** There is no way to show a problem here, so it only goes to the log. */
  async function suggest(interaction: AutocompleteInteraction): Promise<void> {
    try {
      const command = commands.get(interaction.commandName);
      const choices = interaction.inCachedGuild() ? await command?.autocomplete?.(interaction) : [];
      await interaction.respond((choices ?? []).slice(0, MAX_CHOICES));
    } catch (error) {
      const refused = error instanceof Refusal;
      if (!refused) logger.warn({ err: error, command: interaction.commandName }, "no suggestions");
      await interaction.respond([]).catch(() => undefined);
    }
  }

  function start(work: Promise<void>): Promise<void> {
    const task = work.finally(() => running.delete(task));
    running.add(task);
    return task;
  }

  return {
    /** Never throws. */
    async handle(interaction: Interaction): Promise<void> {
      if (interaction.isAutocomplete()) await start(suggest(interaction));
      else if (
        interaction.isChatInputCommand() ||
        interaction.isMessageContextMenuCommand() ||
        interaction.isMessageComponent() ||
        interaction.isModalSubmit()
      ) {
        await start(run(interaction));
      }
    },

    /** Waits for the commands that are still running. */
    async drain(): Promise<void> {
      await Promise.all(running);
    },
  };
}
