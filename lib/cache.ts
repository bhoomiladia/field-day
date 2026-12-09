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

/** Settings for {@link createRateLimiter}. */
export interface RateLimitOptions {
  /** Hits allowed per key in any window. */
  limit: number;
  windowMs: number;
  /** Most keys tracked at once; past this, the least recently seen key is forgotten. Bounds memory under a flood of new keys. */
  maxKeys?: number;
  now?: () => number;
}

const DEFAULT_MAX_KEYS = 5000;

/**
 * Sliding-window rate limiter: at most `limit` hits per key in any `windowMs`. Returns a function that
 * records a hit for `key` and reports whether it is over the limit. Rejected attempts are not counted;
 * idle keys are swept once per window and at most `maxKeys` keys are tracked, so memory stays bounded.
 */
export function createRateLimiter({
  limit,
  windowMs,
  maxKeys = DEFAULT_MAX_KEYS,
  now = Date.now,
}: RateLimitOptions): (key: string) => boolean {
  const hits = new Map<string, number[]>();
  let lastSweep = now();

  const sweep = (t: number) => {
    for (const [k, times] of hits) if (t - (times.at(-1) ?? 0) >= windowMs) hits.delete(k);
    lastSweep = t;
  };

  return function isLimited(key: string): boolean {
    const t = now();
    if (t - lastSweep >= windowMs) sweep(t);
    const recent = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
    const limited = recent.length >= limit;
    if (!limited) recent.push(t);
    hits.delete(key); // re-inserted, so Map order doubles as recency order
    hits.set(key, recent);
    while (hits.size > maxKeys) {
      const oldest = hits.keys().next().value;
      if (oldest === undefined) break;
      hits.delete(oldest);
    }
    return limited;
  };
}
