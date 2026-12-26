import {
  ChannelSelectMenuBuilder,
  ChannelType,
  ContainerBuilder,
  RoleSelectMenuBuilder,
  TextDisplayBuilder,
  TimestampStyles,
  time,
} from "discord.js";
import type { Override } from "../access/decide.ts";
import { permissions } from "../access/permissions.ts";
import { studioRoles } from "../access/studioRoles.ts";
import { mention } from "../access/subject.ts";
import type { SettingsView } from "./createServerSettings.ts";

const SHOWN_OVERRIDES = 15;

const text = (content: string) => new TextDisplayBuilder().setContent(content);

/** What a studio role can do by default. */
function abilities(studioRole: string): string {
  if (studioRole === "owner") return "everything";
  const actions = Object.values(permissions)
    .filter(({ roles }) => roles.some((role) => role === studioRole))
    .map(({ action }) => action);
  return actions.join(", ") || "nothing extra yet";
}

function describe(override: Override): string {
  const known = Object.entries(permissions).find(([key]) => key === override.permission);
  const action = known?.[1].action ?? override.permission;
  return `- ${mention(override)} ${override.allowed ? "can" : "can't"} ${action}`;
}

export function settingsPanel(view: SettingsView): ContainerBuilder {
  const { bindings, overrides, changes, staffLogChannelId } = view;
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text("## Settings\nChoose which Discord roles count as staff."),
  );

  for (const [studioRole, label] of Object.entries(studioRoles)) {
    const chosen = bindings.filter((binding) => binding.studioRole === studioRole);
    const menu = new RoleSelectMenuBuilder()
      .setCustomId(`settings.roles:${studioRole}`)
      .setPlaceholder("Nobody yet")
      .setMinValues(0)
      .setMaxValues(10)
      .setDefaultRoles(chosen.map((binding) => binding.discordRoleId));
    panel
      .addTextDisplayComponents(text(`**${label}**: ${abilities(studioRole)}`))
      .addActionRowComponents((row) => row.setComponents(menu));
  }

  const staffLog = new ChannelSelectMenuBuilder()
    .setCustomId("settings.staffLog")
    .setPlaceholder("Off")
    .setChannelTypes(ChannelType.GuildText)
    .setMinValues(0)
    .setDefaultChannels(staffLogChannelId ? [staffLogChannelId] : []);
  panel
    .addTextDisplayComponents(text("**Staff log**: every change is also posted here"))
    .addActionRowComponents((row) => row.setComponents(staffLog));

  const exceptions = overrides.slice(0, SHOWN_OVERRIDES).map(describe);
  const hidden = overrides.length - exceptions.length;
  if (hidden > 0) exceptions.push(`- and ${hidden} more`);
  const history = changes.map(({ createdAt, actorId, summary }) => {
    return `- ${time(createdAt, TimestampStyles.RelativeTime)} <@${actorId}> ${summary}`;
  });
  return panel
    .addSeparatorComponents((separator) => separator)
    .addTextDisplayComponents(
      text(`**Exceptions**\n${exceptions.join("\n") || "None. `/permissions` makes one."}`),
      text(`**Latest changes**\n${history.join("\n") || "None yet."}`),
    );
}
