import {
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type AnySelectMenuInteraction,
  type Interaction,
} from "discord.js";
import type { AccessEditor } from "../access/createAccessEditor.ts";
import { Refusal } from "../access/refusal.ts";
import type { StudioRole } from "../access/studioRoles.ts";
import { actorOf } from "../discord/actorOf.ts";
import type { Command } from "../discord/command.ts";
import type { Component } from "../discord/component.ts";
import type { ServerSettings } from "./createServerSettings.ts";
import { settingsPanel } from "./settingsPanel.ts";

/** What the bot needs in a channel before it can post there. */
const POSTING = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
];

type Save = (menu: AnySelectMenuInteraction<"cached">, argument: string) => Promise<void>;

export function createSettingsCommand(settings: ServerSettings, editor: AccessEditor) {
  async function panel({ member, guild }: Interaction<"cached">) {
    const view = await settings.view(actorOf(member));
    // Roles and channels that were deleted in Discord can't be shown in a menu.
    const bindings = view.bindings.filter((binding) =>
      guild.roles.cache.has(binding.discordRoleId),
    );
    const staffLogChannelId = guild.channels.cache.get(view.staffLogChannelId ?? "")?.id ?? null;
    const components = [settingsPanel({ ...view, bindings, staffLogChannelId })];
    return { components, flags: MessageFlags.IsComponentsV2 } as const;
  }

  /** A menu that saves the choice, then shows what is saved now, even after a refusal. */
  const menu = (id: string, save: Save): Component => ({
    id,
    async execute(interaction, argument) {
      if (!interaction.isAnySelectMenu()) return;
      await interaction.deferUpdate();
      try {
        await save(interaction, argument);
      } finally {
        await interaction.editReply(await panel(interaction));
      }
    },
  });

  const command: Command = {
    data: new SlashCommandBuilder()
      .setName("settings")
      .setDescription("Choose who is staff, and see what changed")
      .setContexts(InteractionContextType.Guild)
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
    async execute(interaction) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await interaction.editReply(await panel(interaction));
    },
  };

  const components = [
    menu("settings.roles", async ({ member, values }, studioRole) => {
      await editor.setRoles(actorOf(member), studioRole as StudioRole, values);
    }),
    menu("settings.staffLog", async ({ member, guild, client, values }) => {
      const [channelId = null] = values;
      const channel = channelId && guild.channels.cache.get(channelId);
      if (channel && !channel.permissionsFor(client.user)?.has(POSTING)) {
        const needs = "View Channel, Send Messages and Embed Links";
        throw new Refusal(`I can't post in ${channel.toString()}. I need ${needs} there.`);
      }
      await settings.setStaffLog(actorOf(member), channelId);
    }),
  ];

  return { command, components };
}
