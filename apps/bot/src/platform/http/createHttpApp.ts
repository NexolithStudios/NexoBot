import { Hono } from "hono";
import type { GetStatus } from "../status/createStatusCheck.ts";

/**
 * `/live` says the process runs, and is the one a host should use to decide on a restart.
 * `/health` also checks Discord and the database, which a restart would not fix.
 */
export function createHttpApp(getStatus: GetStatus) {
  return new Hono()
    .get("/live", (context) => context.json({ live: true }))
    .get("/health", async (context) => {
      const status = await getStatus();
      const healthy = status.discord.up && status.database.up;
      return context.json({ healthy, ...status }, healthy ? 200 : 503);
    });
}
