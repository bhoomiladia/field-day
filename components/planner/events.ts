// Turns the API's NDJSON event stream into agent-room log entries. Pure functions, so they can be tested.

import type { LogEntry } from "@/components/AgentRoom";
import { diffDeliverable } from "@/lib/export";
import { money } from "@/lib/format";
import type { AgentEvent, Budget, ChecklistItem, Currency, Deliverable, Plan, ScheduleItem } from "@/lib/types";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function summarize(d: Deliverable, data: Plan[Deliverable], c: Currency): string {
  if (d === "schedule") {
    const s = data as ScheduleItem[];
    return `schedule with ${plural(s.length, "slot")}${s.length ? `, ${s[0].start}–${s[s.length - 1].end}` : ""}`;
  }
  if (d === "budget") {
    const b = data as Budget;
    return `budget split into ${plural(b.lines.length, "line")} + ${money(b.reserve, c)} reserve`;
  }
  return `checklist of ${plural((data as ChecklistItem[]).length, "dated task")}`;
}

/** The log line for one event, or null for events that are not logged (errors are thrown by the caller). */
export function logEntryFor(ev: AgentEvent, c: Currency): Omit<LogEntry, "id"> | null {
  switch (ev.type) {
    case "status":
      return { agent: ev.agent, kind: "status", title: ev.message };
    case "brief":
      return {
        agent: "mastermind",
        kind: "brief",
        title: `Planned "${ev.brief.title}" (${ev.brief.startTime}–${ev.brief.endTime}, ${ev.brief.reservePercent}% reserve) and assigned ${ev.brief.steps.length} steps to Analyst`,
        detail: ev.brief.steps.map((s) => `${s.id} · ${s.title}: ${s.instructions}`),
      };
    case "step":
      return { agent: "workhorse", kind: "done", title: `Finished ${ev.stepId}: ${summarize(ev.deliverable, ev.data, c)}` };
    case "review": {
      const n = ev.issues.length;
      const serious = ev.issues.filter((i) => i.severity !== "minor").length;
      return {
        agent: "devil",
        kind: ev.passed ? "pass" : "flag",
        title: ev.passed
          ? n
            ? `Review ${ev.round} passed: no blockers or major issues (${plural(n, "minor note")} kept as risks)`
            : `Review ${ev.round} passed: every rule check and the risk review are clean`
          : `Review ${ev.round}: ${plural(n, "issue")} to fix${serious < n ? ` (${serious} serious)` : ""} · ${ev.ruleChecks} rule checks + AI review`,
        detail: ev.issues.slice(0, 8).map((i) => `${i.severity.toUpperCase()} · ${i.source === "rule" ? "rule check" : "AI review"} · ${i.message}`),
      };
    }
    case "sendback":
      return { agent: "devil", kind: "sendback", title: `Sent the ${ev.deliverables.join(", ")} back to Analyst with ${plural(ev.issueIds.length, "fix request")}` };
    case "fixed":
      return { agent: "workhorse", kind: "fixed", title: `Revised the ${ev.deliverable}`, detail: diffDeliverable(ev.deliverable, ev.before, ev.after, c) };
    case "final": {
      const { rounds, issuesFixed, issuesRaised } = ev.result.stats;
      return { agent: "devil", kind: "pass", title: `Signed off after ${plural(rounds, "review round")}: ${issuesFixed} of ${issuesRaised} issues fixed` };
    }
    default:
      return null;
  }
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
    const ev = JSON.parse(line) as AgentEvent;
    if (ev.type === "final") finished = true;
    onEvent(ev);
  };
  while (true) {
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
