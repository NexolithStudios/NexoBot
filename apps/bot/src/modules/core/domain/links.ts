import { Refusal } from "../../../platform/access/refusal.ts";
import { isWebAddress } from "./input.ts";

export interface Link {
  readonly label: string;
  readonly address: string;
}

const linesOf = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");

/** Reads links that were written one per line: a label, then the address. */
export function readLinks(text: string): Link[] {
  return linesOf(text).flatMap((line) => {
    const words = line.split(/\s+/);
    const address = words.pop() ?? "";
    if (!isWebAddress(address)) return [];
    return [{ label: words.join(" ") || new URL(address).hostname, address }];
  });
}

export function requireLinks(text: string): string {
  const lines = linesOf(text);
  if (readLinks(text).length === lines.length) return lines.join("\n");
  throw new Refusal(
    "Write one link per line, like this: Modrinth https://modrinth.com/mod/example",
  );
}
