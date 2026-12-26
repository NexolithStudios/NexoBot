import type { DatabaseClient } from "../database/createDatabase.ts";
import type { Actor } from "./actor.ts";
import { decide, type AccessRules, type Decision } from "./decide.ts";
import { permissions, type Permission } from "./permissions.ts";
import { Refusal } from "./refusal.ts";

export type Access = ReturnType<typeof createAccess>;

export function createAccess(client: DatabaseClient) {
  async function rules(serverId: string): Promise<AccessRules> {
    const [bindings, overrides] = await Promise.all([
      client.orm.platform.RoleBinding.where({ serverId }).all(),
      client.orm.platform.PermissionOverride.where({ serverId }).all(),
    ]);
    return { bindings, overrides };
  }

  async function explain(actor: Actor, permission: Permission): Promise<Decision> {
    return decide(actor, permission, await rules(actor.serverId));
  }

  /** Every privileged action starts with this. Throws a Refusal when the answer is no. */
  async function demand(actor: Actor, permission: Permission): Promise<Decision> {
    const decision = await explain(actor, permission);
    if (decision.allowed) return decision;
    throw new Refusal(`You don't have permission to ${permissions[permission].action}.`);
  }

  return { rules, explain, demand };
}
