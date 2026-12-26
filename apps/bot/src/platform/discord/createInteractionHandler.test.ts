import { SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";
import { pino } from "pino";
import { expect, test, vi } from "vitest";
import { Refusal } from "../access/refusal.ts";
import type { Command } from "./command.ts";
import { createInteractionHandler } from "./createInteractionHandler.ts";

const logger = pino({ level: "silent" });

function command(execute: Command["execute"]): Command {
  return { data: new SlashCommandBuilder().setName("test").setDescription("Test"), execute };
}

/** Only the parts of an interaction that the handler touches. */
function fakeInteraction(
  state: { deferred?: boolean; replied?: boolean; name?: string; customId?: string } = {},
) {
  const calls = { reply: vi.fn(), editReply: vi.fn(), followUp: vi.fn() };
  for (const call of Object.values(calls)) call.mockResolvedValue(undefined);
  const interaction = {
    commandName: state.name ?? "test",
    deferred: state.deferred ?? false,
    replied: state.replied ?? false,
    customId: state.customId,
    inCachedGuild: () => true,
    isChatInputCommand: () => state.customId === undefined,
    isMessageComponent: () => state.customId !== undefined,
    ...calls,
  } as unknown as ChatInputCommandInteraction;
  return { interaction, ...calls };
}

const failWith = (error: Error) => command(() => Promise.reject(error));

test("runs the command that was used", async () => {
  const execute = vi.fn(() => Promise.resolve());
  const { interaction, reply } = fakeInteraction();
  await createInteractionHandler([command(execute)], logger).handle(interaction);

  expect(execute).toHaveBeenCalledExactlyOnceWith(interaction);
  expect(reply).not.toHaveBeenCalled();
});

test("answers a failure with a code that is also in the log", async () => {
  const lines: string[] = [];
  const log = pino({ level: "error" }, { write: (line: string) => lines.push(line) });
  const { interaction, reply } = fakeInteraction();
  await createInteractionHandler([failWith(new Error("secret detail"))], log).handle(interaction);

  const { content } = reply.mock.calls[0]?.[0] as { content: string };
  const reference = /[2-9A-HJKMNP-Z]{6}$/.exec(content)?.[0];
  expect(content).not.toContain("secret detail");
  expect(JSON.parse(lines[0] ?? "")).toMatchObject({ reference, command: "test" });
});

test("explains a database outage in plain words", async () => {
  const { interaction, editReply } = fakeInteraction({ deferred: true });
  const outage = Object.assign(new Error("refused"), { code: "ECONNREFUSED" });
  await createInteractionHandler([failWith(outage)], logger).handle(interaction);

  expect(editReply).toHaveBeenCalledWith({
    content: expect.stringContaining("I can't reach my database right now") as string,
  });
});

test("uses a follow-up when the command had already answered", async () => {
  const { interaction, followUp } = fakeInteraction({ replied: true });
  await createInteractionHandler([failWith(new Error("late"))], logger).handle(interaction);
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
  await createInteractionHandler([], logger, [{ id: "menu", execute }]).handle(interaction);
  expect(execute).toHaveBeenCalledExactlyOnceWith(interaction, "tester");
});

test("a refusal is shown as it is, and after a click it leaves the panel alone", async () => {
  const execute = () => Promise.reject(new Refusal("Only an owner can do that."));
  const click = fakeInteraction({ customId: "menu", deferred: true });
  await createInteractionHandler([], logger, [{ id: "menu", execute }]).handle(click.interaction);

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

test("drain waits for commands that are still running", async () => {
  const work = Promise.withResolvers<undefined>();
  const handler = createInteractionHandler([command(() => work.promise)], logger);
  void handler.handle(fakeInteraction().interaction);

  let drained = false;
  const draining = handler.drain().then(() => (drained = true));
  await Promise.resolve();
  expect(drained).toBe(false);

  work.resolve(undefined);
  await draining;
  expect(drained).toBe(true);
});
