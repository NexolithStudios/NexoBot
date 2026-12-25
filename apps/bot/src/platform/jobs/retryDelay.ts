export const MAX_ATTEMPTS = 10;

const FIRST_DELAY_MS = 10_000;
const LONGEST_DELAY_MS = 60 * 60_000;

/**
 * Waits 10 s, 30 s, 90 s and so on, up to an hour. Ten attempts span about four hours, enough to
 * outlast most GitHub and Discord outages. The random part stops failed jobs retrying in step.
 */
export function retryDelayMs(attempt: number, random: () => number = Math.random): number {
  const delay = Math.min(FIRST_DELAY_MS * 3 ** (attempt - 1), LONGEST_DELAY_MS);
  return Math.round(delay * (0.8 + random() * 0.4));
}
