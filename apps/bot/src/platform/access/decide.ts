import type { Actor } from "./actor.ts";
import { permissions, type Permission } from "./permissions.ts";
import type { StudioRole } from "./studioRoles.ts";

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
}

export interface AccessRules {
  readonly bindings: readonly RoleBinding[];
  readonly overrides: readonly Override[];
}

export type Decision = { readonly allowed: boolean } & (
  | { readonly by: "owner" | "memberOverride" | "nothing" }
  | { readonly by: "roleOverride"; readonly discordRoleId: string }
  | { readonly by: "studioRole"; readonly studioRole: StudioRole }
);

/** The first rule with an answer wins: owner, member override, role override, studio role. */
export function decide(actor: Actor, permission: Permission, rules: AccessRules): Decision {
  const held = rules.bindings
    .filter((binding) => actor.roleIds.includes(binding.discordRoleId))
    .map((binding) => binding.studioRole);
  if (actor.ownsServer || held.includes("owner")) return { allowed: true, by: "owner" };

  const overrides = rules.overrides.filter((override) => override.permission === permission);
  const forMember = overrides.find((override) => override.subjectId === actor.userId);
  if (forMember) return { allowed: forMember.allowed, by: "memberOverride" };

  // When roles disagree, the one that denies wins.
  const forRoles = overrides.filter((override) => actor.roleIds.includes(override.subjectId));
  const forRole = forRoles.find((override) => !override.allowed) ?? forRoles[0];
  if (forRole) {
    return { allowed: forRole.allowed, by: "roleOverride", discordRoleId: forRole.subjectId };
  }

  const studioRole = permissions[permission].roles.find((role) => held.includes(role));
  if (studioRole) return { allowed: true, by: "studioRole", studioRole };
  return { allowed: false, by: "nothing" };
}
