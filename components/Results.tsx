"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { buildIcs, planToText } from "@/lib/export";
import type { FinalResult } from "@/lib/types";
import { money } from "@/lib/format";
import { BudgetPanel } from "./results/BudgetPanel";
import { ChecklistPanel } from "./results/ChecklistPanel";
import { ReviewPanel, type FixRecord } from "./results/ReviewPanel";
import { RisksPanel } from "./results/RisksPanel";
import { SchedulePanel } from "./results/SchedulePanel";

export type { FixRecord };

type TabId = "schedule" | "budget" | "checklist" | "review" | "risks";

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "event-plan";

export default function Results({ result, fixes }: { result: FinalResult; fixes: FixRecord[] }) {
  const { input, brief, issues, risks, stats } = result;
  const [tab, setTab] = useState<TabId>("schedule");
  const [copied, setCopied] = useState(false);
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

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
    setTab(tabs[next].id);
    document.getElementById(`tab-${tabs[next].id}`)?.focus();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(planToText(result));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const providerName = stats.provider === "gemini" ? "Gemini" : "Groq";
  const modeLabel = stats.mode === "ai" ? `${providerName} · ${stats.model}` : stats.mode === "mixed" ? `${providerName} · ${stats.model} + rule-based fallback` : "Offline rule-based agents";

  return (
    <div className="mt-16 border-t hairline pt-12">
      <div className="print-only mb-4">
        <p>
          {input.eventType} · {input.date} · {input.guests} guests · {money(input.budget, input.currency)}
        </p>
      </div>
      <p className="kicker">Checked plan · ready to use</p>
      <h2 ref={headingRef} tabIndex={-1} className="display mt-3 text-4xl outline-none sm:text-5xl">
        {brief.title}
      </h2>
      <p className="mt-4 max-w-3xl text-lg leading-relaxed text-paper/80">{brief.understanding}</p>
      {brief.assumptions.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2" aria-label="Assumptions">
          {brief.assumptions.map((a) => (
            <li key={a} className="rounded-full border border-line px-3 py-1 text-xs text-ash">
              {a}
            </li>
          ))}
        </ul>
      )}

      <dl className="mt-10 grid grid-cols-2 border-y hairline sm:grid-cols-4">
        {[
          ["Issues caught", stats.issuesRaised],
          ["Fixed before you saw them", stats.issuesFixed],
          ["Rule checks run", stats.ruleChecks],
          ["Review rounds", stats.rounds],
        ].map(([label, value], i) => (
          <div key={label} className={`py-6 ${i % 2 ? "pl-5" : ""} ${i > 0 ? "sm:border-l sm:pl-5 hairline" : ""} ${i === 1 ? "border-l hairline" : ""} ${i === 3 ? "border-l hairline" : ""}`}>
            <dt className="text-xs text-ash">{label}</dt>
            <dd className="display num mt-1 text-4xl sm:text-5xl">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-ash">
        {modeLabel} · {stats.modelCalls} model call{stats.modelCalls === 1 ? "" : "s"} · {(stats.ms / 1000).toFixed(1)}s
      </p>

      <div className="mt-8 flex flex-wrap gap-2 no-print">
        <button className="btn btn-primary btn-sm" onClick={() => download(`${slug(brief.title)}.ics`, buildIcs(result), "text/calendar")}>
          Add to calendar (.ics)
        </button>
        <button className="btn btn-ghost btn-sm" onClick={copy}>
          {copied ? "Copied ✓" : "Copy as text"}
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => window.print()}>
          Print / save PDF
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => download(`${slug(brief.title)}.json`, JSON.stringify(result, null, 2), "application/json")}>
          Download JSON
        </button>
      </div>

      <div role="tablist" aria-label="Plan sections" className="mt-10 flex gap-1 overflow-x-auto overflow-y-hidden border-b hairline no-print">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => onTabKey(e, i)}
            className={`-mb-px shrink-0 border-b-2 px-4 py-3 text-sm transition ${tab === t.id ? "border-paper text-paper" : "border-transparent text-ash hover:text-paper"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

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
        <RisksPanel result={result} />
      </Panel>
    </div>
  );
}

function Panel({ id, tab, title, children }: { id: TabId; tab: TabId; title: string; children: ReactNode }) {
  return (
    <div id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`} hidden={tab !== id} className="print-panel pt-6" tabIndex={0}>
      <h3 className="print-only mb-3 mt-6 text-xl font-medium">{title}</h3>
      {children}
    </div>
  );
}
