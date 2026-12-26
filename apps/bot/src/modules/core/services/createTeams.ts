import type { Actor } from "../../../platform/access/actor.ts";
import { defaultsOf } from "../../../platform/access/permissions.ts";
import { teamRoles, type TeamRole } from "../../../platform/access/teamRoles.ts";
import type { Projects } from "./createProjects.ts";
import type { Dependencies } from "./dependencies.ts";

export type Teams = ReturnType<typeof createTeams>;

export function createTeams({ client, access, audit }: Dependencies, projects: Projects) {
  async function manage(actor: Actor, projectId: string) {
    const project = await projects.find(actor, projectId);
    await access.demand(actor, "projects.manage", project.id);
    return project;
  }

  return {
    async members(projectId: string) {
      return client.orm.core.ProjectMember.where({ projectId })
        .orderBy((member) => member.joinedAt.asc())
        .all();
    },

    /**
     * Adds someone, or changes what they are on the team. Nobody can hand out more than they have
     * themselves.
     */
    async setMember(
      actor: Actor,
      projectId: string,
      userId: string,
      { role, title }: { role: TeamRole; title: string | null },
    ): Promise<void> {
      const project = await manage(actor, projectId);
      for (const permission of defaultsOf("team", role)) {
        await access.demand(actor, permission, project.id);
      }
      const key = { projectId: project.id, userId };
      await audit.change(actor, async (tx, record) => {
        const before = await tx.orm.core.ProjectMember.first(key);
        await tx.orm.core.ProjectMember.upsert({
          create: { ...key, role, title },
          update: { role, title },
          conflictOn: ["projectId", "userId"],
        });
        const what = title ? `${teamRoles[role]} (${title})` : teamRoles[role];
        record({
          action: "team.set",
          summary: `made <@${userId}> ${what} on ${project.name}`,
          before: before ? { role: before.role, title: before.title } : null,
          after: { role, title },
        });
      });
    },

    async removeMember(actor: Actor, projectId: string, userId: string): Promise<void> {
      const project = await manage(actor, projectId);
      await audit.change(actor, async (tx, record) => {
        const key = { projectId: project.id, userId };
        const before = await tx.orm.core.ProjectMember.first(key);
        if (!before) return;
        await tx.orm.core.ProjectMember.where(key).deleteAll();
        record({
          action: "team.remove",
          summary: `took <@${userId}> off the ${project.name} team`,
          before: before.role,
          after: null,
        });
      });
    },
  };
}
