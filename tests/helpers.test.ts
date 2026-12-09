import { describe, expect, it } from "vitest";
import { buildIcs, diffDeliverable, planToText } from "@/lib/export";
import { similar } from "@/lib/orchestrator";
import { parseJSON, toJsonSchema } from "@/lib/schema";
import type { FinalResult } from "@/lib/types";

const result: FinalResult = {
  input: { eventType: "Birthday party", date: "2026-12-20", budget: 20000, guests: 30, currency: "INR" },
  brief: { title: "Riya's 8th, on the terrace", understanding: "", startTime: "17:00", endTime: "21:00", reservePercent: 10, assumptions: [], steps: [] },
  plan: {
    schedule: [{ start: "17:00", end: "18:00", title: "Games, music; snacks", owner: "Host", notes: "" }],
    budget: { lines: [{ category: "Food", amount: 18000, notes: "" }], reserve: 2000 },
    checklist: [{ task: "Order the cake", due: "2026-12-18", category: "Food", owner: "Host" }],
  },
  issues: [],
  risks: [{ risk: "Rain", likelihood: "medium", mitigation: "Tarp" }],
  stats: { rounds: 1, modelCalls: 5, ruleChecks: 40, issuesRaised: 0, issuesFixed: 0, ms: 1000, mode: "offline" },
};

describe("exports", () => {
  it("builds a valid calendar with timed slots and all-day tasks", () => {
    const ics = buildIcs(result, new Date("2026-12-09T04:00:00Z"));
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("DTSTART:20261220T170000");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261218");
    expect(ics).toContain("SUMMARY:Games\\, music\\; snacks"); // RFC 5545 escaping
    expect(ics.trim().endsWith("END:VCALENDAR")).toBe(true);
  });

  it("writes a plain-text plan with every section", () => {
    const text = planToText(result);
    for (const part of ["SCHEDULE", "BUDGET", "CHECKLIST", "RISKS", "[ ] 2026-12-18  Order the cake"]) expect(text).toContain(part);
  });

  it("describes budget fixes as before → after", () => {
    const changes = diffDeliverable(
      "budget",
      { lines: [{ category: "Food", amount: 21000, notes: "" }], reserve: 0 },
      { lines: [{ category: "Food", amount: 18000, notes: "" }], reserve: 2000 },
      "INR",
    );
    expect(changes).toContain("Food: ₹21,000 → ₹18,000");
    expect(changes.some((c) => c.startsWith("Reserve:"))).toBe(true);
  });
});

describe("model output helpers", () => {
  it("converts schemas to standard JSON Schema", () => {
    const js = toJsonSchema({ type: "OBJECT", properties: { n: { type: "INTEGER" }, tags: { type: "ARRAY", items: { type: "STRING" } } } });
    expect(js).toEqual({
      type: "object",
      properties: { n: { type: "integer" }, tags: { type: "array", items: { type: "string" } } },
      required: ["n", "tags"],
      additionalProperties: false,
    });
  });

  it("parses JSON wrapped in fences or stray text", () => {
    expect(parseJSON<{ a: number }>('```json\n{"a":1}\n```').a).toBe(1);
    expect(parseJSON<{ a: number }>('Here you go: {"a":2} hope that helps').a).toBe(2);
    expect(() => parseJSON("not json")).toThrow();
  });

  it("spots a reworded duplicate issue but not an unrelated one", () => {
    const a = "Event relies on terrace being covered; no plan if rain occurs.";
    const b = "The plan assumes the terrace is covered; no backup location or rain plan is scheduled.";
    expect(similar(a, b)).toBe(true);
    expect(similar(a, "Catering budget is too low for 400 guests.")).toBe(false);
  });
});
