import { existsSync } from "node:fs";
import { defineConfig as ormConfig } from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

if (existsSync(".env")) process.loadEnvFile(".env");

const connection = process.env["DATABASE_URL"];

export default definePrismaConfig({
  orm: ormConfig({
    contract: "./prisma/contract/*.prisma",
    output: "./src/platform/database/generated",
    migrations: { dir: "./prisma/migrations" },
    // Emitting and planning work offline, so a missing URL is only an error when a command needs it.
    ...(connection ? { db: { connection } } : {}),
  }),
});
