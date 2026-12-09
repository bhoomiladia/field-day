import { describe, expect, it } from "vitest";
import { logEntryFor, readNdjson, summarize } from "@/components/planner/events";
import type { AgentEvent, IssueRecord } from "@/lib/types";

const issue = (severity: IssueRecord["severity"]): IssueRecord => ({
  id: `R-${severity}`,
  deliverable: "budget",
  severity,
  source: "rule",
  check: "c",
  message: `${severity} problem`,
  fix: "f",
  round: 1,
  status: "open",
});

/** A stream that delivers `text` in the given chunk sizes, to test lines split across chunks. */
function streamOf(text: string, sizes: number[]): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(c) {
      let at = 0;
      for (const n of sizes) {
        c.enqueue(bytes.slice(at, at + n));
        at += n;
      }
      if (at < bytes.length) c.enqueue(bytes.slice(at));
      c.close();
    },
  });
}

describe("logEntryFor", () => {
  it("logs a status message under the agent that sent it", () => {
    expect(logEntryFor({ type: "status", agent: "devil", message: "Checking" }, "INR")).toEqual({
      agent: "devil",
      kind: "status",
      title: "Checking",
    });
  });

  it("counts serious issues separately when a review fails", () => {
    const ev: AgentEvent = {
      type: "review",
      round: 1,
      issues: [issue("blocker"), issue("minor"), issue("minor")],
      passed: false,
      ruleChecks: 40,
    };
    const e = logEntryFor(ev, "INR")!;
    expect(e.kind).toBe("flag");
    expect(e.title).toBe("Review 1: 3 issues to fix (1 serious) · 40 rule checks + AI review");
    expect(e.detail?.[0]).toBe("BLOCKER · rule check · blocker problem");
  });

  it("says a passing review kept its minor notes as risks, with correct plurals", () => {
    const one = logEntryFor({ type: "review", round: 2, issues: [issue("minor")], passed: true, ruleChecks: 10 }, "INR")!;
    expect(one.title).toBe("Review 2 passed: no blockers or major issues (1 minor note kept as risks)");
    const none = logEntryFor({ type: "review", round: 1, issues: [], passed: true, ruleChecks: 10 }, "INR")!;
    expect(none.title).toMatch(/every rule check and the risk review are clean/);
  });

  it("puts the before → after diff of a fix in the detail lines", () => {
    const ev: AgentEvent = {
      type: "fixed",
      round: 1,
      deliverable: "budget",
      before: { lines: [{ category: "Food", amount: 1000, notes: "" }], reserve: 100 },
      after: { lines: [{ category: "Food", amount: 900, notes: "" }], reserve: 200 },
    };
    const e = logEntryFor(ev, "INR")!;
    expect(e.kind).toBe("fixed");
    expect(e.detail?.length).toBeGreaterThan(0);
    expect(e.detail?.join(" ")).toMatch(/Food/);
  });

  it("does not log error events (the caller throws them)", () => {
    expect(logEntryFor({ type: "error", message: "boom" }, "INR")).toBeNull();
  });

  it("summarizes each deliverable in one line", () => {
    expect(summarize({ deliverable: "schedule", data: [{ start: "10:00", end: "11:00", title: "a", owner: "", notes: "" }] }, "INR")).toBe(
      "schedule with 1 slot, 10:00–11:00",
    );
    expect(summarize({ deliverable: "checklist", data: [] }, "INR")).toBe("checklist of 0 dated tasks");
    expect(summarize({ deliverable: "budget", data: { lines: [{ category: "Food", amount: 5, notes: "" }], reserve: 1 } }, "INR")).toBe(
      "budget split into 1 line + ₹1 reserve",
    );
  });
});

describe("readNdjson", () => {
  const a: AgentEvent = { type: "status", agent: "mastermind", message: "héllo ₹" };
  const b: AgentEvent = { type: "sendback", round: 1, deliverables: ["budget"], issueIds: ["x"] };

  it("handles lines and multi-byte characters split across chunks", async () => {
    const text = `${JSON.stringify(a)}\n\n${JSON.stringify(b)}\n`;
    const seen: AgentEvent[] = [];
    const finished = await readNdjson(streamOf(text, [7, 3, 25, 1, 2]), (ev) => seen.push(ev));
    expect(seen).toEqual([a, b]);
    expect(finished).toBe(false); // no "final" event: the caller reports an incomplete plan
  });

  it("reads a last line with no trailing newline and reports a finished plan", async () => {
    const final = { type: "final", result: { stats: {} } } as unknown as AgentEvent;
    const seen: AgentEvent[] = [];
    const finished = await readNdjson(streamOf(`${JSON.stringify(a)}\n${JSON.stringify(final)}`, [10]), (ev) => seen.push(ev));
    expect(seen.map((e) => e.type)).toEqual(["status", "final"]);
    expect(finished).toBe(true);
  });
});

describe("logEntryFor, every event kind", () => {
  it("summarizes an empty schedule without a time span", () => {
    expect(summarize({ deliverable: "schedule", data: [] }, "INR")).toBe("schedule with 0 slots");
  });

  it("logs the brief with one detail line per step", () => {
    const entry = logEntryFor(
      {
        type: "brief",
        brief: {
          title: "Riya's party",
          understanding: "u",
          startTime: "17:00",
          endTime: "21:00",
          reservePercent: 10,
          assumptions: [],
          steps: [{ id: "S1", deliverable: "schedule", title: "Run of show", instructions: "Plan it", assignee: "workhorse" }],
        },
      },
      "INR",
    );
    expect(entry?.title).toBe('Planned "Riya\'s party" (17:00–21:00, 10% reserve) and assigned 1 step to Analyst');
    expect(entry?.detail).toEqual(["S1 → Analyst · Run of show: Plan it"]);
  });

  it("logs a send-back with how many fix requests went with it", () => {
    const entry = logEntryFor({ type: "sendback", round: 1, deliverables: ["budget", "checklist"], issueIds: ["R-1"] }, "INR");
    expect(entry).toEqual({ agent: "devil", kind: "sendback", title: "Sent the budget, checklist back to Analyst with 1 fix request" });
  });

  it("does not split out serious issues when every issue is serious, and labels AI issues", () => {
    const ai = { ...issue("major"), source: "ai" as const };
    const entry = logEntryFor({ type: "review", round: 2, issues: [ai], passed: false, ruleChecks: 30 }, "INR");
    expect(entry?.title).toBe("Review 2: 1 issue to fix · 30 rule checks + AI review");
    expect(entry?.detail).toEqual(["MAJOR · AI review · major problem"]);
  });

  it("logs the sign-off with the run's numbers", () => {
    const result = { stats: { rounds: 1, issuesFixed: 2, issuesRaised: 3 } } as unknown as Extract<AgentEvent, { type: "final" }>["result"];
    expect(logEntryFor({ type: "final", result }, "INR")?.title).toBe("Signed off after 1 review round: 2 of 3 issues fixed");
  });
});

describe("readNdjson, unreadable lines", () => {
  it("rejects a line that is not an event", async () => {
    for (const line of ['{"no":"type"}', "[1,2]", '{"type":3}']) {
      await expect(readNdjson(streamOf(`${line}\n`, [line.length + 1]), () => undefined)).rejects.toThrow("unreadable update");
    }
  });
});
