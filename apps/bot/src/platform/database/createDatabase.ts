import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import { Pool } from "pg";
import type { Logger } from "../logging/createLogger.ts";
import type { Contract } from "./generated/contract.d.ts";
import contractJson from "./generated/contract.json" with { type: "json" };

const contract = contractFromJson<Contract>(contractJson);

function createClient(pool: Pool, logger: Logger) {
  return postgres({
    contract,
    pg: pool,
    log: {
      info: (event) => {
        logger.debug({ event }, "database");
      },
      // Prisma warns here when the tables don't match the code.
      warn: (event) => {
        logger.warn({ event }, "database warning, run `pnpm db:migrate` if tables are out of date");
      },
      error: (event) => {
        logger.error({ event }, "database error");
      },
    },
  });
}

export type DatabaseClient = ReturnType<typeof createClient>;
export type Transaction = Parameters<Parameters<DatabaseClient["transaction"]>[0]>[0];

export interface Database {
  readonly client: DatabaseClient;
  /** How long one round trip takes, in milliseconds. Throws when the database can't be reached. */
  readonly ping: () => Promise<number>;
  readonly close: () => Promise<void>;
}

/** Connects on first use, so the bot can start while the database is down. */
export function createDatabase(url: string, logger: Logger): Database {
  const pool = new Pool({
    connectionString: url,
    max: 10,
    connectionTimeoutMillis: 3_000,
    query_timeout: 15_000,
  });

  // Without these two listeners, losing the database would crash the process. The first covers
  // idle connections. The second covers connections in use, whose query reports the error itself.
  pool.on("error", (error) => {
    logger.warn({ err: error }, "database connection lost");
  });
  pool.on("connect", (connection) => {
    connection.on("error", () => undefined);
  });

  const client = createClient(pool, logger);

  return {
    client,
    async ping() {
      const startedAt = performance.now();
      await pool.query("select 1");
      return Math.round(performance.now() - startedAt);
    },
    async close() {
      await client.close();
      await pool.end();
    },
  };
}
