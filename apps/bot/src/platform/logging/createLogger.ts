import { pino, stdTimeFunctions, type Logger } from "pino";
import { describeError } from "./describeError.ts";

export type { Logger } from "pino";

/** One JSON object per line. `pnpm dev` pipes it through pino-pretty to make it readable. */
export function createLogger(level: string): Logger {
  return pino({
    level,
    base: null,
    timestamp: stdTimeFunctions.isoTime,
    formatters: { level: (label) => ({ level: label }) },
    serializers: { err: (error: unknown) => describeError(error) },
  });
}
