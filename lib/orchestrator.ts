// Runs the three agents as a team and streams what happens.
//
//   Chair (Mastermind) ──brief + steps──▶ Analyst (Workhorse) ──draft──▶ Examiner (Devil's Advocate)
//                                     ▲                       │
//                                     └──── send back fixes ◀─┘   (up to MAX_REVIEWS reviews)
//
// Each phase is an async generator that yields events for the agent room and returns its result,
// so the run reads top to bottom in runTrio().

import { modelAgents } from "./agents/model";
import { offlineAgents } from "./agents/offline";
import type { Agents, PlanContext, ReviewOutput, RunContext } from "./agents/types";
import { money } from "./format";
import { applyFix, repairPlan } from "./guards";
import { MAX_NEW_AI_ISSUES, MAX_REVIEWS } from "./limits";
import { EMPTY_PLAN, changeOf, withPart } from "./plan";
import { activeProvider, modelLabel } from "./providers";
import { overlapRatio, splitWords } from "./text";
import type { AgentEvent, AgentName, Brief, EventInput, FinalResult, Issue, IssueRecord, Plan, Provider, Risk, RunMode } from "./types";
import { DELIVERABLES, SEVERITIES } from "./types";
import { checkPlan } from "./validators";

/** Word overlap at which an AI issue counts as a repeat of a known one. */
const DUPLICATE_ISSUE_OVERLAP = 0.35;
/** After this many model failures in a row, the rest of the run uses the rule-based agents. */
const BREAKER_THRESHOLD = 2;
/** After this long, the rest of the run uses the rule-based agents, so it finishes inside the route's maxDuration. */
const MODEL_TIME_BUDGET_MS = 240_000;

/** How a run is set up. Tests inject agents and a provider; the route passes the request's abort signal. */
export interface RunOptions {
  /** Use the rule-based agents for every step. */
  forceOffline?: boolean;
  /** Stops the run (and any model call in flight) when the client goes away. */
  signal?: AbortSignal;
  /** The model-backed agents and their provider. Default: the configured provider, if any. */
  model?: { agents: Agents; provider: Provider; label?: string };
  /** The rule-based agents. Default: offlineAgents. */
  offline?: Agents;
}

/** Mutable bookkeeping for one run. */
interface Run extends RunContext {
  readonly startedAt: number;
  readonly model: RunOptions["model"] | null;
  readonly offline: Agents;
  modelCalls: number;
  fallbacks: number;
  failuresInARow: number;
}

/** Issue tracking across review rounds. */
interface ReviewState {
  plan: Plan;
  records: Map<string, IssueRecord>;
  risks: Risk[];
  ruleChecks: number;
  rounds: number;
  aiSeq: number;
}

/** The model-backed agents to use: injected, else the configured provider's, else none (offline). */
function pickModel(opts: RunOptions): Run["model"] {
  if (opts.forceOffline) return null;
  if (opts.model) return opts.model;
  const provider = activeProvider();
  return provider ? { agents: modelAgents, provider, label: modelLabel() ?? undefined } : null;
}

function createRun(input: EventInput, today: string, opts: RunOptions): Run {
  const model = pickModel(opts);
  return {
    input,
    today,
    signal: opts.signal,
    startedAt: Date.now(),
    model,
    offline: opts.offline ?? offlineAgents,
    modelCalls: 0,
    fallbacks: 0,
    failuresInARow: 0,
  };
}

/** True while the model should still be tried: configured, not tripped by repeated failures, within the time budget. */
function modelAvailable(run: Run): boolean {
  return run.model !== null && run.failuresInARow < BREAKER_THRESHOLD && Date.now() - run.startedAt < MODEL_TIME_BUDGET_MS;
}

/**
 * Calls the model-backed agent; if the model fails, the rule-based agent does that step instead and
 * a status event says so. Without a model, the rule-based agent is called directly.
 */
async function* call<T>(run: Run, agent: AgentName, label: string, pick: (agents: Agents) => Promise<T>): AsyncGenerator<AgentEvent, T> {
  run.signal?.throwIfAborted();
  if (!run.model || !modelAvailable(run)) return pick(run.offline);
  run.modelCalls++;
  try {
    const result = await pick(run.model.agents);
    run.failuresInARow = 0;
    return result;
  } catch (err) {
    run.signal?.throwIfAborted();
    run.fallbacks++;
    run.failuresInARow++;
    console.error(`[field-day] ${label} failed:`, err instanceof Error ? err.message : err);
    yield { type: "status", agent, message: `Model unavailable while ${label}; the rule-based fallback did this step.` };
    return pick(run.offline);
  }
}

// ---------------------------------------------------------------- 1. Mastermind

async function* planBrief(run: Run): AsyncGenerator<AgentEvent, Brief> {
  const { input } = run;
  yield {
    type: "status",
    agent: "mastermind",
    message: `Reading the brief: ${input.eventType}, ${input.guests} guests, ${money(input.budget, input.currency)}.`,
  };
  const brief = yield* call(run, "mastermind", "planning", (a) => a.mastermind(run));
  yield { type: "brief", brief };
  return brief;
}

// ---------------------------------------------------------------- 2. Workhorse

/** Workhorse completes each assigned step in order, so later steps see earlier work. */
async function* buildPlan(run: Run, brief: Brief): AsyncGenerator<AgentEvent, Plan> {
  let plan = EMPTY_PLAN;
  for (const step of brief.steps) {
    yield { type: "status", agent: "workhorse", message: `${step.id}: ${step.title}` };
    const ctx: PlanContext = { ...run, brief, plan };
    const part = yield* call(run, "workhorse", `working on ${step.deliverable}`, (a) => a.work(step, ctx));
    plan = withPart(plan, part);
    yield { type: "step", stepId: step.id, ...part };
  }
  return plan;
}

// ---------------------------------------------------------------- 3. Devil's Advocate

/** Rough stemmed word set, used to drop AI issues that repeat a rule finding or an earlier issue. */
function words(s: string): Set<string> {
  return new Set(
    splitWords(s)
      .filter((w) => w.length > 3)
      .map((w) => w.replace(/(ing|ed|es|s)$/, "")),
  );
}

/** True when two issue texts (or their word sets) say roughly the same thing. */
export function similar(a: string | Set<string>, b: string | Set<string>): boolean {
  const A = typeof a === "string" ? words(a) : a;
  const B = typeof b === "string" ? words(b) : b;
  return overlapRatio(A, B) >= DUPLICATE_ISSUE_OVERLAP;
}

const isOpen = (r: IssueRecord) => r.status === "open";

/** Marks open issues fixed: rule issues when the re-run checks no longer find them, AI issues by the reviewer's verdict. */
function resolveOpenIssues(
  records: Map<string, IssueRecord>,
  ruleIssues: Issue[],
  verdicts: ReviewOutput["verdicts"],
  round: number,
): void {
  const stillFailing = new Set(ruleIssues.map((i) => i.id));
  const resolved = new Map(verdicts.filter((v) => v.resolved).map((v) => [v.id, v.note]));
  for (const r of records.values()) {
    if (!isOpen(r)) continue;
    if (r.source === "rule" && !stillFailing.has(r.id)) Object.assign(r, { status: "fixed", resolvedInRound: round });
    if (r.source === "ai" && resolved.has(r.id)) Object.assign(r, { status: "fixed", resolvedInRound: round, note: resolved.get(r.id) });
  }
}

/**
 * New AI issues worth recording. For convergence the first review may raise MAX_NEW_AI_ISSUES.first;
 * later reviews at most MAX_NEW_AI_ISSUES.later, and only serious ones. Repeats of a known issue are dropped.
 */
function pickNewAiIssues(raised: ReviewOutput["issues"], known: Issue[], round: number, nextId: () => string): Issue[] {
  // Word sets for known issues are built once per round, not once per comparison.
  const knownWords = known.map((k) => ({ deliverable: k.deliverable, check: k.check, words: words(`${k.check} ${k.message}`) }));
  const isRepeat = (i: ReviewOutput["issues"][number]) => {
    const w = words(`${i.check} ${i.message}`);
    return knownWords.some((k) => k.deliverable === i.deliverable && (k.check === i.check || similar(k.words, w)));
  };
  return raised
    .filter((i) => round === 1 || i.severity !== "minor")
    .filter((i) => !isRepeat(i))
    .slice(0, round === 1 ? MAX_NEW_AI_ISSUES.first : MAX_NEW_AI_ISSUES.later)
    .map((i) => ({ ...i, id: nextId(), source: "ai" as const }));
}

/** Records new issues, and re-opens a fixed one that came back. */
function recordIssues(records: Map<string, IssueRecord>, issues: Issue[], round: number): void {
  for (const i of issues) {
    const existing = records.get(i.id);
    if (!existing) records.set(i.id, { ...i, round, status: "open" });
    else if (existing.status === "fixed") Object.assign(existing, { ...i, status: "open", resolvedInRound: undefined });
  }
}

/** The issues one round leaves open, and those of them worth sending back. */
interface RoundOutcome {
  open: IssueRecord[];
  actionable: IssueRecord[];
}

/** One review: rule checks in code, then the AI review; updates the issue records and reports what is open. */
async function* reviewRound(run: Run, brief: Brief, state: ReviewState, round: number): AsyncGenerator<AgentEvent, RoundOutcome> {
  const rule = checkPlan(state.plan, run.input, brief, run.today);
  state.ruleChecks += rule.count;
  state.rounds = round;
  const message =
    round === 1
      ? `Review 1: ${rule.count} rule checks in code, then a risk review.`
      : `Review ${round}: re-checking the fixed plan (${rule.count} rule checks).`;
  yield { type: "status", agent: "devil", message };

  const ctx: PlanContext = { ...run, brief, plan: state.plan };
  const previous = [...state.records.values()].filter((r) => r.source === "ai" && isOpen(r));
  const request = { round, facts: rule.facts, ruleIssues: rule.issues, previous };
  const review = yield* call(run, "devil", "reviewing", (a) => a.review(request, ctx));

  resolveOpenIssues(state.records, rule.issues, review.verdicts, round);
  const fresh = pickNewAiIssues(review.issues, [...rule.issues, ...state.records.values()], round, () => `A-${++state.aiSeq}`);
  recordIssues(state.records, [...rule.issues, ...fresh], round);
  if (review.risks.length) state.risks = review.risks;

  const open = [...state.records.values()].filter(isOpen);
  // Review 1 sends everything back (minor notes included); later reviews only chase blockers and majors.
  const actionable = open.filter((r) => round === 1 || r.severity !== "minor");
  yield { type: "review", round, issues: open, passed: actionable.length === 0, ruleChecks: rule.count };
  return { open, actionable };
}

/** Sends the flagged deliverables back; Workhorse fixes them in one pass, then the guards hold the limits. */
async function* fixRound(run: Run, brief: Brief, state: ReviewState, { open, actionable }: RoundOutcome): AsyncGenerator<AgentEvent> {
  const round = state.rounds;
  const targets = DELIVERABLES.filter((d) => actionable.some((r) => r.deliverable === d));
  yield { type: "sendback", round, deliverables: targets, issueIds: actionable.map((r) => r.id) };

  const toFix = open.filter((r) => targets.includes(r.deliverable));
  const names = targets.join(" and ");
  yield { type: "status", agent: "workhorse", message: `Fixing the ${names}: ${toFix.length} issue(s).` };
  const before = state.plan;
  const ctx: PlanContext = { ...run, brief, plan: before };
  const revised = yield* call(run, "workhorse", `fixing the ${names}`, (a) => a.fix({ deliverables: targets, issues: toFix }, ctx));

  const { plan, notes } = applyFix(before, revised, toFix, run.input);
  state.plan = plan;
  for (const d of targets) {
    if (revised[d]) yield { type: "fixed", round, ...changeOf(d, before, plan) };
  }
  for (const note of notes) yield { type: "status", agent: "devil", message: note };
}

/** Review, send back, fix, re-review: until a review passes or MAX_REVIEWS is reached. */
async function* reviewLoop(run: Run, brief: Brief, plan: Plan): AsyncGenerator<AgentEvent, ReviewState> {
  const state: ReviewState = { plan, records: new Map(), risks: [], ruleChecks: 0, rounds: 0, aiSeq: 0 };
  for (let round = 1; round <= MAX_REVIEWS; round++) {
    const outcome = yield* reviewRound(run, brief, state, round);
    if (outcome.actionable.length === 0 || round === MAX_REVIEWS) break;
    yield* fixRound(run, brief, state, outcome);
  }
  return state;
}

// ---------------------------------------------------------------- 4. Safety net and result

/**
 * Hard rule failures never reach the user: if blockers are left after the last review, the rule-based
 * repair fixes them. Then every issue gets its final status.
 */
async function* finish(run: Run, brief: Brief, state: ReviewState): AsyncGenerator<AgentEvent, FinalResult> {
  let check = checkPlan(state.plan, run.input, brief, run.today);
  const repaired = check.issues.some((i) => i.severity === "blocker");
  if (repaired) {
    yield {
      type: "status",
      agent: "devil",
      message: "Out of revision rounds with hard failures left: applying the rule-based safety repair.",
    };
    state.plan = repairPlan(state.plan, run.input, brief, run.today);
    check = checkPlan(state.plan, run.input, brief, run.today);
  }
  state.ruleChecks += check.count;

  const stillFailing = new Set(check.issues.map((i) => i.id));
  for (const r of state.records.values()) {
    if (!isOpen(r)) continue;
    if (r.source === "rule" && !stillFailing.has(r.id)) {
      Object.assign(r, {
        status: "fixed",
        resolvedInRound: state.rounds,
        note: repaired ? "Auto-corrected by the safety repair." : r.note,
      });
    } else if (r.source === "ai" || r.severity === "minor") {
      r.status = "risk-noted";
    }
  }
  return buildResult(run, brief, state);
}

const severityRank = (i: Issue) => SEVERITIES.indexOf(i.severity);

/** "offline" with no model, "mixed" if any step fell back to the rule-based agents, else "ai". */
function runMode(run: Run): RunMode {
  if (!run.model) return "offline";
  return run.fallbacks > 0 ? "mixed" : "ai";
}

function buildResult(run: Run, brief: Brief, state: ReviewState): FinalResult {
  const issues = [...state.records.values()].sort((a, b) => a.round - b.round || severityRank(a) - severityRank(b));
  return {
    input: run.input,
    brief,
    plan: state.plan,
    issues,
    risks: state.risks,
    stats: {
      rounds: state.rounds,
      modelCalls: run.modelCalls,
      ruleChecks: state.ruleChecks,
      issuesRaised: issues.length,
      issuesFixed: issues.filter((i) => i.status === "fixed").length,
      ms: Date.now() - run.startedAt,
      mode: runMode(run),
      provider: run.model?.provider,
      model: run.model?.label,
    },
  };
}

/**
 * Plans an event with the three agents and streams every hand-off: the brief, each deliverable,
 * every review, send-back and fix, and finally the checked plan. Always ends with a "final" event
 * unless `opts.signal` aborts, in which case it throws the abort reason.
 */
export async function* runTrio(input: EventInput, today: string, opts: RunOptions = {}): AsyncGenerator<AgentEvent> {
  const run = createRun(input, today, opts);
  const brief = yield* planBrief(run);
  const plan = yield* buildPlan(run, brief);
  const state = yield* reviewLoop(run, brief, plan);
  const result = yield* finish(run, brief, state);
  yield { type: "final", result };
}
