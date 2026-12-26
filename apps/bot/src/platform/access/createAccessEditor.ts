import type { AuditLog } from "../audit/createAuditLog.ts";
import type { Actor } from "./actor.ts";
import type { Access } from "./createAccess.ts";
import { defaultsOf, permissions, type Permission } from "./permissions.ts";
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
      for (const permission of defaultsOf("roles", studioRole)) {
        await access.demand(actor, permission);
      }

      const { serverId } = actor;
      // Discord gives the @everyone role the same ID as the server.
      if (discordRoleIds.includes(serverId)) throw new Refusal("You can't make everyone staff.");

      await audit.change(actor, async (tx, record) => {
        const bindings = tx.orm.platform.RoleBinding.where({ serverId, studioRole });
        const before = (await bindings.all()).map((binding) => binding.discordRoleId);
        await bindings.deleteAll();
        await tx.orm.platform.RoleBinding.createAll(
          discordRoleIds.map((discordRoleId) => ({ serverId, studioRole, discordRoleId })),
        );
        const names = discordRoleIds.map((id) => `<@&${id}>`).join(", ") || "nobody";
        record({
          action: "access.roles",
          summary: `set ${studioRoles[studioRole]} to ${names}`,
          before,
          after: discordRoleIds,
        });
      });
    },

    /**
     * Makes an exception for one member or role, in one project or in the whole server. `null`
     * removes it again.
     */
    async setOverride(
      actor: Actor,
      subject: Subject,
      permission: Permission,
      allowed: boolean | null,
      project?: { readonly id: string; readonly name: string },
    ): Promise<void> {
      await access.demand(actor, "permissions.manage");
      await access.demand(actor, permission, project?.id);

      const { serverId } = actor;
      const { subjectId } = subject;
      const key = { serverId, subjectId, permission, projectId: project?.id ?? "" };
      await audit.change(actor, async (tx, record) => {
        const existing = tx.orm.platform.PermissionOverride.where(key);
        const before = (await existing.first())?.allowed ?? null;
        if (before === allowed) return;
        await existing.deleteAll();
        if (allowed !== null) {
          await tx.orm.platform.PermissionOverride.create({ ...key, ...subject, allowed });
        }
        const verb =
          allowed === null ? "removed the exception for" : allowed ? "allowed" : "forbade";
        const where = project ? ` in ${project.name}` : "";
        record({
          action: "access.override",
          summary: `${verb} ${mention(subject)} to ${permissions[permission].action}${where}`,
          before,
          after: allowed,
        });
      });
    },
  };
}
