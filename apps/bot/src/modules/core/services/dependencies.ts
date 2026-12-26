import type { Access } from "../../../platform/access/createAccess.ts";
import type { AuditLog } from "../../../platform/audit/createAuditLog.ts";
import type { DatabaseClient } from "../../../platform/database/createDatabase.ts";
import type { JobQueue } from "../../../platform/jobs/createJobQueue.ts";

/** What every service of Core works with. */
export interface Dependencies {
  readonly client: DatabaseClient;
  readonly queue: JobQueue;
  readonly access: Access;
  readonly audit: AuditLog;
}
