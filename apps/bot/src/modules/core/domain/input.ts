import { Refusal } from "../../../platform/access/refusal.ts";

/** Checks for what people type. Each one throws a Refusal that says what to fix. */
export function requireText(label: string, value: string): string {
  const text = value.trim();
  if (text === "") throw new Refusal(`${label} can't be empty.`);
  return text;
}

export function optionalText(value: string): string | null {
  return value.trim() || null;
}

/** The short code in front of numbers, such as FC. */
export function requireCode(value: string): string {
  const code = value.trim().toUpperCase();
  if (/^[A-Z][A-Z0-9]{1,5}$/.test(code)) return code;
  throw new Refusal("The short code needs 2 to 6 letters or digits and starts with a letter.");
}

/** A calendar day such as 2027-01-31. */
export function optionalDay(value: string): string | null {
  const day = value.trim();
  if (day === "") return null;
  const date = new Date(`${day}T00:00:00Z`);
  const exists = !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
  if (/^\d{4}-\d{2}-\d{2}$/.test(day) && exists) return day;
  throw new Refusal("Write the date as year, month and day, like 2027-01-31.");
}

export function isWebAddress(value: string): boolean {
  return URL.canParse(value) && /^https?:$/.test(new URL(value).protocol);
}

export function optionalAddress(label: string, value: string): string | null {
  const address = value.trim();
  if (address === "" || isWebAddress(address)) return address || null;
  throw new Refusal(`${label} must be an address that starts with https://`);
}

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Tells an ID that was picked from a list apart from something that was typed. */
export const isId = (value: string) => ID.test(value);
