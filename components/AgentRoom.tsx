"use client";

import { memo, useEffect, useMemo, useRef } from "react";
import type { AgentName } from "@/lib/types";

export interface LogEntry {
  id: number;
  agent: AgentName;
  kind: "status" | "brief" | "done" | "flag" | "pass" | "sendback" | "fixed";
  title: string;
  detail?: string[];
}

export const AGENTS: Record<AgentName, { name: string; alias: string; role: string; letter: string; color: string; ring: string }> = {
  mastermind: { name: "Chair", alias: "Mastermind", role: "Breaks the job into steps and assigns them", letter: "C", color: "text-mastermind", ring: "bg-mastermind" },
  workhorse: { name: "Analyst", alias: "Workhorse", role: "Builds the schedule, budget and checklist", letter: "A", color: "text-workhorse", ring: "bg-workhorse" },
  devil: { name: "Examiner", alias: "Devil's Advocate", role: "Checks for mistakes and risks, sends work back", letter: "E", color: "text-devil", ring: "bg-devil" },
};

const KIND_LABEL: Record<LogEntry["kind"], string> = {
  status: "",
  brief: "assigned",
  done: "delivered",
  flag: "flagged",
  pass: "approved",
  sendback: "sent back",
  fixed: "fixed",
};

export default function AgentRoom({
  log,
  active,
  activity,
  phase,
}: {
  log: LogEntry[];
  active: AgentName | null;
  activity: Partial<Record<AgentName, string>>;
  phase: "running" | "done" | "error" | "idle";
}) {
  const listRef = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [log.length]);

  // One pass over the log, recomputed only when the log changes (not on every activity update).
  const counts = useMemo(() => {
    const c = { mastermind: 0, workhorse: 0, devil: 0 };
    for (const l of log) {
      if (l.agent === "mastermind" && l.kind === "brief") c.mastermind++;
      else if (l.agent === "workhorse" && (l.kind === "done" || l.kind === "fixed")) c.workhorse++;
      else if (l.agent === "devil" && (l.kind === "flag" || l.kind === "pass")) c.devil++;
    }
    return c;
  }, [log]);

  return (
    <div className="border-t hairline pt-12 no-print">
      <p className="kicker">Agent room · live</p>
      <h2 className="display mt-3 text-3xl sm:text-4xl">
        Watch them work. <span className="text-ash">Every hand-off is logged.</span>
      </h2>

      <div className="mt-8 grid gap-3 md:grid-cols-3">
        {(Object.keys(AGENTS) as AgentName[]).map((key) => {
          const a = AGENTS[key];
          const isActive = active === key && phase === "running";
          const stat =
            key === "mastermind" ? (counts.mastermind ? "Steps assigned" : "Waiting") : key === "workhorse" ? `${counts.workhorse} deliverable${counts.workhorse === 1 ? "" : "s"} handed in` : `${counts.devil} review${counts.devil === 1 ? "" : "s"} done`;
          return (
            <div key={key} className={`card p-4 transition ${isActive ? "border-paper/30" : ""}`} aria-current={isActive ? "step" : undefined}>
              <div className="flex items-center gap-3">
                <span className={`grid h-9 w-9 place-items-center rounded-full ${a.ring} font-medium text-night`} aria-hidden>
                  {a.letter}
                </span>
                <div className="min-w-0">
                  <p className="font-medium">
                    {a.name} <span className="font-normal text-ash">({a.alias})</span>
                  </p>
                  <p className="truncate text-xs text-ash">{a.role}</p>
                </div>
                <span className="ml-auto flex items-center gap-1.5 text-xs text-ash">
                  <span className={`h-2 w-2 rounded-full ${isActive ? `${a.ring} pulse` : phase === "done" ? "bg-rise" : "bg-line"}`} aria-hidden />
                  {isActive ? "working" : phase === "done" ? "done" : "idle"}
                </span>
              </div>
              <p className="mt-3 line-clamp-2 min-h-[2.5em] text-sm text-paper/80">{isActive ? activity[key] : stat}</p>
            </div>
          );
        })}
      </div>

      <ol ref={listRef} className="card mt-3 max-h-[440px] space-y-1 overflow-y-auto p-3 sm:p-4" aria-live="polite" aria-label="Agent activity log">
        {log.map((entry) => (
          <LogRow key={entry.id} entry={entry} />
        ))}
        {phase === "running" && (
          <li className="flex items-center gap-2 px-2 py-2 text-xs text-ash">
            <span className="h-1.5 w-1.5 rounded-full bg-paper pulse" aria-hidden /> working…
          </li>
        )}
      </ol>
    </div>
  );
}

/** One log row. Entries are append-only and never mutated, so memo skips re-rendering earlier rows on each new event. */
const LogRow = memo(function LogRow({ entry }: { entry: LogEntry }) {
  const a = AGENTS[entry.agent];
  const quiet = entry.kind === "status";
  return (
    <li className={`rise-in flex gap-3 rounded-lg px-2 py-2 ${quiet ? "" : "bg-night/40"}`}>
      <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[0.7rem] font-medium ${quiet ? `border border-line ${a.color}` : `${a.ring} text-night`}`} aria-hidden>
        {a.letter}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-sm leading-snug ${quiet ? "text-ash" : "text-paper"}`}>
          <span className="sr-only">
            {a.name} ({a.alias}):{" "}
          </span>
          {!quiet && <span className={`mr-2 font-mono text-[0.68rem] uppercase tracking-wider ${entry.kind === "flag" || entry.kind === "sendback" ? "text-fall" : entry.kind === "pass" ? "text-rise" : a.color}`}>{KIND_LABEL[entry.kind]}</span>}
          {entry.title}
        </p>
        {entry.detail && entry.detail.length > 0 && (
          <ul className="mt-1.5 space-y-1 border-l border-line pl-3">
            {entry.detail.map((d, i) => (
              <li key={i} className="text-xs leading-relaxed text-ash">
                {d}
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
});
