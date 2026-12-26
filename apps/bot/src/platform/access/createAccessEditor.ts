import type { AuditLog } from "../audit/createAuditLog.ts";
import type { Actor } from "./actor.ts";
import type { Access } from "./createAccess.ts";
import { permissions, type Permission } from "./permissions.ts";
import { Refusal } from "./refusal.ts";
import { studioRoles, type StudioRole } from "./studioRoles.ts";
import { mention, type Subject } from "./subject.ts";

export type AccessEditor = ReturnType<typeof createAccessEditor>;

/** Changes who may do what. Nobody can hand out more than they have themselves. */
export function createAccessEditor(access: Access, audit: AuditLog) {
  return {
    /** Chooses which Discord roles count as a studio role, instead of the ones chosen before. */
    async setRoles(actor: Actor, studioRole: StudioRole, discordRoleIds: string[]): Promise<void> {
      const { by } = await access.demand(actor, "permissions.manage");
      if (studioRole === "owner" && by !== "owner") {
        throw new Refusal("Only an owner can choose the owners.");
      }
      for (const [permission, { roles }] of Object.entries(permissions)) {
        if (roles.some((role) => role === studioRole)) {
          await access.demand(actor, permission as Permission);
        }
      }

      const { serverId } = actor;
      // Discord gives the @everyone role the same ID as the server.
      if (discordRoleIds.includes(serverId)) throw new Refusal("You can't make everyone staff.");

      await audit.change(actor, async (tx) => {
        const bindings = tx.orm.platform.RoleBinding.where({ serverId, studioRole });
        const before = (await bindings.all()).map((binding) => binding.discordRoleId);
        await bindings.deleteAll();
        await tx.orm.platform.RoleBinding.createAll(
          discordRoleIds.map((discordRoleId) => ({ serverId, studioRole, discordRoleId })),
        );
        const names = discordRoleIds.map((id) => `<@&${id}>`).join(", ") || "nobody";
        return {
          action: "access.roles",
          summary: `set ${studioRoles[studioRole]} to ${names}`,
          before,
          after: discordRoleIds,
        };
      });
    },

    /** Makes an exception for one member or role. `null` removes it again. */
    async setOverride(
      actor: Actor,
      subject: Subject,
      permission: Permission,
      allowed: boolean | null,
    ): Promise<void> {
      await access.demand(actor, "permissions.manage");
      await access.demand(actor, permission);

      const { serverId } = actor;
      const key = { serverId, subjectId: subject.subjectId, permission };
      await audit.change(actor, async (tx) => {
        const existing = tx.orm.platform.PermissionOverride.where(key);
        const before = (await existing.first())?.allowed ?? null;
        if (before === allowed) return undefined;
        await existing.deleteAll();
        if (allowed !== null) {
          await tx.orm.platform.PermissionOverride.create({ ...key, ...subject, allowed });
        }
        const verb =
          allowed === null ? "removed the exception for" : allowed ? "allowed" : "forbade";
        return {
          action: "access.override",
          summary: `${verb} ${mention(subject)} to ${permissions[permission].action}`,
          before,
          after: allowed,
        };
      });
    },
  };
}
