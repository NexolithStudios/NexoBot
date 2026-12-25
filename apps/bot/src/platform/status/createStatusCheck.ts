import type { Database } from "../database/createDatabase.ts";

const PING_TIMEOUT_MS = 2_000;

export type ServiceStatus =
  | {
      readonly up: true;
      /** Unknown until the first measurement. */
      readonly latencyMs: number | null;
    }
  | { readonly up: false };

export interface Status {
  readonly version: string;
  readonly startedAt: Date;
  readonly discord: ServiceStatus;
  readonly database: ServiceStatus;
}

export type GetStatus = () => Promise<Status>;

export interface StatusCheckOptions {
  readonly version: string;
  readonly startedAt: Date;
  readonly database: Pick<Database, "ping">;
  readonly discord: () => ServiceStatus;
}

/** Measures the services Lithos depends on. Never throws: a service that fails is reported as down. */
export function createStatusCheck(options: StatusCheckOptions): GetStatus {
  async function checkDatabase(): Promise<ServiceStatus> {
    const timeout = Promise.withResolvers<never>();
    const timer = setTimeout(() => {
      timeout.reject(new Error("The database took too long to answer"));
    }, PING_TIMEOUT_MS);
    try {
      return {
        up: true,
        latencyMs: await Promise.race([options.database.ping(), timeout.promise]),
      };
    } catch {
      return { up: false };
    } finally {
      clearTimeout(timer);
    }
  }

  return async () => ({
    version: options.version,
    startedAt: options.startedAt,
    discord: options.discord(),
    database: await checkDatabase(),
  });
}
