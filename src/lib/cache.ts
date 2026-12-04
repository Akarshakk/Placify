// Tiny in-process TTL cache for reference data (published drives, past hires) on hot student routes.
// ponytail: per server instance, not shared; a write on another instance shows up after the TTL (30–60 s). Use a shared cache if that matters.
const store = new Map<string, { until: number; value: Promise<unknown> }>();

/** fn's promise, shared for ttlMs. Keys are "<college_id>:<what>" so a college's entries can be dropped together. Failures aren't cached. */
export function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.until > Date.now()) return hit.value as Promise<T>;
  const value = fn();
  store.set(key, { until: Date.now() + ttlMs, value });
  value.catch(() => store.delete(key));
  return value;
}

/** Drop a college's cached reference data (after an officer changes its drives). */
export function forgetCollege(collegeId: string) {
  for (const k of store.keys()) if (k.startsWith(`${collegeId}:`)) store.delete(k);
}
