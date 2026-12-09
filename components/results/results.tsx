"use client";

// The checked plan: summary, exports, and a tab per deliverable plus the review log and risks.

import clsx from "clsx";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { FixRecord } from "@/components/planner/types";
import { buildIcs, planToText } from "@/lib/export";
import { money } from "@/lib/format";
import { PROVIDER_LABEL, type FinalResult, type RunStats } from "@/lib/types";
import { BudgetPanel } from "./budget-panel";
import { ChecklistPanel } from "./checklist-panel";
import { ReviewPanel } from "./review-panel";
import { RisksPanel } from "./risks-panel";
import { SchedulePanel } from "./schedule-panel";

type TabId = "schedule" | "budget" | "checklist" | "review" | "risks";

/** How long "Copied" stays before the button resets. */
const COPIED_MS = 1800;
/** How long a download's object URL is kept alive. */
const URL_TTL_MS = 1000;
const SLUG_MAX = 40;

/** Saves `body` as a file named `name`. */
function download(name: string, body: string, type: string): void {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), URL_TTL_MS);
}

/** A file-name-safe version of the plan title. */
export function slug(s: string): string {
  const cleaned = s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, SLUG_MAX);
  return cleaned || "event-plan";
}

/** Which agents produced the plan, e.g. "Groq · openai/gpt-oss-120b + rule-based fallback". */
export function modeLabel(stats: RunStats): string {
  if (stats.mode === "offline" || !stats.provider) return "Offline rule-based agents";
  const base = `${PROVIDER_LABEL[stats.provider]} · ${stats.model ?? "model"}`;
  return stats.mode === "mixed" ? `${base} + rule-based fallback` : base;
}

/** The tab to move to for an arrow, Home or End key, or null for any other key. */
function nextTab(key: string, index: number, count: number): number | null {
  switch (key) {
    case "ArrowRight":
      return (index + 1) % count;
    case "ArrowLeft":
      return (index + count - 1) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

type CopyState = "idle" | "copied" | "failed";

/** The plan as text on the clipboard, with a status that resets after a moment. */
function useCopy(text: () => string): [CopyState, () => Promise<void>] {
  const [state, setState] = useState<CopyState>("idle");
  useEffect(() => {
    if (state === "idle") return;
    const t = setTimeout(() => setState("idle"), COPIED_MS);
    return () => clearTimeout(t);
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return [state, copy];
}

const COPY_LABEL: Record<CopyState, string> = { idle: "Copy as text", copied: "Copied ✓", failed: "Copy failed" };
const COPY_STATUS: Record<CopyState, string> = {
  idle: "",
  copied: "Plan copied to the clipboard.",
  failed: "Could not copy. Your browser blocked clipboard access.",
};

/** The headline numbers of the run. */
function Stats({ stats }: { stats: RunStats }) {
  const items: [string, number][] = [
    ["Issues caught", stats.issuesRaised],
    ["Fixed before you saw them", stats.issuesFixed],
    ["Rule checks run", stats.ruleChecks],
    ["Review rounds", stats.rounds],
  ];
  return (
    <>
      <dl className="hairline mt-10 grid grid-cols-2 border-y sm:grid-cols-4">
        {items.map(([label, value], i) => (
          <div key={label} className={clsx("py-6", i % 2 === 1 && "border-l pl-5", i > 0 && "hairline sm:border-l sm:pl-5")}>
            <dt className="text-xs text-ash">{label}</dt>
            <dd className="display num mt-1 text-4xl sm:text-5xl">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-ash">
        {modeLabel(stats)} · {stats.modelCalls} model call{stats.modelCalls === 1 ? "" : "s"} · {(stats.ms / 1000).toFixed(1)}s
      </p>
    </>
  );
}

/** Calendar, text, print and JSON exports. */
function Exports({ result }: { result: FinalResult }) {
  const name = slug(result.brief.title);
  const [copy, doCopy] = useCopy(() => planToText(result));
  return (
    <div className="no-print mt-8 flex flex-wrap gap-2">
      <button type="button" className="btn btn-primary btn-sm" onClick={() => download(`${name}.ics`, buildIcs(result), "text/calendar")}>
        Add to calendar (.ics)
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => void doCopy()}>
        {COPY_LABEL[copy]}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}>
        Print / save PDF
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => download(`${name}.json`, JSON.stringify(result, null, 2), "application/json")}
      >
        Download JSON
      </button>
      <span role="status" className="sr-only">
        {COPY_STATUS[copy]}
      </span>
    </div>
  );
}

/** The checked plan. Takes focus when it appears, so screen-reader users land on it. */
export function Results({ result, fixes }: { result: FinalResult; fixes: FixRecord[] }) {
  const { input, brief, issues, risks, stats } = result;
  const [tab, setTab] = useState<TabId>("schedule");
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  const tabs: { id: TabId; label: string }[] = [
    { id: "schedule", label: "Schedule" },
    { id: "budget", label: "Budget" },
    { id: "checklist", label: "Checklist" },
    { id: "review", label: `Review log · ${issues.length}` },
    { id: "risks", label: `Risks · ${risks.length}` },
  ];

  return (
    <div className="hairline mt-16 border-t pt-12">
      <p className="print-only mb-4">
        {input.eventType} · {input.date} · {input.guests} guests · {money(input.budget, input.currency)}
      </p>
      <p className="kicker">Checked plan · ready to use</p>
      <h2 ref={headingRef} tabIndex={-1} className="display mt-3 text-4xl outline-none sm:text-5xl">
        {brief.title}
      </h2>
      <p className="mt-4 max-w-3xl text-lg leading-relaxed text-paper/80">{brief.understanding}</p>
      {brief.assumptions.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Assumptions">
          {[...new Set(brief.assumptions)].map((a) => (
            <li key={a} className="rounded-full border border-line px-3 py-1 text-xs text-ash">
              {a}
            </li>
          ))}
        </ul>
      )}

      <Stats stats={stats} />
      <Exports result={result} />

      <TabList tabs={tabs} current={tab} onSelect={setTab} />

      <Panel id="schedule" tab={tab} title="Schedule">
        <SchedulePanel result={result} />
      </Panel>
      <Panel id="budget" tab={tab} title="Budget">
        <BudgetPanel result={result} />
      </Panel>
      <Panel id="checklist" tab={tab} title="Checklist">
        <ChecklistPanel result={result} />
      </Panel>
      <Panel id="review" tab={tab} title="Review log">
        <ReviewPanel issues={issues} fixes={fixes} />
      </Panel>
      <Panel id="risks" tab={tab} title="Risks">
        <RisksPanel risks={risks} />
      </Panel>
    </div>
  );
}

/** The tab row, with roving focus: arrow keys, Home and End move between tabs. */
function TabList({ tabs, current, onSelect }: { tabs: { id: TabId; label: string }[]; current: TabId; onSelect: (id: TabId) => void }) {
  function onKey(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = tabs[nextTab(e.key, index, tabs.length) ?? -1];
    if (!next) return;
    e.preventDefault();
    onSelect(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  }
  return (
    <div
      role="tablist"
      aria-label="Plan sections"
      className="no-print hairline mt-10 flex gap-1 overflow-x-auto overflow-y-hidden border-b"
    >
      {tabs.map((t, i) => (
        <button
          key={t.id}
          type="button"
          id={`tab-${t.id}`}
          role="tab"
          aria-selected={current === t.id}
          aria-controls={`panel-${t.id}`}
          tabIndex={current === t.id ? 0 : -1}
          onClick={() => onSelect(t.id)}
          onKeyDown={(e) => onKey(e, i)}
          className={clsx(
            "-mb-px shrink-0 border-b-2 px-4 py-3 text-sm transition",
            current === t.id ? "border-paper text-paper" : "border-transparent text-ash hover:text-paper",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/**
 * One tab panel. Its h3 is visually hidden on screen (the tab names it) but keeps the heading order
 * intact for screen readers, and shows as a section title when printed.
 */
function Panel({ id, tab, title, children }: { id: TabId; tab: TabId; title: string; children: ReactNode }) {
  return (
    <div id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`} hidden={tab !== id} className="print-panel pt-6" tabIndex={0}>
      <h3 className="sr-only print:not-sr-only print:mt-6 print:mb-3 print:text-xl print:font-medium">{title}</h3>
      {children}
    </div>
  );
}
