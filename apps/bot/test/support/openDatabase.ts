import { pino } from "pino";
import { createDatabase, type Database } from "../../src/platform/database/createDatabase.ts";
import { testDatabaseUrl } from "./testDatabaseUrl.ts";

export const silent = pino({ level: "silent" });

export function openDatabase(url: string = testDatabaseUrl().href): Database {
  return createDatabase(url, silent);
}
