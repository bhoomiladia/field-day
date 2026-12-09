"use client";

// The live agent room: one card per agent, and the log of every hand-off.

import clsx from "clsx";
import { memo, useEffect, useMemo, useRef, type Ref } from "react";
import { AGENT_META } from "@/lib/agent-meta";
import { AGENT_NAMES, type AgentName } from "@/lib/types";
import type { LogEntry, LogKind, Phase } from "./types";

const KIND_LABEL: Record<LogKind, string> = {
  status: "",
  brief: "assigned",
  done: "delivered",
  flag: "flagged",
  pass: "approved",
  sendback: "sent back",
  fixed: "fixed",
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** How much each agent has done so far: steps assigned, deliverables handed in, reviews done. */
function countWork(log: LogEntry[]): Record<AgentName, number> {
  const c = { mastermind: 0, workhorse: 0, devil: 0 };
  for (const l of log) {
    if (l.agent === "mastermind" && l.kind === "brief") c.mastermind++;
    else if (l.agent === "workhorse" && (l.kind === "done" || l.kind === "fixed")) c.workhorse++;
    else if (l.agent === "devil" && (l.kind === "flag" || l.kind === "pass")) c.devil++;
  }
  return c;
}

/** The card's summary line while the agent isn't working. */
function workSummary(agent: AgentName, n: number): string {
  switch (agent) {
    case "mastermind":
      return n ? "Steps assigned" : "Waiting";
    case "workhorse":
      return `${plural(n, "deliverable")} handed in`;
    case "devil":
      return `${plural(n, "review")} done`;
  }
}

/** "working", "done" or "idle", for the card's status dot. */
function cardStatus(isActive: boolean, phase: Phase): "working" | "done" | "idle" {
  if (isActive) return "working";
  return phase === "done" ? "done" : "idle";
}

/** The latest milestone (not a status update), read out once by screen readers. */
function milestone(log: LogEntry[]): string {
  const last = log.findLast((l) => l.kind !== "status");
  if (!last) return "";
  const a = AGENT_META[last.agent];
  return `${a.name} ${KIND_LABEL[last.kind]}: ${last.title}`;
}

interface AgentRoomProps {
  log: LogEntry[];
  active: AgentName | null;
  activity: Partial<Record<AgentName, string>>;
  phase: Phase;
  /** The room's heading, which takes focus when a run starts. */
  headingRef?: Ref<HTMLHeadingElement>;
}

/** The three agent cards and the activity log. */
export function AgentRoom({ log, active, activity, phase, headingRef }: AgentRoomProps) {
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [log.length]);

  // One pass over the log, recomputed only when the log changes (not on every activity update).
  const counts = useMemo(() => countWork(log), [log]);
  const announcement = useMemo(() => milestone(log), [log]);

  return (
    <div className="no-print hairline border-t pt-12">
      <p className="kicker">Agent room · live</p>
      <h2 ref={headingRef} tabIndex={-1} className="display mt-3 text-3xl outline-none sm:text-4xl">
        Watch them work. <span className="text-ash">Every hand-off is logged.</span>
      </h2>

      <div className="mt-8 grid gap-3 md:grid-cols-3">
        {AGENT_NAMES.map((key) => {
          const isActive = active === key && phase === "running";
          return (
            <AgentCard
              key={key}
              agent={key}
              status={cardStatus(isActive, phase)}
              line={isActive ? activity[key] : workSummary(key, counts[key])}
            />
          );
        })}
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>
      <ol
        ref={listRef}
        tabIndex={0}
        data-lenis-prevent
        className="card mt-3 max-h-[440px] space-y-1 overflow-y-auto p-3 sm:p-4"
        aria-label="Agent activity log"
      >
        {log.map((entry) => (
          <LogRow key={entry.id} entry={entry} />
        ))}
        {phase === "running" && (
          <li className="flex items-center gap-2 px-2 py-2 text-xs text-ash">
            <span className="pulse h-1.5 w-1.5 rounded-full bg-paper" aria-hidden /> working…
          </li>
        )}
      </ol>
    </div>
  );
}

/** One agent: avatar, name and role, status dot, and what it is doing. */
function AgentCard({ agent, status, line }: { agent: AgentName; status: "working" | "done" | "idle"; line: string | undefined }) {
  const a = AGENT_META[agent];
  const working = status === "working";
  return (
    <div className={clsx("card p-4 transition", working && "border-paper/30")} aria-current={working ? "step" : undefined}>
      <div className="flex items-center gap-3">
        <span className={clsx("grid h-9 w-9 place-items-center rounded-full font-medium text-night", a.bg)} aria-hidden>
          {a.letter}
        </span>
        <div className="min-w-0">
          <p className="font-medium">
            {a.name} <span className="font-normal text-ash">({a.alias})</span>
          </p>
          <p className="truncate text-xs text-ash">{a.role}</p>
        </div>
        <span className="ml-auto flex items-center gap-1.5 text-xs text-ash">
          <span
            className={clsx("h-2 w-2 rounded-full", {
              [`${a.bg} pulse`]: working,
              "bg-rise": status === "done",
              "bg-line": status === "idle",
            })}
            aria-hidden
          />
          {status}
        </span>
      </div>
      <p className="mt-3 line-clamp-2 min-h-[2.5em] text-sm text-paper/80">{line}</p>
    </div>
  );
}

/** The colour of a log line's kind label. */
function kindColor(kind: LogKind, agentText: string): string {
  if (kind === "flag" || kind === "sendback") return "text-fall";
  return kind === "pass" ? "text-rise" : agentText;
}

/** One log row. Entries are append-only and never mutated, so memo skips re-rendering earlier rows on each new event. */
const LogRow = memo(function LogRow({ entry }: { entry: LogEntry }) {
  const a = AGENT_META[entry.agent];
  const quiet = entry.kind === "status";
  return (
    <li className={clsx("rise-in flex gap-3 rounded-lg px-2 py-2", !quiet && "bg-night/40")}>
      <span
        className={clsx(
          "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[0.7rem] font-medium",
          quiet ? ["border border-line", a.text] : [a.bg, "text-night"],
        )}
        aria-hidden
      >
        {a.letter}
      </span>
      <div className="min-w-0 flex-1">
        <p className={clsx("text-sm leading-snug", quiet ? "text-ash" : "text-paper")}>
          <span className="sr-only">
            {a.name} ({a.alias}):{" "}
          </span>
          {!quiet && (
            <span className={clsx("mr-2 font-mono text-[0.68rem] tracking-wider uppercase", kindColor(entry.kind, a.text))}>
              {KIND_LABEL[entry.kind]}
            </span>
          )}
          {entry.title}
        </p>
        {entry.detail && entry.detail.length > 0 && (
          <ul className="mt-1.5 space-y-1 border-l border-line pl-3">
            {[...new Set(entry.detail)].map((d) => (
              <li key={d} className="text-xs leading-relaxed text-ash">
                {d}
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
});
