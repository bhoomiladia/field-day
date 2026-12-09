import { describe, expect, it } from "vitest";
import { runTrio, sanitizeBrief } from "@/lib/orchestrator";
import { offlineAgents } from "@/lib/agents/offline";
import type { AgentEvent, EventInput, FinalResult } from "@/lib/types";
import { checkPlan } from "@/lib/validators";

const TODAY = "2026-12-09";

async function run(input: EventInput) {
  const events: AgentEvent[] = [];
  for await (const e of runTrio(input, TODAY, { forceOffline: true })) events.push(e);
  return { events, final: (events.find((e) => e.type === "final") as { result: FinalResult }).result };
}

describe("agent trio (offline agents)", () => {
  it("runs Mastermind → Workhorse → Devil's Advocate in order and returns a checked plan", async () => {
    const input: EventInput = { eventType: "Birthday party", date: "2026-12-20", budget: 25000, guests: 40, currency: "INR" };
    const { events, final } = await run(input);
    const types = events.map((e) => e.type);
    expect(types.indexOf("brief")).toBeLessThan(types.indexOf("step"));
    expect(types.indexOf("step")).toBeLessThan(types.indexOf("review"));
    expect(types.at(-1)).toBe("final");
    expect(final.plan.schedule.length).toBeGreaterThanOrEqual(3);
    expect(final.plan.checklist.length).toBeGreaterThanOrEqual(5);
    const blockers = checkPlan(final.plan, input, final.brief, TODAY).issues.filter((i) => i.severity === "blocker");
    expect(blockers).toEqual([]);
  });

  it("sends tight-budget work back and fixes it", async () => {
    // ₹30 per guest of food money: the reviewer should flag it and the budget gets revised.
    const input: EventInput = { eventType: "College fest", date: "2027-02-14", budget: 20000, guests: 500, currency: "INR", notes: "outdoor on the main lawn" };
    const { events, final } = await run(input);
    expect(events.some((e) => e.type === "sendback")).toBe(true);
    expect(events.some((e) => e.type === "fixed")).toBe(true);
    expect(final.stats.issuesFixed).toBeGreaterThan(0);
    expect(final.risks.length).toBeGreaterThan(0);
  });

  it("never exceeds the budget", async () => {
    const input: EventInput = { eventType: "Tech workshop", date: "2026-12-12", budget: 12345, guests: 60, currency: "USD" };
    const { final } = await run(input);
    const total = final.plan.budget.lines.reduce((s, l) => s + l.amount, 0) + final.plan.budget.reserve;
    expect(total).toBeLessThanOrEqual(input.budget);
  });
});

describe("sanitizeBrief", () => {
  it("repairs a malformed brief from the model", async () => {
    const input: EventInput = { eventType: "Workshop", date: "2027-01-10", budget: 50000, guests: 50, currency: "INR" };
    const fallback = await offlineAgents.mastermind(input, TODAY);
    const b = sanitizeBrief({ startTime: "25:00", endTime: "nope", reservePercent: 90, steps: [] }, fallback);
    expect(b.startTime).toBe(fallback.startTime);
    expect(b.reservePercent).toBe(15);
    expect(b.steps.map((s) => s.deliverable)).toEqual(["schedule", "budget", "checklist"]);
  });
});
