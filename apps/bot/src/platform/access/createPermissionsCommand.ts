import {
  GuildMember,
  InteractionContextType,
  PermissionFlagsBits,
  Role,
  SlashCommandBuilder,
} from "discord.js";
import { actorOf } from "../discord/actorOf.ts";
import { answer } from "../discord/answer.ts";
import type { Command } from "../discord/feature.ts";
import type { Access } from "./createAccess.ts";
import type { AccessEditor } from "./createAccessEditor.ts";
import type { Decision } from "./decide.ts";
import { permissions, type Permission } from "./permissions.ts";
import type { ProjectDirectory } from "./projectDirectory.ts";
import { Refusal } from "./refusal.ts";
import { studioRoles } from "./studioRoles.ts";
import { teamRoles } from "./teamRoles.ts";

const subcommands = {
  allow: "Let a member or a role do something",
  deny: "Keep a member or a role from doing something",
  reset: "Remove an exception, so the normal rules count again",
  check: "Explain why a member or a role can or can't do something",
};
/** What a subcommand saves. `check` saves nothing. */
const outcomes: Record<string, boolean | null> = { allow: true, deny: false, reset: null };

const choices = Object.entries(permissions).map(([value, { action }]) => ({ name: action, value }));

function reason(decision: Decision): string {
  switch (decision.by) {
    case "owner":
      return "owners can do everything";
    case "memberOverride":
      return "there is an exception for them";
    case "roleOverride":
      return `there is an exception for <@&${decision.discordRoleId}>`;
    case "studioRole":
      return `every ${studioRoles[decision.studioRole]} can`;
    case "teamRole":
      return `they are on the team as ${teamRoles[decision.teamRole]}`;
    case "everyone":
      return "everyone can";
    case "nothing":
      return "nothing gives them permission";
  }
}

export function createPermissionsCommand(
  access: Access,
  editor: AccessEditor,
  projects: ProjectDirectory,
): Command {
  const data = new SlashCommandBuilder()
    .setName("permissions")
    .setDescription("Make exceptions to what staff roles can do")
    .setContexts(InteractionContextType.Guild)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

  for (const [name, description] of Object.entries(subcommands)) {
    data.addSubcommand((subcommand) =>
      subcommand
        .setName(name)
        .setDescription(description)
        .addMentionableOption((option) =>
          option.setName("who").setDescription("A member or a role").setRequired(true),
        )
        .addStringOption((option) =>
          option
            .setName("what")
            .setDescription("What this is about")
            .setRequired(true)
            .addChoices(choices),
        )
        .addStringOption((option) =>
          option
            .setName("project")
            .setDescription("Only in this project. Leave it out for the whole server.")
            .setAutocomplete(true),
        ),
    );
  }

  return {
    data,

    async autocomplete({ member, options }) {
      const found = await projects.search(actorOf(member), options.getFocused());
      return found.map(({ id, name }) => ({ name, value: id }));
    },

    async execute(interaction) {
      await answer(interaction, async () => {
        const actor = actorOf(interaction.member);
        const permission = interaction.options.getString("what", true) as Permission;
        const who = interaction.options.getMentionable("who", true);
        const isRole = who instanceof Role;
        if (!isRole && !(who instanceof GuildMember)) {
          throw new Refusal("That person isn't in this server.");
        }
        const reference = interaction.options.getString("project");
        const project = reference ? await projects.find(actor, reference) : undefined;

        const allowed = outcomes[interaction.options.getSubcommand()];
        if (allowed === undefined) await access.demand(actor, "permissions.manage");
        else {
          const subject = { subjectType: isRole ? "role" : "member", subjectId: who.id } as const;
          await editor.setOverride(actor, subject, permission, allowed, project);
        }

        // A role can't do anything by itself, so this asks about someone who has no other role.
        const subject = isRole
          ? { ...actor, userId: "", roleIds: [who.id], ownsServer: false }
          : actorOf(who);
        const decision = await access.explain(subject, permission, project?.id);
        const name = isRole ? `Someone with only ${who.toString()}` : who.toString();
        const verb = decision.allowed ? "can" : "can't";
        const where = project ? ` in ${project.name}` : "";
        const { action } = permissions[permission];
        return `${name} ${verb} ${action}${where}, because ${reason(decision)}.`;
      });
    },
  };
}
