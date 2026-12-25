import { expect, test } from "vitest";
import { MAX_ATTEMPTS, retryDelayMs } from "./retryDelay.ts";

const middle = () => 0.5;

test("waits longer after each attempt, up to an hour", () => {
  const seconds = [1, 2, 3, 4, 7, 9].map((attempt) => retryDelayMs(attempt, middle) / 1_000);
  expect(seconds).toEqual([10, 30, 90, 270, 3_600, 3_600]);
});

test("keeps trying for about four hours", () => {
  let total = 0;
  for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1)
    total += retryDelayMs(attempt, middle);
  expect(total / 3_600_000).toBeCloseTo(4, 0);
});

test("spreads retries out by a fifth either way", () => {
  expect(retryDelayMs(1, () => 0)).toBe(8_000);
  expect(retryDelayMs(1, () => 1)).toBe(12_000);
});
