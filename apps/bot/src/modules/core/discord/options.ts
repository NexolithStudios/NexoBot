import {
  InteractionContextType,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type AutocompleteInteraction,
  type SlashCommandStringOption,
} from "discord.js";
import type { Permission } from "../../../platform/access/permissions.ts";
import { actorOf } from "../../../platform/discord/actorOf.ts";
import type { Choice } from "../../../platform/discord/feature.ts";
import { shorten } from "../../../platform/discord/panel.ts";
import { matching } from "../domain/matching.ts";
import type { Projects } from "../services/createProjects.ts";

/**
 * Discord shows team commands to people with this permission. Server Settings, Integrations can
 * change that. It only decides who sees a command: the services check who may use it.
 */
const AUDIENCES = {
  everyone: null,
  team: PermissionFlagsBits.ManageMessages,
  administrators: PermissionFlagsBits.ManageGuild,
} as const;

export function command(name: string, audience: keyof typeof AUDIENCES, description: string) {
  return new SlashCommandBuilder()
    .setName(name)
    .setDescription(description)
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(AUDIENCES[audience]);
}

export const projectOption = (option: SlashCommandStringOption) =>
  option
    .setName("project")
    .setDescription("Which project this is about")
    .setRequired(true)
    .setAutocomplete(true);

export const optionalProjectOption = (option: SlashCommandStringOption) =>
  projectOption(option).setRequired(false);

export const choice = (name: string, value: string): Choice => ({
  name: shorten(name, 100),
  value,
});

/** Suggests projects for the `project` option, but only those where the command will work. */
export async function suggestProjects(
  projects: Projects,
  { member, options }: AutocompleteInteraction<"cached">,
  permission: Permission,
): Promise<Choice[]> {
  const found = await projects.list(actorOf(member), permission);
  return matching(found, options.getFocused()).map(({ id, name }) => choice(name, id));
}
