// Runs the three agents as a team and streams what happens.
//
//   Chair (Mastermind) ──brief + steps──▶ Analyst (Workhorse) ──draft──▶ Examiner (Devil's Advocate)
//                                     ▲                       │
//                                     └──── send back fixes ◀─┘   (up to MAX_REVIEWS reviews)

import { llmAgents } from "./agents/llm";
import { offlineAgents } from "./agents/offline";
import type { Agents } from "./agents/types";
import { activeProvider, modelLabel } from "./llm";
import { overlapRatio, splitWords } from "./text";
import type { AgentEvent, AgentName, Brief, Deliverable, EventInput, Issue, IssueRecord, Plan, Risk, Step } from "./types";
import { money, toMinutes } from "./format";
import { holdBudget, holdChecklist, repairPlan } from "./guards";
import { checkPlan } from "./validators";

export const ORDER: Deliverable[] = ["schedule", "budget", "checklist"];
export const MAX_REVIEWS = 3; // first review + up to two fix-and-recheck rounds
/** New AI issues accepted per review: the first review may raise more; later ones mainly verify fixes. */
export const MAX_NEW_AI_ISSUES = { first: 5, later: 2 } as const;
/** Word overlap at which an AI issue counts as a repeat of a known one. */
export const DUPLICATE_ISSUE_OVERLAP = 0.35;

const SEVERITY_RANK = { blocker: 0, major: 1, minor: 2 } as const;

/** Keeps Mastermind's output usable: valid hours, sane reserve, one step per deliverable in order. */
export function sanitizeBrief(raw: Partial<Brief> | undefined, fallback: Brief): Brief {
  const b = raw ?? {};
  const s = toMinutes(String(b.startTime ?? ""));
  const e = toMinutes(String(b.endTime ?? ""));
  const hoursOk = s !== null && e !== null && e - s >= 60;
  const steps: Step[] = ORDER.map((d, i) => {
    const found = Array.isArray(b.steps) ? b.steps.find((x) => x?.deliverable === d && x.instructions) : undefined;
    const base = found ?? fallback.steps.find((x) => x.deliverable === d)!;
    return { id: `S${i + 1}`, deliverable: d, title: String(base.title).slice(0, 80), instructions: String(base.instructions).slice(0, 700) };
  });
  return {
    title: String(b.title || fallback.title).slice(0, 80),
    understanding: String(b.understanding || fallback.understanding).slice(0, 600),
    startTime: hoursOk ? b.startTime! : fallback.startTime,
    endTime: hoursOk ? b.endTime! : fallback.endTime,
    reservePercent: Math.min(15, Math.max(5, Math.round(Number(b.reservePercent) || fallback.reservePercent))),
    assumptions: (Array.isArray(b.assumptions) && b.assumptions.length ? b.assumptions : fallback.assumptions).slice(0, 5).map((a) => String(a).slice(0, 160)),
    steps,
  };
}

/** Rough stemmed word-overlap, used to drop AI issues that repeat a rule finding or an earlier issue. */
function words(s: string): Set<string> {
  return new Set(
    splitWords(s)
      .filter((w) => w.length > 3)
      .map((w) => w.replace(/(ing|ed|es|s)$/, "")),
  );
}
export function similar(a: string | Set<string>, b: string | Set<string>): boolean {
  const A = typeof a === "string" ? words(a) : a;
  const B = typeof b === "string" ? words(b) : b;
  return overlapRatio(A, B) >= DUPLICATE_ISSUE_OVERLAP;
}

function validAiIssue(i: unknown): i is Omit<Issue, "id" | "source"> {
  const x = i as Partial<Issue>;
  return !!x && ORDER.includes(x.deliverable as Deliverable) && ["blocker", "major", "minor"].includes(String(x.severity)) && !!x.message;
}

export async function* runTrio(input: EventInput, today: string, opts: { forceOffline?: boolean } = {}): AsyncGenerator<AgentEvent> {
  const t0 = Date.now();
  const provider = opts.forceOffline ? null : activeProvider();
  const useAI = provider !== null;
  let modelCalls = 0;
  let fallbacks = 0;
  const queue: AgentEvent[] = [];

  /** Calls the AI agent; if the model fails, the rule-based agent does that step instead. */
  async function call<T>(agent: AgentName, label: string, pick: (a: Agents) => Promise<T>): Promise<T> {
    if (!useAI) return pick(offlineAgents);
    modelCalls++;
    try {
      return await pick(llmAgents);
    } catch (err) {
      fallbacks++;
      console.error(`[field-day] ${label} failed:`, err instanceof Error ? err.message : err);
      queue.push({ type: "status", agent, message: `Model unavailable while ${label}; the rule-based fallback did this step.` });
      return pick(offlineAgents);
    }
  }
  function* flush(): Generator<AgentEvent> {
    while (queue.length) yield queue.shift()!;
  }

  // 1. Mastermind
  yield { type: "status", agent: "mastermind", message: `Reading the brief: ${input.eventType}, ${input.guests} guests, ${money(input.budget, input.currency)}.` };
  // The rule-based brief fills any gaps in the model's brief; offline, it *is* the brief (computed once, not twice).
  const fallbackBrief = await offlineAgents.mastermind(input, today);
  const raw = useAI ? await call("mastermind", "planning", (a) => a.mastermind(input, today)) : fallbackBrief;
  yield* flush();
  const brief = sanitizeBrief(raw, fallbackBrief);
  yield { type: "brief", brief };

  // 2. Workhorse completes each assigned step, in order (later steps see earlier work).
  let plan: Plan = { schedule: [], budget: { lines: [], reserve: 0 }, checklist: [] };
  for (const step of brief.steps) {
    yield { type: "status", agent: "workhorse", message: `${step.id}: ${step.title}` };
    const data = await call("workhorse", `working on ${step.deliverable}`, (a) => a.work(step, input, brief, plan, today));
    yield* flush();
    plan = { ...plan, [step.deliverable]: data };
    yield { type: "step", stepId: step.id, deliverable: step.deliverable, data };
  }

  // 3. Devil's Advocate reviews; flagged work goes back to Workhorse; repeat.
  const records = new Map<string, IssueRecord>();
  let risks: Risk[] = [];
  let ruleChecks = 0;
  let rounds = 0;
  let aiSeq = 0;

  for (let round = 1; round <= MAX_REVIEWS; round++) {
    rounds = round;
    const rule = checkPlan(plan, input, brief, today);
    ruleChecks += rule.count;
    yield {
      type: "status",
      agent: "devil",
      message: round === 1 ? `Review 1: ${rule.count} rule checks in code, then a risk review.` : `Review ${round}: re-checking the fixed plan (${rule.count} rule checks).`,
    };

    const previousAi = [...records.values()].filter((r) => r.source === "ai" && r.status === "open");
    const review = await call("devil", "reviewing", (a) => a.review(round, input, brief, plan, rule.facts, rule.issues, previousAi, today));
    yield* flush();

    // Verify earlier issues: rule issues by re-running code, AI issues by the reviewer's verdicts.
    const ruleIds = new Set(rule.issues.map((i) => i.id));
    const verdicts = new Map(review.verdicts.map((v) => [v.id, v]));
    for (const r of records.values()) {
      if (r.status !== "open") continue;
      if (r.source === "rule" && !ruleIds.has(r.id)) Object.assign(r, { status: "fixed", resolvedInRound: round });
      if (r.source === "ai") {
        const v = verdicts.get(r.id);
        if (v?.resolved) Object.assign(r, { status: "fixed", resolvedInRound: round, note: v.note });
      }
    }

    // Record new issues (and re-open any rule issue that came back).
    // Convergence: the first review may raise up to 5 AI issues; later reviews at most 2 new serious ones.
    // AI issues that repeat a rule finding or an earlier issue are dropped.
    // Word sets for known issues are built once per round, not once per comparison.
    const known = [...rule.issues, ...records.values()].map((k) => ({ ...k, words: words(`${k.check} ${k.message}`) }));
    const aiIssues: Issue[] = review.issues
      .filter(validAiIssue)
      .filter((i) => round === 1 || i.severity !== "minor")
      .filter((i) => {
        const w = words(`${i.check} ${i.message}`);
        return !known.some((k) => k.deliverable === i.deliverable && (k.check === i.check || similar(k.words, w)));
      })
      .slice(0, round === 1 ? MAX_NEW_AI_ISSUES.first : MAX_NEW_AI_ISSUES.later)
      .map((i) => ({ ...i, id: `A-${++aiSeq}`, source: "ai" as const }));
    for (const i of [...rule.issues, ...aiIssues]) {
      const existing = records.get(i.id);
      if (!existing) records.set(i.id, { ...i, round, status: "open" });
      else if (existing.status === "fixed") Object.assign(existing, { ...i, status: "open", resolvedInRound: undefined });
    }
    if (review.risks.length) risks = review.risks;

    const open = [...records.values()].filter((r) => r.status === "open");
    // Review 1 sends everything back (minor notes included); later reviews only chase blockers and majors.
    const actionable = open.filter((r) => round === 1 || r.severity !== "minor");
    const passed = actionable.length === 0;
    yield { type: "review", round, issues: open, passed, ruleChecks: rule.count };
    if (passed || round === MAX_REVIEWS) break;

    const targets = ORDER.filter((d) => actionable.some((r) => r.deliverable === d));
    yield { type: "sendback", round, deliverables: targets, issueIds: actionable.map((r) => r.id) };
    // One Workhorse pass fixes everything that was sent back (fewer model calls, consistent changes).
    const toFix = open.filter((r) => targets.includes(r.deliverable));
    yield { type: "status", agent: "workhorse", message: `Fixing the ${targets.join(" and ")}: ${toFix.length} issue(s).` };
    const before = plan;
    const revised = await call("workhorse", `fixing the ${targets.join(" and ")}`, (a) => a.fix(targets, toFix, input, brief, plan, today));
    yield* flush();
    plan = { ...plan, ...revised };
    // A budget fix may move money between lines, never drop the reserve below 5% or go over the total.
    const held = revised.budget ? holdBudget(plan.budget, before.budget, input.budget, input.currency) : null;
    if (held?.note) plan = { ...plan, budget: held.budget };
    // A checklist fix may reword or add tasks, never quietly drop one nobody flagged.
    const kept = revised.checklist ? holdChecklist(plan.checklist, before.checklist, toFix, plan.budget, before.budget) : null;
    if (kept?.note) plan = { ...plan, checklist: kept.checklist };
    for (const d of targets) {
      if (revised[d]) yield { type: "fixed", round, deliverable: d, before: before[d], after: plan[d] };
    }
    if (held?.note) yield { type: "status", agent: "devil", message: held.note };
    if (kept?.note) yield { type: "status", agent: "devil", message: kept.note };
  }

  // 4. Safety net: hard rule failures never reach the user.
  // The final check runs once; it is re-run only if the repair changed the plan.
  let repaired = false;
  let finalCheck = checkPlan(plan, input, brief, today);
  if (finalCheck.issues.some((i) => i.severity === "blocker")) {
    yield { type: "status", agent: "devil", message: "Out of revision rounds with hard failures left: applying the rule-based safety repair." };
    plan = repairPlan(plan, input, brief, today);
    repaired = true;
    finalCheck = checkPlan(plan, input, brief, today);
  }
  ruleChecks += finalCheck.count;
  const finalIds = new Set(finalCheck.issues.map((i) => i.id));
  for (const r of records.values()) {
    if (r.status !== "open") continue;
    if (r.source === "rule" && !finalIds.has(r.id)) Object.assign(r, { status: "fixed", resolvedInRound: rounds, note: repaired ? "Auto-corrected by the safety repair." : r.note });
    else if (r.source === "ai" || r.severity === "minor") r.status = "risk-noted";
  }

  const issues = [...records.values()].sort((a, b) => a.round - b.round || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  yield {
    type: "final",
    result: {
      input,
      brief,
      plan,
      issues,
      risks,
      stats: {
        rounds,
        modelCalls,
        ruleChecks,
        issuesRaised: issues.length,
        issuesFixed: issues.filter((i) => i.status === "fixed").length,
        ms: Date.now() - t0,
        mode: !useAI ? "offline" : fallbacks > 0 ? "mixed" : "ai",
        provider: provider ?? undefined,
        model: useAI ? (modelLabel() ?? undefined) : undefined,
      },
    },
  };
}
