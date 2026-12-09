import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Brief, EventInput, Issue, Plan, Step } from "@/lib/types";

// The model is mocked: these tests check that whatever it returns is cleaned up before the orchestrator sees it.
const generateJSON = vi.fn();
vi.mock("@/lib/providers", () => ({ generateJSON: (opts: unknown) => generateJSON(opts) }));

const { modelAgents } = await import("@/lib/agents/model");

const TODAY = "2026-12-09";
const input: EventInput = { eventType: "Birthday party", date: "2026-12-21", budget: 25000, guests: 35, currency: "INR" };
const step = (deliverable: Step["deliverable"]): Step => ({
  id: "S1",
  deliverable,
  title: "Do it",
  instructions: "Do it well",
  assignee: "workhorse",
});
const brief: Brief = {
  title: "Party",
  understanding: "A party",
  startTime: "15:00",
  endTime: "21:00",
  reservePercent: 10,
  assumptions: [],
  steps: [],
};
const empty: Plan = { schedule: [], budget: { lines: [], reserve: 0 }, checklist: [] };
const ctx = { input, today: TODAY, brief, plan: empty };
const issue: Issue = { id: "R-x", deliverable: "schedule", severity: "major", source: "rule", check: "x", message: "m", fix: "f" };

beforeEach(() => generateJSON.mockReset());

describe("modelAgents.work", () => {
  it("sorts the schedule and trims long text", async () => {
    generateJSON.mockResolvedValueOnce({
      items: [
        { start: "17:00", end: "18:00", title: "Cake", owner: "Host", notes: "" },
        { start: "15:00", end: "16:00", title: "  Setup  ", owner: "Host", notes: "x".repeat(500) },
      ],
    });
    const part = await modelAgents.work(step("schedule"), ctx);
    const out = part.data as Plan["schedule"];
    expect(out.map((s) => s.start)).toEqual(["15:00", "17:00"]);
    expect(out[0]!.title).toBe("Setup");
    expect(out[0]!.notes.length).toBe(240);
  });

  it("returns an empty list, not a crash, when the reply has no items", async () => {
    generateJSON.mockResolvedValueOnce(null);
    await expect(modelAgents.work(step("checklist"), ctx)).resolves.toEqual({ deliverable: "checklist", data: [] });
    generateJSON.mockResolvedValueOnce({ items: "not a list" });
    await expect(modelAgents.work(step("schedule"), ctx)).resolves.toEqual({ deliverable: "schedule", data: [] });
  });

  it("rounds budget amounts and never returns a negative reserve", async () => {
    generateJSON.mockResolvedValueOnce({ lines: [{ category: "Food", amount: "9000.6", notes: "" }], reserve: -50 });
    const out = (await modelAgents.work(step("budget"), ctx)).data as Plan["budget"];
    expect(out).toEqual({ lines: [{ category: "Food", amount: 9001, notes: "" }], reserve: 0 });
  });

  it("caps the output size per deliverable", async () => {
    generateJSON.mockResolvedValueOnce({ items: [] });
    await modelAgents.work(step("budget"), ctx);
    expect(generateJSON.mock.calls[0]![0].maxTokens).toBeGreaterThan(0);
  });
});

describe("modelAgents.fix", () => {
  it("returns only the deliverables the model actually sent back, cleaned", async () => {
    generateJSON.mockResolvedValueOnce({
      schedule: [
        { start: "16:00", end: "17:00", title: "B", owner: "Host", notes: "" },
        { start: "15:00", end: "16:00", title: "A", owner: "Host", notes: "" },
      ],
      // budget missing from the reply
    });
    const out = await modelAgents.fix({ deliverables: ["schedule", "budget"], issues: [issue] }, ctx);
    expect(Object.keys(out)).toEqual(["schedule"]);
    expect(out.schedule?.map((s) => s.title)).toEqual(["A", "B"]);
  });

  it("survives a null reply", async () => {
    generateJSON.mockResolvedValueOnce(null);
    await expect(modelAgents.fix({ deliverables: ["checklist"], issues: [issue] }, ctx)).resolves.toEqual({});
  });
});

describe("modelAgents.review", () => {
  it("caps issues at 5 and risks at 4, and treats missing lists as empty", async () => {
    const many = (n: number, make: (i: number) => object) => Array.from({ length: n }, (_, i) => make(i));
    generateJSON.mockResolvedValueOnce({
      verdicts: null,
      issues: many(9, (i) => ({ deliverable: "budget", severity: "minor", check: `c${i}`, message: "m", fix: "f" })),
      risks: many(7, () => ({ risk: "Rain", likelihood: "medium", mitigation: "Canopy" })),
    });
    const out = await modelAgents.review({ round: 1, facts: [], ruleIssues: [], previous: [] }, ctx);
    expect(out.verdicts).toEqual([]);
    expect(out.issues).toHaveLength(5);
    expect(out.risks).toHaveLength(4);
  });

  it("returns empty lists when the reply is not an object", async () => {
    generateJSON.mockResolvedValueOnce("nonsense");
    await expect(modelAgents.review({ round: 2, facts: [], ruleIssues: [], previous: [] }, ctx)).resolves.toEqual({
      verdicts: [],
      issues: [],
      risks: [],
    });
  });
});
