import { describe, expect, it } from "vitest";
import { offlineAgents } from "@/lib/agents/offline";
import type { PlanContext, RunContext } from "@/lib/agents/types";
import { daysBetween } from "@/lib/format";
import { EMPTY_PLAN, withPart } from "@/lib/plan";
import type { EventInput, Issue, Plan } from "@/lib/types";

const TODAY = "2026-12-09";

/** A whole offline plan for this event: the brief and each deliverable, as the orchestrator would build it. */
async function planFor(input: EventInput, today = TODAY): Promise<PlanContext> {
  const ctx: RunContext = { input, today };
  const brief = await offlineAgents.mastermind(ctx);
  let plan: Plan = EMPTY_PLAN;
  for (const step of brief.steps) plan = withPart(plan, await offlineAgents.work(step, { ...ctx, brief, plan }));
  return { ...ctx, brief, plan };
}

const issue = (over: Partial<Issue>): Issue => ({
  id: "A-1",
  deliverable: "checklist",
  severity: "major",
  source: "ai",
  check: "x",
  message: "m",
  fix: "f",
  ...over,
});

const party: EventInput = { eventType: "Birthday party", date: "2026-12-30", budget: 25000, guests: 30, currency: "INR" };

describe("offline Mastermind", () => {
  it("keeps a bigger reserve for big crowds", async () => {
    expect((await offlineAgents.mastermind({ input: party, today: TODAY })).reservePercent).toBe(10);
    expect((await offlineAgents.mastermind({ input: { ...party, guests: 400 }, today: TODAY })).reservePercent).toBe(12);
  });
});

describe("offline Analyst", () => {
  it("plans the template for the event's kind, with booking tasks per budget line", async () => {
    const { plan } = await planFor({ eventType: "Wedding reception", date: "2027-03-01", budget: 900000, guests: 250, currency: "INR" });
    expect(plan.schedule.map((s) => s.title)).toContain("Ceremony");
    expect(plan.budget.lines.map((l) => l.category)).toContain("Catering");
    const tasks = plan.checklist.map((t) => t.task);
    expect(tasks).toContain("Design and send invitations");
    expect(tasks).toContain("Book and confirm headcount for catering");
  });

  it("never dates a task in the past, even for an event tomorrow", async () => {
    const { plan } = await planFor({ ...party, date: "2026-12-10" });
    expect(plan.checklist.every((t) => daysBetween(TODAY, t.due) >= 0)).toBe(true);
  });

  it("revises only the deliverables it was asked to fix", async () => {
    const ctx = await planFor(party);
    expect(Object.keys(await offlineAgents.fix({ deliverables: ["schedule"], issues: [] }, ctx))).toEqual(["schedule"]);
  });

  it("adds the task each checklist issue asks for, once", async () => {
    const ctx = await planFor({ ...party, guests: 150, notes: "outdoor garden" });
    const before = ctx.plan.checklist.length;
    const issues = [
      issue({ check: "crowd-safety" }),
      issue({ check: "weather-backup" }),
      issue({ check: "checklist-size" }),
      issue({ check: "checklist-coverage", message: 'No task books or buys "Return gifts".' }),
      issue({ check: "checklist-coverage", message: 'No task books or buys "Sparklers".' }),
      issue({ check: "checklist-coverage", message: "No quoted category here." }),
      issue({ check: "tone" }),
    ];
    // Make "Return gifts" look already covered, so only "Sparklers" gets a new task.
    const plan = { ...ctx.plan, checklist: ctx.plan.checklist.filter((t) => !/return gifts/i.test(t.task)) };
    plan.checklist.push({ task: "Pick return gifts", due: TODAY, category: "Return gifts", owner: "Host" });
    const { checklist } = await offlineAgents.fix({ deliverables: ["checklist"], issues }, { ...ctx, plan });
    const tasks = checklist?.map((t) => t.task) ?? [];
    expect(tasks).toContain("Arrange first aid kit and a safety volunteer");
    expect(tasks).toContain("Book a tent/canopy or indoor rain backup");
    expect(tasks).toContain("Walk through the venue and test equipment");
    expect(tasks).toContain("Book / buy sparklers");
    expect(tasks.filter((t) => /return gifts/i.test(t))).toHaveLength(1);
    expect(tasks.length).toBe(before + 4);
  });

  it("moves money into food only when food per guest was flagged, and keeps the total", async () => {
    const ctx = await planFor({ ...party, budget: 9000, guests: 80 });
    const food = (p: Partial<Plan>) => p.budget?.lines.find((l) => /food/i.test(l.category))?.amount ?? 0;
    const total = (p: Partial<Plan>) => (p.budget?.lines.reduce((s, l) => s + l.amount, 0) ?? 0) + (p.budget?.reserve ?? 0);

    const unflagged = await offlineAgents.fix({ deliverables: ["budget"], issues: [issue({ deliverable: "budget", check: "x" })] }, ctx);
    expect(food(unflagged)).toBe(food(ctx.plan));

    const flagged = await offlineAgents.fix(
      { deliverables: ["budget"], issues: [issue({ deliverable: "budget", check: "food-per-guest" })] },
      ctx,
    );
    expect(food(flagged)).toBeGreaterThan(food(ctx.plan));
    expect(total(flagged)).toBe(total(ctx.plan));
  });

  it("leaves a budget with no food line alone", async () => {
    const ctx = await planFor(party);
    const plan = { ...ctx.plan, budget: { lines: [{ category: "Venue", amount: 22500, notes: "" }], reserve: 2500 } };
    const out = await offlineAgents.fix(
      { deliverables: ["budget"], issues: [issue({ deliverable: "budget", check: "food-per-guest" })] },
      { ...ctx, plan },
    );
    expect(out.budget).toEqual(plan.budget);
  });
});

describe("offline Examiner", () => {
  it("flags missing first aid for a big crowd and missing rain backup outdoors", async () => {
    const ctx = await planFor({ ...party, guests: 200, notes: "on the rooftop terrace" });
    const plan = {
      ...ctx.plan,
      checklist: ctx.plan.checklist.filter((t) => !/first aid|safety|security|rain|tent|canopy|backup/i.test(t.task)),
    };
    const review = await offlineAgents.review({ round: 1, facts: [], ruleIssues: [], previous: [] }, { ...ctx, plan });
    expect(review.issues.map((i) => i.check)).toEqual(expect.arrayContaining(["crowd-safety", "weather-backup"]));
    expect(review.risks.length).toBeGreaterThan(0);
  });

  it("marks a previous issue resolved once the plan handles it", async () => {
    const ctx = await planFor({ ...party, guests: 200 });
    const previous = [{ ...issue({ id: "A-7", check: "crowd-safety" }), round: 1, status: "open" as const }];
    const review = await offlineAgents.review({ round: 2, facts: [], ruleIssues: [], previous }, ctx);
    expect(review.verdicts).toEqual([expect.objectContaining({ id: "A-7", resolved: true })]);
  });
});
