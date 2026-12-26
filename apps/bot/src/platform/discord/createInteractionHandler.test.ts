import {
  Collection,
  ComponentType,
  SlashCommandBuilder,
  type AttachmentBuilder,
  type ChatInputCommandInteraction,
} from "discord.js";
import { pino } from "pino";
import { expect, test, vi } from "vitest";
import { Refusal } from "../access/refusal.ts";
import { createInteractionHandler } from "./createInteractionHandler.ts";
import type { Command } from "./feature.ts";

const logger = pino({ level: "silent" });

function command(execute: Command["execute"]): Command {
  return { data: new SlashCommandBuilder().setName("test").setDescription("Test"), execute };
}

/** Only the parts of an interaction that the handler touches. */
function fakeInteraction(
  state: {
    deferred?: boolean;
    replied?: boolean;
    name?: string;
    customId?: string;
    /** Makes it a form with this text in its only field. */
    typed?: string;
  } = {},
) {
  const calls = { reply: vi.fn(), editReply: vi.fn(), followUp: vi.fn() };
  for (const call of Object.values(calls)) call.mockResolvedValue(undefined);
  const interaction = {
    commandName: state.name ?? "test",
    deferred: state.deferred ?? false,
    replied: state.replied ?? false,
    customId: state.customId,
    user: { id: "10" },
    inCachedGuild: () => true,
    isAutocomplete: () => false,
    isModalSubmit: () => state.typed !== undefined,
    isFromMessage: () => false,
    fields: {
      fields: new Collection([["text", { type: ComponentType.TextInput, value: state.typed }]]),
    },
    isMessageContextMenuCommand: () => false,
    isCommand: () => state.customId === undefined,
    isChatInputCommand: () => state.customId === undefined,
    isMessageComponent: () => state.customId !== undefined && state.typed === undefined,
    ...calls,
  } as unknown as ChatInputCommandInteraction;
  return { interaction, ...calls };
}

const failWith = (error: Error) => command(() => Promise.reject(error));

test("runs the command that was used", async () => {
  const execute = vi.fn(() => Promise.resolve());
  const { interaction, reply } = fakeInteraction();
  await createInteractionHandler([{ commands: [command(execute)] }], logger).handle(interaction);

  expect(execute).toHaveBeenCalledExactlyOnceWith(interaction);
  expect(reply).not.toHaveBeenCalled();
});

test("answers a failure with a code that is also in the log", async () => {
  const lines: string[] = [];
  const log = pino({ level: "error" }, { write: (line: string) => lines.push(line) });
  const { interaction, reply } = fakeInteraction();
  await createInteractionHandler(
    [{ commands: [failWith(new Error("secret detail"))] }],
    log,
  ).handle(interaction);

  const { content } = reply.mock.calls[0]?.[0] as { content: string };
  const reference = /[2-9A-HJKMNP-Z]{6}$/.exec(content)?.[0];
  expect(content).not.toContain("secret detail");
  expect(JSON.parse(lines[0] ?? "")).toMatchObject({ reference, command: "test" });
});

test("explains a database outage in plain words", async () => {
  const { interaction, editReply } = fakeInteraction({ deferred: true });
  const outage = Object.assign(new Error("refused"), { code: "ECONNREFUSED" });
  await createInteractionHandler([{ commands: [failWith(outage)] }], logger).handle(interaction);

  expect(editReply).toHaveBeenCalledWith({
    content: expect.stringContaining("I can't reach my database right now") as string,
    files: [],
  });
});

test("long text comes back when a form couldn't be saved", async () => {
  const execute = () => Promise.reject(new Refusal("That didn't work."));
  const handler = createInteractionHandler([{ forms: [{ id: "write", execute }] }], logger);
  const typed = "A long story. ".repeat(20);
  const { interaction, editReply } = fakeInteraction({ customId: "write", deferred: true, typed });
  await handler.handle(interaction);

  const [sent] = editReply.mock.calls[0] as [{ content: string; files: AttachmentBuilder[] }];
  expect(sent.content).toBe("That didn't work.\nWhat you wrote is in this file.");
  expect(sent.files[0]?.attachment).toEqual(Buffer.from(typed));
});

test("a problem goes in a new message once a panel is showing", async () => {
  const state = { deferred: true, replied: true };
  const { interaction, editReply, followUp } = fakeInteraction(state);
  const problem = failWith(new Refusal("That name is taken."));
  await createInteractionHandler([{ commands: [problem] }], logger).handle(interaction);
  expect(editReply).not.toHaveBeenCalled();
  expect(followUp).toHaveBeenCalledTimes(1);
});

test("uses a follow-up when the command had already answered", async () => {
  const { interaction, followUp } = fakeInteraction({ replied: true });
  await createInteractionHandler([{ commands: [failWith(new Error("late"))] }], logger).handle(
    interaction,
  );
  expect(followUp).toHaveBeenCalledTimes(1);
});

test("answers a command it doesn't know, and survives a reply that fails", async () => {
  const { interaction, reply } = fakeInteraction({ name: "gone" });
  reply.mockRejectedValue(new Error("Unknown interaction"));
  await createInteractionHandler([], logger).handle(interaction);
  expect(reply).toHaveBeenCalledTimes(1);
});

test("a click goes to its component, with the part after the colon", async () => {
  const execute = vi.fn(() => Promise.resolve());
  const { interaction } = fakeInteraction({ customId: "menu:tester" });
  await createInteractionHandler([{ components: [{ id: "menu", execute }] }], logger).handle(
    interaction,
  );
  expect(execute).toHaveBeenCalledExactlyOnceWith(interaction, "tester");
});

test("a refusal is shown as it is, and after a click it leaves the panel alone", async () => {
  const execute = () => Promise.reject(new Refusal("Only an owner can do that."));
  const click = fakeInteraction({ customId: "menu", deferred: true });
  await createInteractionHandler([{ components: [{ id: "menu", execute }] }], logger).handle(
    click.interaction,
  );

  expect(click.editReply).not.toHaveBeenCalled();
  expect(click.followUp).toHaveBeenCalledWith(
    expect.objectContaining({ content: "Only an owner can do that." }),
  );
});

test("a panel from an older version gets a clear answer", async () => {
  const { interaction, reply } = fakeInteraction({ customId: "gone:1" });
  await createInteractionHandler([], logger).handle(interaction);
  expect(reply).toHaveBeenCalledWith(
    expect.objectContaining({ content: "This panel is out of date. Please open a new one." }),
  );
});

test("someone who clicks without a break has to wait", async () => {
  const execute = vi.fn(() => Promise.resolve());
  const handler = createInteractionHandler([{ components: [{ id: "menu", execute }] }], logger);
  const { interaction, reply } = fakeInteraction({ customId: "menu" });
  for (let click = 0; click < 21; click += 1) await handler.handle(interaction);

  expect(execute).toHaveBeenCalledTimes(20);
  expect(reply).toHaveBeenCalledWith(
    expect.objectContaining({ content: "That's a lot of clicks. Please wait a few seconds." }),
  );
});

test("drain waits for commands that are still running", async () => {
  const work = Promise.withResolvers<undefined>();
  const handler = createInteractionHandler([{ commands: [command(() => work.promise)] }], logger);
  void handler.handle(fakeInteraction().interaction);

  let drained = false;
  const draining = handler.drain().then(() => (drained = true));
  await Promise.resolve();
  expect(drained).toBe(false);

  work.resolve(undefined);
  await draining;
  expect(drained).toBe(true);
});
