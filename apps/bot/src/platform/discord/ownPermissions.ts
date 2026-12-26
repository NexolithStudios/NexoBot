import { PermissionFlagsBits, type Guild } from "discord.js";
import { Refusal } from "../access/refusal.ts";

const POSTING = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
];

/** Makes sure the bot can post in a channel, before someone counts on it. */
export function demandPosting(guild: Guild, channelId: string): void {
  const channel = guild.channels.cache.get(channelId);
  if (channel?.permissionsFor(guild.client.user)?.has(POSTING)) return;
  const needs = "View Channel, Send Messages and Embed Links";
  throw new Refusal(`I can't post in <#${channelId}>. I need ${needs} there.`);
}

/** Makes sure a ping reaches its role. Otherwise Discord drops it without telling anyone. */
export function demandPinging(guild: Guild, roleId: string): void {
  // Discord gives the @everyone role the same ID as the server.
  if (roleId === guild.id) {
    throw new Refusal("I don't ping everyone. Choose a role that people can pick for themselves.");
  }
  const mayPingAll = guild.members.me?.permissions.has(PermissionFlagsBits.MentionEveryone);
  if (mayPingAll || guild.roles.cache.get(roleId)?.mentionable) return;
  throw new Refusal(
    `I can't ping <@&${roleId}>. Open the role in Server Settings and allow anyone to @mention it.`,
  );
}
