import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { offlineAgents } from "@/lib/agents/offline";
import type { Agents, ReviewOutput } from "@/lib/agents/types";
import { runTrio, similar, type RunOptions } from "@/lib/orchestrator";
import type { AgentEvent, EventInput, FinalResult, Issue } from "@/lib/types";
import { checkPlan } from "@/lib/validators";

const TODAY = "2026-12-09";
const input: EventInput = { eventType: "Birthday party", date: "2026-12-20", budget: 25000, guests: 40, currency: "INR" };

/** Model agents that behave like the offline ones, except where a test overrides a method. */
const agents = (over: Partial<Agents> = {}): Agents => ({ ...offlineAgents, ...over });
const model = (over: Partial<Agents> = {}): RunOptions["model"] => ({ agents: agents(over), provider: "groq", label: "test-model" });

async function run(opts: RunOptions, event: EventInput = input) {
  const events: AgentEvent[] = [];
  for await (const e of runTrio(event, TODAY, opts)) events.push(e);
  const final = events.at(-1);
  if (final?.type !== "final") throw new Error("no final event");
  return { events, result: final.result };
}

const statuses = (events: AgentEvent[]) => events.flatMap((e) => (e.type === "status" ? [e.message] : []));
const aiIssue = (over: Partial<Omit<Issue, "id" | "source">> = {}): Omit<Issue, "id" | "source"> => ({
  deliverable: "checklist",
  severity: "major",
  check: "permits",
  message: "No permit task for the venue",
  fix: "Add a task to get the venue permit",
  ...over,
});

let errorSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("runTrio with a model", () => {
  it("reports an AI run with its provider, model and call count", async () => {
    const { result } = await run({ model: model() });
    expect(result.stats).toMatchObject({ mode: "ai", provider: "groq", model: "test-model" });
    expect(result.stats.modelCalls).toBeGreaterThanOrEqual(5);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("falls back per step when the model fails, says so, and reports a mixed run", async () => {
    const work = vi.fn<Agents["work"]>().mockRejectedValueOnce(new Error("429 rate limited"));
    work.mockImplementation((step, ctx) => offlineAgents.work(step, ctx));
    const { events, result } = await run({ model: model({ work }) });
    expect(statuses(events).some((m) => m.startsWith("Model unavailable while working on"))).toBe(true);
    expect(result.stats.mode).toBe("mixed");
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("[field-day]"), "429 rate limited");
    // One failure does not trip the breaker: later steps still go to the model.
    expect(work.mock.calls.length).toBeGreaterThan(1);
  });

  it("stops calling the model after two failures in a row (circuit breaker)", async () => {
    const down = () => Promise.reject(new Error("model down"));
    const broken = model({ mastermind: down, work: down, fix: down, review: down });
    const { result } = await run({ model: broken });
    expect(result.stats.modelCalls).toBe(2);
    expect(result.stats.mode).toBe("mixed");
    expect(result.plan.schedule.length).toBeGreaterThan(0);
  });

  it("stops calling the model once the run's time budget is spent", async () => {
    const mastermind = vi.fn<Agents["mastermind"]>((ctx) => offlineAgents.mastermind(ctx));
    const work = vi.fn<Agents["work"]>((step, ctx) => offlineAgents.work(step, ctx));
    const realNow = Date.now.bind(Date);
    let calls = 0;
    // The run starts at the real time; every later reading is five minutes on.
    vi.spyOn(Date, "now").mockImplementation(() => (calls++ === 0 ? realNow() : realNow() + 300_000));
    const { result } = await run({ model: model({ mastermind, work }) });
    expect(mastermind).not.toHaveBeenCalled();
    expect(work).not.toHaveBeenCalled();
    expect(result.stats.modelCalls).toBe(0);
  });

  it("uses the configured provider when no agents are injected", async () => {
    vi.stubEnv("GROQ_API_KEY", "bad-key");
    vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
    vi.stubEnv("GROQ_FALLBACK_MODEL", "");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response("invalid key", { status: 401 }))),
    );
    const { result } = await run({});
    expect(result.stats).toMatchObject({ mode: "mixed", provider: "groq", modelCalls: 2 });
  });

  it("runs offline when no provider is configured", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    const { result } = await run({});
    expect(result.stats).toMatchObject({ mode: "offline", modelCalls: 0 });
    expect(result.stats.provider).toBeUndefined();
  });
});

describe("runTrio cancellation", () => {
  it("does not start when the signal is already aborted", async () => {
    const ctrl = new AbortController();
    ctrl.abort(new Error("gone"));
    await expect(run({ signal: ctrl.signal, model: model() })).rejects.toThrow("gone");
  });

  it("rethrows an abort during a model call instead of falling back", async () => {
    const ctrl = new AbortController();
    const work = vi.fn<Agents["work"]>(() => {
      ctrl.abort(new Error("client left"));
      return Promise.reject(new Error("fetch aborted"));
    });
    const offlineWork = vi.fn<Agents["work"]>((step, ctx) => offlineAgents.work(step, ctx));
    await expect(run({ signal: ctrl.signal, model: model({ work }), offline: agents({ work: offlineWork }) })).rejects.toThrow(
      "client left",
    );
    expect(offlineWork).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe("runTrio AI review", () => {
  it("records AI issues, caps later rounds to serious new ones, and drops repeats", async () => {
    const rounds: number[] = [];
    const review = vi.fn<Agents["review"]>((request) => {
      rounds.push(request.round);
      const out: ReviewOutput = { verdicts: [], risks: [], issues: [] };
      if (request.round === 1) {
        out.issues = [
          aiIssue(),
          aiIssue({ deliverable: "schedule", check: "buffer", message: "No buffer before cake", severity: "minor" }),
        ];
        out.risks = [{ risk: "Rain", likelihood: "high", mitigation: "Book a tent" }];
      } else {
        out.issues = [
          aiIssue({ message: "No permit task for the venue still" }), // a repeat of A-1
          aiIssue({ deliverable: "budget", check: "tips", message: "Tips for staff missing", severity: "minor" }), // minor: dropped after round 1
        ];
      }
      return Promise.resolve(out);
    });
    const { events, result } = await run({ model: model({ review }) });
    const ai = result.issues.filter((i) => i.source === "ai");
    expect(ai.map((i) => i.id)).toEqual(["A-1", "A-2"]);
    expect(ai.every((i) => i.status === "risk-noted")).toBe(true);
    expect(result.risks).toEqual([{ risk: "Rain", likelihood: "high", mitigation: "Book a tent" }]);
    expect(rounds[0]).toBe(1);
    const sendback = events.find((e) => e.type === "sendback");
    expect(sendback?.type === "sendback" && sendback.issueIds).toEqual(expect.arrayContaining(["A-1", "A-2"]));
  });

  it("marks an AI issue fixed when the reviewer confirms it", async () => {
    const review = vi.fn<Agents["review"]>((request) =>
      Promise.resolve(
        request.round === 1
          ? { verdicts: [], risks: [], issues: [aiIssue()] }
          : { verdicts: request.previous.map((p) => ({ id: p.id, resolved: true, note: "Permit task added" })), risks: [], issues: [] },
      ),
    );
    const { result } = await run({ model: model({ review }) });
    const fixed = result.issues.find((i) => i.id === "A-1");
    expect(fixed).toMatchObject({ status: "fixed", resolvedInRound: 2, note: "Permit task added" });
    expect(result.stats.issuesFixed).toBeGreaterThanOrEqual(1);
  });
});

describe("runTrio safety repair", () => {
  it("repairs hard failures left after the last review, so none reach the user", async () => {
    const clashing = [
      { start: "17:00", end: "18:30", title: "Games", owner: "Host", notes: "" },
      { start: "18:00", end: "19:00", title: "Cake", owner: "Host", notes: "" },
      { start: "19:00", end: "20:00", title: "Dinner", owner: "Caterer", notes: "" },
    ];
    const work = vi.fn<Agents["work"]>((step, ctx) =>
      step.deliverable === "schedule" ? Promise.resolve({ deliverable: "schedule", data: clashing }) : offlineAgents.work(step, ctx),
    );
    // The model "fixes" nothing, so the clash survives every review.
    const fix = vi.fn<Agents["fix"]>(() => Promise.resolve({}));
    const { events, result } = await run({ model: model({ work, fix }) });
    expect(statuses(events)).toContain("Out of revision rounds with hard failures left: applying the rule-based safety repair.");
    expect(events.some((e) => e.type === "fixed")).toBe(false);
    const clash = result.issues.find((i) => i.check === "schedule-clash");
    expect(clash).toMatchObject({ status: "fixed", note: "Auto-corrected by the safety repair." });
    const blockers = checkPlan(result.plan, input, result.brief, TODAY).issues.filter((i) => i.severity === "blocker");
    expect(blockers).toEqual([]);
    expect(result.stats.rounds).toBe(3);
  });

  it("orders issues by round, then severity", async () => {
    const { result } = await run({ forceOffline: true }, { ...input, budget: 4000, guests: 200, notes: "outdoor lawn" });
    const keys = result.issues.map((i: FinalResult["issues"][number]) => [i.round, ["blocker", "major", "minor"].indexOf(i.severity)]);
    const sorted = [...keys].sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
    expect(keys).toEqual(sorted);
  });
});

describe("similar", () => {
  it("treats issues sharing most of their words as the same", () => {
    expect(similar(new Set(["permit", "venue", "task"]), new Set(["permit", "venue", "task", "still"]))).toBe(true);
    expect(similar(new Set(["permit", "venue"]), new Set(["cake", "order"]))).toBe(false);
  });
});
