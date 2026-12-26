import type { StudioRole } from "./studioRoles.ts";
import type { TeamRole } from "./teamRoles.ts";

export interface PermissionInfo {
  /** Completes the sentence "You can't ...". */
  readonly action: string;
  /** Who can do it by default, in every project. Owners can always do everything. */
  readonly roles?: readonly StudioRole[];
  /** Who can do it by default in the projects whose team they are on. */
  readonly team?: readonly TeamRole[];
  readonly everyone?: true;
}

const makers = {
  roles: ["administrator", "developer"],
  team: ["lead", "developer"],
} as const;
const testers = {
  roles: ["administrator", "developer", "tester"],
  team: ["lead", "developer", "tester"],
} as const;
const insiders = {
  roles: ["administrator", "developer", "moderator", "tester"],
  team: ["lead", "developer", "tester"],
} as const;

/** Every stage adds the permissions that its features check. */
const list = {
  "settings.manage": { action: "change settings", roles: ["administrator"] },
  "permissions.manage": { action: "manage permissions", roles: ["administrator"] },
  "projects.manage": { action: "manage projects", roles: ["administrator"], team: ["lead"] },
  "projects.view": { action: "see tasks and unannounced projects", ...insiders },
  "tasks.manage": { action: "manage tasks", ...makers },
  "reports.send": { action: "send reports and suggestions", everyone: true },
  "reports.answer": { action: "answer reports and suggestions", ...makers },
  "posts.publish": { action: "publish updates", ...makers },
  "testing.join": { action: "give test feedback", ...testers },
  "docs.read": { action: "read internal documents", ...insiders },
  "docs.write": { action: "write internal documents", ...makers },
} as const satisfies Record<string, PermissionInfo>;

export type Permission = keyof typeof list;

export const permissions: Readonly<Record<Permission, PermissionInfo>> = list;

/** What a studio role (`roles`) or a role on a project's team (`team`) can do by default. */
export function defaultsOf(kind: "roles" | "team", role: StudioRole | TeamRole): Permission[] {
  const known = Object.keys(permissions) as Permission[];
  return known.filter((permission) => permissions[permission][kind]?.some((has) => has === role));
}
