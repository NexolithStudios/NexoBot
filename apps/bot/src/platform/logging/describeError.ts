export interface ErrorDetails {
  readonly type: string;
  readonly message: string;
  readonly stack?: string;
  readonly code?: string | number;
  readonly status?: number;
  readonly cause?: ErrorDetails;
}

const MAX_DEPTH = 5;

const SECRETS: readonly (readonly [pattern: RegExp, replacement: string])[] = [
  // Interaction and webhook tokens inside Discord API addresses.
  [/(\/(?:interactions|webhooks)\/\d+\/)[^/?\s"]+/g, "$1[hidden]"],
  // Passwords inside database addresses.
  [/(\w+:\/\/[^:/\s]+:)[^@\s]+@/g, "$1[hidden]@"],
  // Discord bot tokens.
  [/[\w-]{23,28}\.[\w-]{6}\.[\w-]{27,}/g, "[hidden]"],
];

export function hideSecrets(text: string): string {
  return SECRETS.reduce(
    (result, [pattern, replacement]) => result.replace(pattern, replacement),
    text,
  );
}

/**
 * Turns an error into plain data for the logs. Libraries attach request bodies and addresses to
 * their errors, so only known-safe fields are kept and secrets are hidden in the rest.
 */
export function describeError(error: unknown, depth = 0): ErrorDetails {
  if (!(error instanceof Error)) return { type: typeof error, message: hideSecrets(String(error)) };

  const { code, status } = error as { code?: unknown; status?: unknown };
  return {
    type: error.name,
    message: hideSecrets(error.message),
    ...(error.stack === undefined ? {} : { stack: hideSecrets(error.stack) }),
    ...(typeof code === "string" || typeof code === "number" ? { code } : {}),
    ...(typeof status === "number" ? { status } : {}),
    ...(error.cause === undefined || depth >= MAX_DEPTH
      ? {}
      : { cause: describeError(error.cause, depth + 1) }),
  };
}
