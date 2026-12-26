import type { DatabaseClient } from "../database/createDatabase.ts";
import type { Actor } from "./actor.ts";
import { decide, type AccessRules, type Decision } from "./decide.ts";
import { permissions, type Permission } from "./permissions.ts";
import { Refusal } from "./refusal.ts";
import type { TeamRole } from "./teamRoles.ts";

/** Everything someone is on the teams of projects, by project. The module with the teams provides it. */
export type FindTeamRoles = (userId: string) => Promise<ReadonlyMap<string, TeamRole>>;

export type Access = ReturnType<typeof createAccess>;

/** Leave `projectId` out for anything that isn't about one project. */
export function createAccess(client: DatabaseClient, findTeamRoles: FindTeamRoles) {
  /** Everything that is set up in a server. */
  async function rules(serverId: string): Promise<AccessRules> {
    const [bindings, overrides] = await Promise.all([
      client.orm.platform.RoleBinding.where({ serverId }).all(),
      client.orm.platform.PermissionOverride.where({ serverId }).all(),
    ]);
    return { bindings, overrides };
  }

  /** Reads the rules once, to answer any number of questions about one person. */
  async function decider(actor: Actor) {
    const [{ bindings, overrides }, teamRoles] = await Promise.all([
      rules(actor.serverId),
      findTeamRoles(actor.userId),
    ]);
    return (permission: Permission, projectId = ""): Decision =>
      decide(actor, permission, {
        bindings,
        overrides: overrides.filter((override) => ["", projectId].includes(override.projectId)),
        teamRole: teamRoles.get(projectId),
      });
  }

  async function explain(
    actor: Actor,
    permission: Permission,
    projectId?: string,
  ): Promise<Decision> {
    return (await decider(actor))(permission, projectId);
  }

  async function can(actor: Actor, permission: Permission, projectId?: string): Promise<boolean> {
    return (await explain(actor, permission, projectId)).allowed;
  }

  /** Every privileged action starts with this. Throws a Refusal when the answer is no. */
  async function demand(
    actor: Actor,
    permission: Permission,
    projectId?: string,
  ): Promise<Decision> {
    const decision = await explain(actor, permission, projectId);
    if (decision.allowed) return decision;
    throw new Refusal(`You don't have permission to ${permissions[permission].action}.`);
  }

  return { rules, decider, explain, can, demand };
}
