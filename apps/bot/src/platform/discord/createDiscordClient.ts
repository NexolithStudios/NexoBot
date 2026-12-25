import { Client, Events, GatewayIntentBits, Status } from "discord.js";
import type { Logger } from "../logging/createLogger.ts";
import type { ServiceStatus } from "../status/createStatusCheck.ts";

export function createDiscordClient(logger: Logger): Client {
  const client = new Client({
    // Each stage adds the intents its features need. Commands only need this one.
    intents: [GatewayIntentBits.Guilds],
    // Text from outside can never ping anyone unless a feature allows it.
    allowedMentions: { parse: [] },
  });

  client.on(Events.Error, (error) => {
    logger.error({ err: error }, "Discord error");
  });
  client.on(Events.Warn, (message) => {
    logger.warn({ message }, "Discord warning");
  });
  client.on(Events.ShardDisconnect, ({ code }) => {
    logger.warn({ code }, "disconnected from Discord");
  });
  client.on(Events.ShardReconnecting, () => {
    logger.info("reconnecting to Discord");
  });
  client.on(Events.ShardResume, () => {
    logger.info("connected to Discord again");
  });

  return client;
}

export function discordStatus(client: Client): ServiceStatus {
  if (!client.isReady() || client.ws.status !== Status.Ready) return { up: false };
  // discord.js reports -1 until the first heartbeat is answered.
  return { up: true, latencyMs: client.ws.ping >= 0 ? Math.round(client.ws.ping) : null };
}
