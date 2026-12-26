import { TimestampStyles, time } from "discord.js";
import { readLinks } from "../domain/links.ts";

/** Midday in UTC falls on the same calendar day nearly everywhere. */
export const day = (value: string) =>
  time(new Date(`${value}T12:00:00Z`), TimestampStyles.LongDate);

export const ago = (date: Date) => time(date, TimestampStyles.RelativeTime);

export const people = (userIds: readonly string[]) =>
  userIds.map((userId) => `<@${userId}>`).join(", ");

/** Spaces and round brackets inside the address would end the link too early. */
export const link = (label: string, address: string) =>
  `[${label}](${address.replace(/[\s()]/g, (character) => `%${character.charCodeAt(0).toString(16)}`)})`;

export const links = (text: string) =>
  readLinks(text)
    .map(({ label, address }) => link(label, address))
    .join(" · ");

/** One line of facts. Leaves out whatever has no value. */
export function facts(values: Readonly<Record<string, string | null | undefined>>): string {
  return Object.entries(values)
    .flatMap(([label, value]) => (value ? [`**${label}:** ${value}`] : []))
    .join(" · ");
}

/** Joins parts with line breaks. Leaves out whatever is empty. */
export const lines = (...parts: (string | null | undefined | false)[]) =>
  parts.filter((part) => part).join("\n");

export function progressBar(done: number, total: number): string {
  const filled = total === 0 ? 0 : Math.round((done / total) * 10);
  return "▰".repeat(filled) + "▱".repeat(10 - filled);
}
