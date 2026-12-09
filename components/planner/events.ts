// Turns the API's NDJSON event stream into agent-room log entries. Pure functions, so they can be tested.

import { diffDeliverable } from "@/lib/diff";
import { money } from "@/lib/format";
import type { AgentEvent, Currency, DeliverablePart } from "@/lib/types";
import type { LogEntry } from "./types";

/** Most detail lines shown under one review in the log. */
const MAX_REVIEW_DETAIL = 8;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A one-line summary of a finished deliverable. */
export function summarize(part: DeliverablePart, c: Currency): string {
  switch (part.deliverable) {
    case "schedule": {
      const first = part.data.at(0);
      const last = part.data.at(-1);
      const span = first && last ? `, ${first.start}–${last.end}` : "";
      return `schedule with ${plural(part.data.length, "slot")}${span}`;
    }
    case "budget":
      return `budget split into ${plural(part.data.lines.length, "line")} + ${money(part.data.reserve, c)} reserve`;
    case "checklist":
      return `checklist of ${plural(part.data.length, "dated task")}`;
  }
}

type ReviewEvent = Extract<AgentEvent, { type: "review" }>;

/** The log title for a review: passed (with or without minor notes), or what is left to fix. */
function reviewTitle(ev: ReviewEvent): string {
  const n = ev.issues.length;
  if (ev.passed && n) return `Review ${ev.round} passed: no blockers or major issues (${plural(n, "minor note")} kept as risks)`;
  if (ev.passed) return `Review ${ev.round} passed: every rule check and the risk review are clean`;
  const serious = ev.issues.filter((i) => i.severity !== "minor").length;
  const split = serious < n ? ` (${serious} serious)` : "";
  return `Review ${ev.round}: ${plural(n, "issue")} to fix${split} · ${ev.ruleChecks} rule checks + AI review`;
}

/** The log line for one event, or null for events that are not logged (errors are handled by the caller). */
export function logEntryFor(ev: AgentEvent, c: Currency): Omit<LogEntry, "id"> | null {
  switch (ev.type) {
    case "status":
      return { agent: ev.agent, kind: "status", title: ev.message };
    case "brief": {
      const { title, startTime, endTime, reservePercent, steps } = ev.brief;
      return {
        agent: "mastermind",
        kind: "brief",
        title: `Planned "${title}" (${startTime}–${endTime}, ${reservePercent}% reserve) and assigned ${plural(steps.length, "step")} to Analyst`,
        detail: steps.map((s) => `${s.id} → Analyst · ${s.title}: ${s.instructions}`),
      };
    }
    case "step":
      return { agent: "workhorse", kind: "done", title: `Finished ${ev.stepId}: ${summarize(ev, c)}` };
    case "review":
      return {
        agent: "devil",
        kind: ev.passed ? "pass" : "flag",
        title: reviewTitle(ev),
        detail: ev.issues
          .slice(0, MAX_REVIEW_DETAIL)
          .map((i) => `${i.severity.toUpperCase()} · ${i.source === "rule" ? "rule check" : "AI review"} · ${i.message}`),
      };
    case "sendback":
      return {
        agent: "devil",
        kind: "sendback",
        title: `Sent the ${ev.deliverables.join(", ")} back to Analyst with ${plural(ev.issueIds.length, "fix request")}`,
      };
    case "fixed":
      return { agent: "workhorse", kind: "fixed", title: `Revised the ${ev.deliverable}`, detail: diffDeliverable(ev, c) };
    case "final": {
      const { rounds, issuesFixed, issuesRaised } = ev.result.stats;
      return {
        agent: "devil",
        kind: "pass",
        title: `Signed off after ${plural(rounds, "review round")}: ${issuesFixed} of ${issuesRaised} issues fixed`,
      };
    }
    case "error":
      return null;
  }
}

/** One NDJSON line as an event. The stream comes from our own route, so only the shape's tag is checked. */
function parseEvent(line: string): AgentEvent {
  const value: unknown = JSON.parse(line);
  if (typeof value !== "object" || value === null || !("type" in value) || typeof value.type !== "string") {
    throw new Error("The planner sent an unreadable update. Please try again.");
  }
  return value as AgentEvent;
}

/**
 * Reads a newline-delimited JSON stream and calls onEvent for each event, in order.
 * Returns true if the stream ended with a "final" event (a complete plan).
 */
export async function readNdjson(body: ReadableStream<Uint8Array>, onEvent: (ev: AgentEvent) => void): Promise<boolean> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let finished = false;
  const emit = (line: string) => {
    if (!line.trim()) return;
    const ev = parseEvent(line);
    if (ev.type === "final") finished = true;
    onEvent(ev);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? ""; // the last piece may be an incomplete line
    lines.forEach(emit);
  }
  emit(buf + decoder.decode());
  return finished;
}
