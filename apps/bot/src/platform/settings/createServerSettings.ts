import type { Actor } from "../access/actor.ts";
import type { Access } from "../access/createAccess.ts";
import type { ProjectDirectory } from "../access/projectDirectory.ts";
import type { AuditLog } from "../audit/createAuditLog.ts";
import type { DatabaseClient } from "../database/createDatabase.ts";

export type ServerSettings = ReturnType<typeof createServerSettings>;
export type SettingsView = Awaited<ReturnType<ServerSettings["view"]>>;

export function createServerSettings(
  client: DatabaseClient,
  access: Access,
  audit: AuditLog,
  projects: ProjectDirectory,
) {
  return {
    /** Everything the settings panel shows. */
    async view(actor: Actor) {
      await access.demand(actor, "settings.manage");
      const [rules, changes, server, projectNames] = await Promise.all([
        access.rules(actor.serverId),
        audit.latest(actor.serverId, 5),
        client.orm.platform.Server.first({ id: actor.serverId }),
        projects.names(actor.serverId),
      ]);
      const staffLogChannelId = server?.staffLogChannelId ?? null;
      return { ...rules, changes, projectNames, staffLogChannelId };
    },

    /** Chooses the channel where changes are posted. `null` switches the staff log off. */
    async setStaffLog(actor: Actor, channelId: string | null): Promise<void> {
      await access.demand(actor, "settings.manage");
      await audit.change(actor, async (tx, record) => {
        const server = tx.orm.platform.Server.where({ id: actor.serverId });
        const before = (await server.first())?.staffLogChannelId ?? null;
        await server.updateFirst({ staffLogChannelId: channelId });
        record({
          action: "settings.staffLog",
          summary: channelId
            ? `set the staff log to <#${channelId}>`
            : "switched the staff log off",
          before,
          after: channelId,
        });
      });
    },
  };
}
