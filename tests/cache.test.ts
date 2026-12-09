import { describe, expect, it } from "vitest";
import { createRateLimiter, TtlCache } from "@/lib/cache";

describe("TtlCache (replays identical plan requests)", () => {
  it("returns a value until it expires", () => {
    let t = 0;
    const cache = new TtlCache<string>(10, 1000, () => t);
    cache.set("a", "plan");
    t = 999;
    expect(cache.get("a")).toBe("plan");
    t = 1000;
    expect(cache.get("a")).toBeUndefined();
    expect(cache.size).toBe(0); // expired entries are dropped on read
  });

  it("evicts the least recently used entry when full", () => {
    const cache = new TtlCache<number>(2, 60_000, () => 0);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.get("a"); // "a" is now the most recent
    cache.set("c", 3);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe(1);
    expect(cache.get("c")).toBe(3);
  });
});

describe("createRateLimiter (sliding window per IP)", () => {
  it("allows `limit` hits per window, then blocks until the window slides", () => {
    let t = 0;
    const limited = createRateLimiter({ limit: 2, windowMs: 1000, now: () => t });
    expect(limited("ip")).toBe(false);
    expect(limited("ip")).toBe(false);
    expect(limited("ip")).toBe(true);
    expect(limited("other")).toBe(false); // keys are independent
    t = 1000;
    expect(limited("ip")).toBe(false);
  });

  it("does not count rejected attempts, so retrying doesn't extend the block", () => {
    let t = 0;
    const limited = createRateLimiter({ limit: 1, windowMs: 1000, now: () => t });
    limited("ip");
    t = 500;
    expect(limited("ip")).toBe(true);
    t = 1000;
    expect(limited("ip")).toBe(false);
  });
});

describe("createRateLimiter memory bounds", () => {
  it("forgets idle clients once a whole window has passed", () => {
    let t = 0;
    const limited = createRateLimiter({ limit: 1, windowMs: 1000, now: () => t });
    expect(limited("a")).toBe(false);
    expect(limited("a")).toBe(true);
    t = 1000; // the sweep runs: "a" has been idle a whole window
    expect(limited("b")).toBe(false);
    expect(limited("a")).toBe(false);
  });

  it("keeps at most maxKeys clients, dropping the least recent", () => {
    const t = 0;
    const limited = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2, now: () => t });
    limited("a");
    limited("b");
    limited("a"); // "a" is now the most recent (and blocked)
    limited("c"); // over the cap: "b" is dropped
    expect(limited("a")).toBe(true);
    expect(limited("b")).toBe(false); // forgotten, so allowed again
  });

  it("uses the real clock by default", () => {
    const limited = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limited("x")).toBe(false);
    expect(limited("x")).toBe(true);
  });
});
