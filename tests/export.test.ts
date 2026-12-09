import { describe, expect, it } from "vitest";
import { runTrio } from "@/lib/orchestrator";
import { buildIcs, diffDeliverable, planToText } from "@/lib/export";
import type { AgentEvent, EventInput, FinalResult } from "@/lib/types";

const TODAY = "2026-12-09";
const input: EventInput = { eventType: "AI workshop, Chennai", date: "2027-01-15", budget: 60000, guests: 80, currency: "INR" };

async function plan(): Promise<FinalResult> {
  const events: AgentEvent[] = [];
  for await (const e of runTrio(input, TODAY, { forceOffline: true })) events.push(e);
  return (events.at(-1) as { type: "final"; result: FinalResult }).result;
}

describe("exports (ready to use)", () => {
  it("builds a valid calendar: one timed event per slot and one reminder per task", async () => {
    const result = await plan();
    const ics = buildIcs(result, new Date("2026-12-09T10:00:00Z"));
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(result.plan.schedule.length + result.plan.checklist.length);
    expect(ics).toContain("DTSTART:20270115T");
    expect(ics).toContain("AI workshop\\, Chennai"); // commas are escaped (RFC 5545)
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true); // long lines are folded
  });

  it("writes a plain-text plan with every section", async () => {
    const result = await plan();
    const text = planToText(result);
    for (const heading of ["SCHEDULE", "BUDGET", "CHECKLIST"]) expect(text).toContain(heading);
    expect(text).toContain(`Reserve: ₹`);
    expect(text.split("\n").filter((l) => l.startsWith("[ ] "))).toHaveLength(result.plan.checklist.length);
  });

  it("describes budget changes as before → after", () => {
    const before = { lines: [{ category: "Food", amount: 30000, notes: "" }], reserve: 3000 };
    const after = { lines: [{ category: "Food", amount: 27000, notes: "" }], reserve: 6000 };
    const lines = diffDeliverable("budget", before, after, "INR");
    expect(lines.join(" ")).toMatch(/Food.*30,000.*27,000/);
    expect(lines.join(" ")).toMatch(/Reserve.*3,000.*6,000/);
  });
});
