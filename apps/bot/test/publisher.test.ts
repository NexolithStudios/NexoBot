import { DiscordAPIError, type Client } from "discord.js";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { createPublisher, type Announcement } from "../src/platform/discord/createPublisher.ts";
import { note } from "../src/platform/discord/panel.ts";
import { openDatabase } from "./support/openDatabase.ts";

const { client, close } = openDatabase();
afterAll(close);

const send = vi.fn(() => Promise.resolve({ id: "100" }));
const edit = vi.fn(() => Promise.resolve());
const remove = vi.fn(() => Promise.resolve());
const channel = { isSendable: () => true, send, messages: { edit, delete: remove } };
const fetch = vi.fn(() => Promise.resolve(channel));
const publisher = createPublisher(client, { channels: { fetch } } as unknown as Client);

const unknown = { code: 10_008, message: "Unknown Message" };
const gone = new DiscordAPIError(unknown, 10_008, 404, "PATCH", "", {});
const say =
  (content: string, more: Partial<Announcement> = {}) =>
  () =>
    Promise.resolve({ channelId: "500", panel: note(content), ...more });

beforeEach(() => {
  vi.clearAllMocks();
});

test("two updates at the same moment make one message", async () => {
  await Promise.all([
    publisher.show("task:1", say("one"), "a"),
    publisher.show("task:1", say("two"), "b"),
  ]);
  expect(send).toHaveBeenCalledTimes(1);
  expect(edit).toHaveBeenCalledTimes(1);
  expect(edit).toHaveBeenCalledWith("100", expect.anything());
});

test("a message that someone deleted stays deleted", async () => {
  await publisher.show("task:2", say("one"), "a");
  edit.mockRejectedValueOnce(gone);
  await publisher.show("task:2", say("two"), "b");
  remove.mockRejectedValueOnce(gone);
  await publisher.remove("task:2");
  expect(send).toHaveBeenCalledTimes(1);
});

test("a message that didn't go out is posted by the next try", async () => {
  send.mockRejectedValueOnce(new Error("Discord is down"));
  await expect(publisher.show("task:3", say("one"), "a")).rejects.toThrow("Discord is down");
  await publisher.show("task:3", say("one"), "a");
  expect(send).toHaveBeenCalledTimes(2);
  expect(edit).not.toHaveBeenCalled();
});

test("without a channel nothing happens until there is one", async () => {
  await publisher.show("task:4", say("one", { channelId: null }), "a");
  expect(send).not.toHaveBeenCalled();
  await publisher.show("task:4", say("one"), "b");
  expect(send).toHaveBeenCalledTimes(1);
});

test("only the chosen role gets a ping, and only once", async () => {
  await publisher.show("post:1", say("New!", { pingRoleId: "700" }), "a");
  expect(send).toHaveBeenCalledWith(
    expect.objectContaining({ allowedMentions: { roles: ["700"] }, enforceNonce: true }),
  );
  await publisher.show("post:1", say("Newer!", { pingRoleId: "700" }), "b");
  expect(edit).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(edit.mock.calls)).not.toContain("allowedMentions");
});

test("an update that had to wait shows what is saved by then", async () => {
  await publisher.show("task:5", say("first"), "a");
  let saved = "old";
  const slow = Promise.withResolvers<undefined>();
  edit.mockImplementationOnce(() => slow.promise);
  const load = () => say(saved)();

  const one = publisher.show("task:5", load, "b");
  await vi.waitFor(() => {
    expect(edit).toHaveBeenCalledTimes(1);
  });
  const two = publisher.show("task:5", load, "c");
  saved = "new";
  slow.resolve(undefined);
  await Promise.all([one, two]);
  expect(JSON.stringify(edit.mock.lastCall)).toContain("new");
});

test("nothing is posted about something that was deleted in the meantime", async () => {
  await publisher.show("task:6", () => Promise.resolve(undefined), "a");
  expect(send).not.toHaveBeenCalled();
});
