import { Events } from "discord.js";
import packageJson from "../package.json" with { type: "json" };
import { ConfigError, loadConfig, type Config } from "./config/loadConfig.ts";
import { createAboutCommand } from "./platform/about/createAboutCommand.ts";
import { createDatabase } from "./platform/database/createDatabase.ts";
import { createDiscordClient, discordStatus } from "./platform/discord/createDiscordClient.ts";
import { createInteractionHandler } from "./platform/discord/createInteractionHandler.ts";
import { registerCommands } from "./platform/discord/registerCommands.ts";
import { createHttpApp } from "./platform/http/createHttpApp.ts";
import { startHttpServer, type HttpServer } from "./platform/http/startHttpServer.ts";
import { registerJobCleanup } from "./platform/jobs/cleanUpJobs.ts";
import { createJobQueue } from "./platform/jobs/createJobQueue.ts";
import { createJobWorker } from "./platform/jobs/createJobWorker.ts";
import { createLogger } from "./platform/logging/createLogger.ts";
import { createStatusCheck } from "./platform/status/createStatusCheck.ts";

const SHUTDOWN_LIMIT_MS = 10_000;

function readConfig(): Config {
  try {
    return loadConfig(process.env);
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

const config = readConfig();
const startedAt = new Date();
const logger = createLogger(config.logLevel);

const database = createDatabase(config.databaseUrl, logger);
const client = createDiscordClient(logger);
const getStatus = createStatusCheck({
  version: packageJson.version,
  startedAt,
  database,
  discord: () => discordStatus(client),
});

const queue = createJobQueue(database.client);
const worker = createJobWorker({ queue, client: database.client, logger });
registerJobCleanup(worker, queue, logger);

const commands = [createAboutCommand(getStatus)];
const interactions = createInteractionHandler(commands, logger);
let httpServer: HttpServer | undefined;
let stopping = false;

/** Finishes work in progress, then disconnects. Gives up waiting after ten seconds. */
async function stop(reason: string, exitCode: number): Promise<void> {
  if (stopping) return;
  stopping = true;
  logger.info({ reason }, "stopping");
  setTimeout(() => {
    logger.error("stopping took too long, leaving unfinished jobs for the next start");
    process.exit(1);
  }, SHUTDOWN_LIMIT_MS).unref();

  client.removeAllListeners(Events.InteractionCreate);
  client.removeAllListeners(Events.ShardReconnecting);
  await Promise.allSettled([interactions.drain(), worker.stop(), httpServer?.close()]);
  await Promise.allSettled([client.destroy(), database.close()]);
  logger.info("stopped");
  process.exit(exitCode);
}

process.on("SIGINT", () => void stop("SIGINT", 0));
process.on("SIGTERM", () => void stop("SIGTERM", 0));
process.on("uncaughtException", (error) => {
  logger.fatal({ err: error }, "unexpected error");
  void stop("unexpected error", 1);
});
process.on("unhandledRejection", (error) => {
  logger.fatal({ err: error }, "unexpected rejection");
  void stop("unexpected rejection", 1);
});

client.on(Events.InteractionCreate, (interaction) => void interactions.handle(interaction));
client.once(Events.ClientReady, (readyClient) => {
  logger.info({ user: readyClient.user.tag }, "connected to Discord");
  registerCommands(readyClient, commands, config.devServerId, logger).catch((error: unknown) => {
    logger.error({ err: error }, "could not register commands");
  });
});

try {
  httpServer = await startHttpServer(createHttpApp(getStatus), config.port);
  worker.start();
  await client.login(config.discordToken);
} catch (error) {
  logger.fatal({ err: error }, "could not start");
  await stop("could not start", 1);
}
