// Small in-memory caches for the API route. Both are per server instance and best-effort:
// they save model calls and protect the rate budget, they are not a source of truth.

/** A least-recently-used cache whose entries expire after `ttlMs`. */
export class TtlCache<V> {
  private readonly store = new Map<string, { value: V; expires: number }>();
  private readonly max: number;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(max: number, ttlMs: number, now: () => number = Date.now) {
    this.max = max;
    this.ttlMs = ttlMs;
    this.now = now;
  }

  get(key: string): V | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.expires <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    // Re-insert so the Map's insertion order doubles as recency order.
    this.store.delete(key);
    this.store.set(key, hit);
    return hit.value;
  }

  set(key: string, value: V): void {
    this.store.delete(key);
    this.store.set(key, { value, expires: this.now() + this.ttlMs });
    while (this.store.size > this.max) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  get size(): number {
    return this.store.size;
  }
}

/**
 * Sliding-window rate limiter: at most `limit` hits per key in any `windowMs`.
 * Rejected attempts are not counted, and idle keys are swept once per window so memory stays bounded.
 */
export function createRateLimiter(limit: number, windowMs: number, now: () => number = Date.now): (key: string) => boolean {
  const hits = new Map<string, number[]>();
  let lastSweep = now();

  return function isLimited(key: string): boolean {
    const t = now();
    if (t - lastSweep >= windowMs) {
      for (const [k, times] of hits) if (t - times[times.length - 1] >= windowMs) hits.delete(k);
      lastSweep = t;
    }
    const recent = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return true;
    }
    recent.push(t);
    hits.set(key, recent);
    return false;
  };
}
