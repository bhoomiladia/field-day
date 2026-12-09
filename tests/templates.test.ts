import { describe, expect, it } from "vitest";
import { FOOD_FLOOR, HOURS, type Kind, SEGMENTS, SHARES, kindOf } from "@/lib/agents/templates";
import { toMinutes } from "@/lib/format";
import { MIN_EVENT_MINUTES, MIN_SCHEDULE_SLOTS } from "@/lib/limits";
import { CURRENCIES } from "@/lib/types";

const KINDS: Kind[] = ["fest", "workshop", "wedding", "party", "general"];

describe("kindOf", () => {
  it.each([
    ["College tech fest", "fest"],
    ["Hackathon", "fest"],
    ["Annual SUMMIT", "fest"],
    ["Department seminar", "workshop"],
    ["React meetup", "workshop"],
    ["Wedding reception", "wedding"],
    ["Engagement dinner", "wedding"],
    ["Baby shower", "party"],
    ["Farewell", "party"],
    ["Birthday party", "party"],
    ["Book club", "general"],
    ["", "general"],
  ] as const)("%j is a %s", (eventType, kind) => {
    expect(kindOf(eventType)).toBe(kind);
  });
});

describe("templates", () => {
  it.each(KINDS)("%s: budget shares sum to 100 and every share is positive", (kind) => {
    const rows = SHARES[kind];
    expect(rows.reduce((s, r) => s + r.pct, 0)).toBe(100);
    for (const r of rows) expect(r.pct).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.category.toLowerCase())).size).toBe(rows.length);
  });

  it.each(KINDS)("%s: at least MIN_SCHEDULE_SLOTS segments, all with positive weight", (kind) => {
    expect(SEGMENTS[kind].length).toBeGreaterThanOrEqual(MIN_SCHEDULE_SLOTS);
    for (const s of SEGMENTS[kind]) expect(s.weight).toBeGreaterThan(0);
  });

  it.each(KINDS)("%s: event hours are readable and span at least MIN_EVENT_MINUTES", (kind) => {
    const [start, end] = HOURS[kind].map(toMinutes);
    expect(start).not.toBeNull();
    expect(end).not.toBeNull();
    expect((end ?? 0) - (start ?? 0)).toBeGreaterThanOrEqual(MIN_EVENT_MINUTES);
  });

  it("has a positive food floor for every currency", () => {
    for (const c of CURRENCIES) expect(FOOD_FLOOR[c]).toBeGreaterThan(0);
  });
});
