/** Allows `limit` uses per key within a moving window. Kept in memory, so a restart forgets it. */
export function createRateLimit(limit: number, windowMs: number) {
  const uses = new Map<string, number[]>();

  return function allow(key: string, now: number = Date.now()): boolean {
    for (const [known, times] of uses) {
      if ((times.at(-1) ?? 0) <= now - windowMs) uses.delete(known);
    }
    const recent = (uses.get(key) ?? []).filter((time) => time > now - windowMs);
    if (recent.length >= limit) return false;
    uses.set(key, [...recent, now]);
    return true;
  };
}
