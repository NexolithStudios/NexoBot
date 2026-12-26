import {
  DiscordAPIError,
  RESTJSONErrorCodes,
  type Client,
  type ContainerBuilder,
  type MessageCreateOptions,
} from "discord.js";
import type { DatabaseClient } from "../database/createDatabase.ts";
import { asMessage } from "./panel.ts";

/** Someone deleted the message or its channel. That's their choice, so it isn't posted again. */
const GONE: readonly unknown[] = [
  RESTJSONErrorCodes.UnknownMessage,
  RESTJSONErrorCodes.UnknownChannel,
];

export interface Announcement {
  /** Where to post it. Without a channel, nothing happens until there is one. */
  readonly channelId: string | null;
  readonly panel: ContainerBuilder;
  /** The only role that gets a ping, and only when the message is new. */
  readonly pingRoleId?: string | null;
}

export type Publisher = ReturnType<typeof createPublisher>;

/**
 * Everything the bot posts by itself. A `nonce` must stay the same when a job is tried again: Discord
 * remembers it for a few minutes, so a message that did go out isn't sent twice.
 */
export function createPublisher(database: DatabaseClient, discord: Client) {
  async function textChannel(channelId: string) {
    const channel = await discord.channels.fetch(channelId);
    if (!channel?.isSendable()) throw new Error(`Channel ${channelId} can't hold messages`);
    return channel;
  }

  async function unlessGone(work: Promise<unknown>): Promise<void> {
    await work.catch((error: unknown) => {
      if (!(error instanceof DiscordAPIError && GONE.includes(error.code))) throw error;
    });
  }

  async function post(channelId: string, message: MessageCreateOptions, nonce: string) {
    const channel = await textChannel(channelId);
    return channel.send({ ...message, nonce: nonce.slice(-25), enforceNonce: true });
  }

  return {
    /** Posts a message that nobody has to keep up to date. */
    async send(channelId: string, message: MessageCreateOptions, nonce: string): Promise<void> {
      await unlessGone(post(channelId, message, nonce));
    },

    /**
     * Posts a message that stays up to date: one per key, edited in place from then on. `load` says
     * what it shows, or nothing when that doesn't exist anymore.
     */
    async show(
      key: string,
      load: () => Promise<Announcement | undefined>,
      nonce: string,
    ): Promise<void> {
      await database.transaction(async (tx) => {
        const messages = tx.orm.platform.PublishedMessage;
        await messages.createAndCount([{ key }], { onConflict: "skip", conflictOn: ["key"] });
        // The lock makes a second update wait, so two of them can't both post. Loading comes after
        // it, so the last one always shows the latest.
        const known = await messages.where({ key }).forUpdate().first();
        const announcement = await load();
        if (!announcement) return;
        const { channelId, panel, pingRoleId } = announcement;
        const message = asMessage(panel);
        if (known?.channelId && known.messageId) {
          const { channelId: place, messageId } = known;
          await unlessGone(
            textChannel(place).then((channel) => channel.messages.edit(messageId, message)),
          );
        } else if (channelId) {
          const allowedMentions = { roles: pingRoleId ? [pingRoleId] : [] };
          const sent = await post(channelId, { ...message, allowedMentions }, nonce);
          await messages.where({ key }).updateFirst({ channelId, messageId: sent.id });
        }
      });
    },

    async remove(key: string): Promise<void> {
      await database.transaction(async (tx) => {
        const messages = tx.orm.platform.PublishedMessage.where({ key });
        const known = await messages.forUpdate().first();
        if (known?.channelId && known.messageId) {
          const { channelId, messageId } = known;
          await unlessGone(
            textChannel(channelId).then((channel) => channel.messages.delete(messageId)),
          );
        }
        await messages.deleteAll();
      });
    },
  };
}
