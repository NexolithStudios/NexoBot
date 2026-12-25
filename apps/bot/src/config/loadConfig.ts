import { z } from "zod";

const environment = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: "must be a postgres:// address" }),
  DISCORD_TOKEN: z.string(),
  DISCORD_DEV_SERVER_ID: z
    .string()
    .regex(/^\d{17,20}$/, "must be a Discord server ID (17 to 20 digits)")
    .optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
});

export interface Config {
  readonly databaseUrl: string;
  readonly discordToken: string;
  /** When set, commands are registered in this server only, where changes show up at once. */
  readonly devServerId: string | undefined;
  readonly logLevel: "debug" | "info" | "warn" | "error";
  readonly port: number;
}

export class ConfigError extends Error {
  override readonly name = "ConfigError";
}

/** Reads and checks the environment. Names every problem at once, and never repeats a value. */
export function loadConfig(source: NodeJS.ProcessEnv): Config {
  // A line left blank in .env means "not set".
  const filled = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ""));
  const result = environment.safeParse(filled);

  if (!result.success) {
    const problems = result.error.issues.map((issue) => {
      const name = String(issue.path[0]);
      return `- ${name} ${filled[name] === undefined ? "is missing" : issue.message}`;
    });
    throw new ConfigError(`Lithos can't start. Fix these settings:\n${problems.join("\n")}`);
  }

  return {
    databaseUrl: result.data.DATABASE_URL,
    discordToken: result.data.DISCORD_TOKEN,
    devServerId: result.data.DISCORD_DEV_SERVER_ID,
    logLevel: result.data.LOG_LEVEL,
    port: result.data.PORT,
  };
}
