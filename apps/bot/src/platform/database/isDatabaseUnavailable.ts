const NETWORK_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "EPIPE",
  "ETIMEDOUT",
]);

/** PostgreSQL is starting, stopping or full, or the connection failed. */
const POSTGRES_CODES = /^(08...|53300|57P0[123])$/;

const MESSAGES =
  /connection terminated|timeout exceeded when trying to connect|query read timeout/i;

/** Tells "the database is down" apart from "this query is wrong", so members get the right reply. */
export function isDatabaseUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "SqlConnectionError" || MESSAGES.test(error.message)) return true;

  const { code, sqlState } = error as { code?: unknown; sqlState?: unknown };
  if (typeof code === "string" && (NETWORK_CODES.has(code) || POSTGRES_CODES.test(code)))
    return true;
  if (typeof sqlState === "string" && POSTGRES_CODES.test(sqlState)) return true;

  return isDatabaseUnavailable(error.cause);
}
