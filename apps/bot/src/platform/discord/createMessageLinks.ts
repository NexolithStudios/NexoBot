import type { DatabaseClient } from "../database/createDatabase.ts";

/** Finds the addresses of messages that the publisher posted, by their keys. */
export function createMessageLinks(database: DatabaseClient) {
  return async function linksTo(serverId: string, keys: string[]): Promise<Map<string, string>> {
    if (keys.length === 0) return new Map();
    const messages = await database.orm.platform.PublishedMessage.where((message) =>
      message.key.in(keys),
    ).all();
    return new Map(
      messages.flatMap(({ key, channelId, messageId }) =>
        channelId && messageId
          ? [[key, `https://discord.com/channels/${serverId}/${channelId}/${messageId}`]]
          : [],
      ),
    );
  };
}
