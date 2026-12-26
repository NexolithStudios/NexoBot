/** Fits a message into a custom ID, which has room for 100 characters, and turns it into a link. */
export const messageAddress = (message: { channelId: string; id: string }) =>
  `${message.channelId}:${message.id}`;

export const messageLink = (serverId: string, channelId: string, messageId: string) =>
  `https://discord.com/channels/${serverId}/${channelId}/${messageId}`;
