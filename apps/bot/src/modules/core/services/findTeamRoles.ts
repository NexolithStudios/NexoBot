import type { FindTeamRoles } from "../../../platform/access/createAccess.ts";
import type { DatabaseClient } from "../../../platform/database/createDatabase.ts";

/** Lets the platform ask what someone is on which team, without knowing about projects. */
export function createFindTeamRoles(client: DatabaseClient): FindTeamRoles {
  return async (userId) => {
    const teams = await client.orm.core.ProjectMember.where({ userId }).all();
    return new Map(teams.map(({ projectId, role }) => [projectId, role]));
  };
}
