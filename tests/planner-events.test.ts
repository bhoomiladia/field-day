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
