import type { GuildMember } from "discord.js";
import type { Actor } from "../access/actor.ts";

/** Discord sends a member's roles with every click, so a role that was taken away stops counting. */
export function actorOf(member: GuildMember): Actor {
  return {
    serverId: member.guild.id,
    userId: member.id,
    roleIds: [...member.roles.cache.keys()],
    ownsServer: member.guild.ownerId === member.id,
  };
}
