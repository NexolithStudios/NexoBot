import type { Client } from "discord.js";
import type { Logger } from "../logging/createLogger.ts";
import type { Feature } from "./feature.ts";

/**
 * Tells Discord which commands exist. Sending an unchanged list is harmless, so this runs at every
 * start and there is no separate step to forget.
 */
export async function registerCommands(
  client: Client<true>,
  features: readonly Feature[],
  devServerId: string | undefined,
  logger: Logger,
): Promise<void> {
  const definitions = features
    .flatMap(({ commands = [], messageCommands = [] }) => [...commands, ...messageCommands])
    .map((command) => command.data.toJSON());
  if (devServerId === undefined) await client.application.commands.set(definitions);
  else await client.application.commands.set(definitions, devServerId);

  logger.info(
    { commands: definitions.map(({ name }) => name), server: devServerId ?? "all" },
    "commands registered",
  );
}
