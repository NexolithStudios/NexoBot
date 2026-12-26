import type { Actor } from "./actor.ts";
import { permissions, type Permission } from "./permissions.ts";
import type { StudioRole } from "./studioRoles.ts";
import type { TeamRole } from "./teamRoles.ts";

/** Makes a Discord role count as a studio role. */
export interface RoleBinding {
  readonly discordRoleId: string;
  readonly studioRole: StudioRole;
}

/** An exception to the defaults, for one member or one Discord role. */
export interface Override {
  readonly subjectType: "member" | "role";
  readonly subjectId: string;
  readonly permission: string;
  readonly allowed: boolean;
  /** Empty when it counts in the whole server. */
  readonly projectId: string;
}

/** The rules that count for one question. Exceptions for other projects are already left out. */
export interface AccessRules {
  readonly bindings: readonly RoleBinding[];
  readonly overrides: readonly Override[];
  /** What the actor is on the team of the project in question. */
  readonly teamRole?: TeamRole | undefined;
}

export type Decision = { readonly allowed: boolean } & (
  | { readonly by: "owner" | "memberOverride" | "everyone" | "nothing" }
  | { readonly by: "roleOverride"; readonly discordRoleId: string }
  | { readonly by: "studioRole"; readonly studioRole: StudioRole }
  | { readonly by: "teamRole"; readonly teamRole: TeamRole }
);

/** An exception for the project itself comes before one for the whole server. */
function closest(overrides: readonly Override[]): readonly Override[] {
  const own = overrides.filter((override) => override.projectId !== "");
  return own.length > 0 ? own : overrides;
}

/**
 * The first rule with an answer wins: owner, member override, role override, studio role, role on
 * the project's team, everyone.
 */
export function decide(actor: Actor, permission: Permission, rules: AccessRules): Decision {
  const held = rules.bindings
    .filter((binding) => actor.roleIds.includes(binding.discordRoleId))
    .map((binding) => binding.studioRole);
  if (actor.ownsServer || held.includes("owner")) return { allowed: true, by: "owner" };

  const overrides = rules.overrides.filter((override) => override.permission === permission);
  const [forMember] = closest(overrides.filter(({ subjectId }) => subjectId === actor.userId));
  if (forMember) return { allowed: forMember.allowed, by: "memberOverride" };

  // When roles disagree, the one that denies wins.
  const forRoles = closest(overrides.filter(({ subjectId }) => actor.roleIds.includes(subjectId)));
  const forRole = forRoles.find((override) => !override.allowed) ?? forRoles[0];
  if (forRole) {
    return { allowed: forRole.allowed, by: "roleOverride", discordRoleId: forRole.subjectId };
  }

  const { roles, team, everyone } = permissions[permission];
  const studioRole = roles?.find((role) => held.includes(role));
  if (studioRole) return { allowed: true, by: "studioRole", studioRole };
  const { teamRole } = rules;
  if (teamRole && team?.includes(teamRole)) return { allowed: true, by: "teamRole", teamRole };
  return everyone ? { allowed: true, by: "everyone" } : { allowed: false, by: "nothing" };
}
