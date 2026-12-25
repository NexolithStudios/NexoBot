import {
  ContainerBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
  TimestampStyles,
  time,
} from "discord.js";
import type { ServiceStatus, Status } from "../status/createStatusCheck.ts";

const GREEN = 0x3ba55d;
const RED = 0xd83c3e;

function describe(service: ServiceStatus, whenDown: string): string {
  if (!service.up) return whenDown;
  return service.latencyMs === null ? "Connected" : `Connected, ${service.latencyMs} ms`;
}

export function aboutPanel(status: Status): ContainerBuilder {
  const started = time(status.startedAt, TimestampStyles.RelativeTime);
  const discord = describe(status.discord, "Reconnecting");
  const database = describe(
    status.database,
    "Not reachable. Anything that needs saved data won't work until it's back.",
  );

  return new ContainerBuilder()
    .setAccentColor(status.discord.up && status.database.up ? GREEN : RED)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `## Lithos\nVersion ${status.version}, started ${started}`,
      ),
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`**Discord:** ${discord}\n**Database:** ${database}`),
    );
}
