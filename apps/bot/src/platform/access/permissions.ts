import type { StudioRole } from "./studioRoles.ts";

interface PermissionInfo {
  /** Completes the sentence "You can't ...". */
  readonly action: string;
  /** Who can do it by default. Owners can always do everything. */
  readonly roles: readonly StudioRole[];
}

/** Every stage adds the permissions that its features check. */
export const permissions = {
  "settings.manage": { action: "change settings", roles: ["administrator"] },
  "permissions.manage": { action: "manage permissions", roles: ["administrator"] },
} as const satisfies Record<string, PermissionInfo>;

export type Permission = keyof typeof permissions;
