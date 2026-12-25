import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { testDatabaseUrl } from "./testDatabaseUrl.ts";

/** Starts every run from an empty database built by the real migrations. */
export default async function setUpDatabase(): Promise<void> {
  const url = testDatabaseUrl();
  const name = url.pathname.slice(1);
  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";

  const admin = new Client({ connectionString: adminUrl.href });
  await admin.connect();
  await admin.query(`drop database if exists ${admin.escapeIdentifier(name)} with (force)`);
  await admin.query(`create database ${admin.escapeIdentifier(name)}`);
  await admin.end();

  // Fails when the contract was changed without planning a migration for it.
  const migrate = spawnSync(
    "pnpm",
    ["exec", "prisma", "db", "migrate", "--db", url.href, "--no-advance-ref"],
    { encoding: "utf8" },
  );
  if (migrate.status !== 0) {
    throw new Error(`Could not migrate the test database:\n${migrate.stdout}${migrate.stderr}`);
  }
}
