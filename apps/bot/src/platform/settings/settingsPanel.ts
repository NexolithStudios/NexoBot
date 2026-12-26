import {
  ChannelSelectMenuBuilder,
  ChannelType,
  ContainerBuilder,
  RoleSelectMenuBuilder,
  TimestampStyles,
  time,
} from "discord.js";
import type { Override } from "../access/decide.ts";
import { defaultsOf, permissions } from "../access/permissions.ts";
import { studioRoles, type StudioRole } from "../access/studioRoles.ts";
import { mention } from "../access/subject.ts";
import { row, text } from "../discord/panel.ts";
import type { SettingsView } from "./createServerSettings.ts";

const SHOWN_OVERRIDES = 15;

/** What a studio role can do by default. */
function abilities(studioRole: StudioRole): string {
  if (studioRole === "owner") return "everything";
  return defaultsOf("roles", studioRole)
    .map((permission) => permissions[permission].action)
    .join(", ");
}

function describe(override: Override, projectNames: ReadonlyMap<string, string>): string {
  const known = Object.entries(permissions).find(([key]) => key === override.permission);
  const action = known?.[1].action ?? override.permission;
  const project = projectNames.get(override.projectId);
  const verb = override.allowed ? "can" : "can't";
  return `- ${mention(override)} ${verb} ${action}${project ? ` in ${project}` : ""}`;
}

export function settingsPanel(view: SettingsView): ContainerBuilder {
  const { bindings, overrides, changes, staffLogChannelId } = view;
  const panel = new ContainerBuilder().addTextDisplayComponents(
    text("## Settings\nChoose which Discord roles count as staff."),
  );

  for (const [studioRole, label] of Object.entries(studioRoles)) {
    const chosen = bindings
      .filter((binding) => binding.studioRole === studioRole)
      .map((binding) => binding.discordRoleId);
    const menu = new RoleSelectMenuBuilder()
      .setCustomId(`settings.roles:${studioRole}`)
      .setPlaceholder("Nobody yet")
      .setMinValues(0)
      .setMaxValues(10);
    if (chosen.length > 0) menu.setDefaultRoles(chosen);
    panel
      .addTextDisplayComponents(text(`**${label}**: ${abilities(studioRole as StudioRole)}`))
      .addActionRowComponents(row(menu));
  }

  const staffLog = new ChannelSelectMenuBuilder()
    .setCustomId("settings.staffLog")
    .setPlaceholder("Off")
    .setChannelTypes(ChannelType.GuildText)
    .setMinValues(0);
  if (staffLogChannelId) staffLog.setDefaultChannels(staffLogChannelId);
  panel
    .addTextDisplayComponents(text("**Staff log**: every change is also posted here"))
    .addActionRowComponents(row(staffLog));

  const exceptions = overrides
    .slice(0, SHOWN_OVERRIDES)
    .map((override) => describe(override, view.projectNames));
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
