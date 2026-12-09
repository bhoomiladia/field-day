"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { buildIcs, planToText } from "@/lib/export";
import type { ChecklistItem, Deliverable, FinalResult, IssueRecord } from "@/lib/types";
import { budgetTotal, daysBetween, money } from "@/lib/validators";

export interface FixRecord {
  round: number;
  deliverable: Deliverable;
  changes: string[];
}

const SWATCHES = ["#4f9ca6", "#8fb35a", "#e8b04b", "#c78bd6", "#e07a5f", "#7fb7d9", "#b5c97a", "#d9a7a0", "#9aa5ce", "#e2c799"];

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

function Panel({ id, tab, title, children }: { id: TabId; tab: TabId; title: string; children: React.ReactNode }) {
  return (
    <div id={`panel-${id}`} role="tabpanel" aria-labelledby={`tab-${id}`} hidden={tab !== id} className="print-panel pt-6" tabIndex={0}>
      <h3 className="print-only mb-3 mt-6 text-xl font-medium">{title}</h3>
      {children}
    </div>
  );
}

function SchedulePanel({ result }: { result: FinalResult }) {
  const { plan, input } = result;
  const weekday = new Date(`${input.date}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <div>
      <p className="mb-4 text-sm text-ash">{weekday}</p>
      <ol className="card divide-y divide-[var(--hair)]">
        {plan.schedule.map((s, i) => (
          <li key={i} className="grid gap-1 p-4 sm:grid-cols-[150px_1fr_auto] sm:items-baseline sm:gap-6">
            <span className="num text-sm text-sky">
              {s.start} – {s.end}
            </span>
            <div>
              <p className="font-medium">{s.title}</p>
              {s.notes && <p className="mt-0.5 text-sm text-ash">{s.notes}</p>}
            </div>
            {s.owner && <span className="text-xs text-ash sm:text-right">{s.owner}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function BudgetPanel({ result }: { result: FinalResult }) {
  const { plan, input } = result;
  const c = input.currency;
  const total = budgetTotal(plan.budget);
  const exact = total === input.budget;
  const rows = [...plan.budget.lines.map((l, i) => ({ ...l, color: SWATCHES[i % SWATCHES.length] })), { category: "Contingency reserve", amount: plan.budget.reserve, notes: "Held back for surprises", color: "#5d636b" }];
  return (
    <div>
      <p className={`mb-4 text-sm ${exact ? "text-rise" : "text-amber"}`}>
        {exact ? "✓" : "!"} Lines + reserve = {money(total, c)} of {money(input.budget, c)} · {money(input.budget / input.guests, c)} per guest
      </p>
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-line" role="img" aria-label="Budget split bar">
        {rows.map((r) => (
          <span key={r.category} style={{ width: `${(r.amount / Math.max(total, 1)) * 100}%`, background: r.color }} title={`${r.category}: ${money(r.amount, c)}`} />
        ))}
      </div>
      <table className="mt-6 w-full text-left text-sm">
        <caption className="sr-only">Budget lines</caption>
        <thead className="text-xs text-ash">
          <tr className="border-b hairline">
            <th className="py-2 font-normal">Category</th>
            <th className="hidden py-2 font-normal md:table-cell">What it covers</th>
            <th className="py-2 text-right font-normal">Amount</th>
            <th className="py-2 text-right font-normal">Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.category} className="border-b hairline align-top">
              <td className="py-3 pr-3">
                <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: r.color }} aria-hidden />
                {r.category}
                <p className="mt-0.5 text-xs text-ash md:hidden">{r.notes}</p>
              </td>
              <td className="hidden py-3 pr-3 text-ash md:table-cell">{r.notes}</td>
              <td className="num py-3 text-right">{money(r.amount, c)}</td>
              <td className="num py-3 pl-3 text-right text-ash">{((r.amount / Math.max(input.budget, 1)) * 100).toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="py-3 font-medium">Total</td>
            <td className="hidden md:table-cell" />
            <td className="num py-3 text-right font-medium">{money(total, c)}</td>
            <td className="num py-3 pl-3 text-right text-ash">100%</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function ChecklistPanel({ result }: { result: FinalResult }) {
  const { plan, input, brief } = result;
  const key = `field-day:${input.date}:${brief.title}`;
  const [done, setDone] = useState<Record<number, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "{}");
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(done));
    } catch {
      /* storage unavailable */
    }
  }, [done, key]);

  const groups = useMemo(() => {
    const m = new Map<string, { item: ChecklistItem; i: number }[]>();
    plan.checklist.forEach((item, i) => m.set(item.due, [...(m.get(item.due) ?? []), { item, i }]));
    return [...m.entries()];
  }, [plan.checklist]);

  const count = Object.values(done).filter(Boolean).length;
  const before = (d: string) => {
    const n = daysBetween(d, input.date);
    return n === 0 ? "event day" : `${n} day${n > 1 ? "s" : ""} before`;
  };

  return (
    <div>
      <div className="mb-4 flex items-center gap-3 text-sm text-ash">
        <span>
          {count} of {plan.checklist.length} done
        </span>
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line" aria-hidden>
          <span className="block h-full bg-rise transition-all" style={{ width: `${(count / Math.max(plan.checklist.length, 1)) * 100}%` }} />
        </span>
      </div>
      <div className="space-y-5">
        {groups.map(([due, items]) => (
          <section key={due}>
            <h4 className="kicker mb-2">
              {new Date(`${due}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} · {before(due)}
            </h4>
            <ul className="card divide-y divide-[var(--hair)]">
              {items.map(({ item, i }) => (
                <li key={i}>
                  <label className="flex cursor-pointer items-start gap-3 p-4">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#3ddc97]" checked={!!done[i]} onChange={(e) => setDone((d) => ({ ...d, [i]: e.target.checked }))} />
                    <span className="flex-1">
                      <span className={done[i] ? "text-ash line-through" : ""}>{item.task}</span>
                      <span className="mt-0.5 block text-xs text-ash">
                        {item.category}
                        {item.owner ? ` · ${item.owner}` : ""}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

const SEV: Record<IssueRecord["severity"], string> = { blocker: "text-fall", major: "text-amber", minor: "text-ash" };

function ReviewPanel({ issues, fixes }: { issues: IssueRecord[]; fixes: FixRecord[] }) {
  if (!issues.length)
    return <p className="card p-5 text-ash">Examiner (Devil&apos;s Advocate) found nothing to fix on the first pass. Every rule check passed and the AI review raised no issues.</p>;
  return (
    <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr]">
      <div>
        <p className="mb-3 text-sm text-ash">What Examiner (Devil&apos;s Advocate) caught, and what happened next.</p>
        <ul className="space-y-2">
          {issues.map((i) => (
            <li key={i.id} className="card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`chip ${SEV[i.severity]}`}>{i.severity}</span>
                <span className="chip text-ash">{i.source === "rule" ? "rule check" : "AI review"}</span>
                <span className="chip text-ash">{i.deliverable}</span>
                <span className={`ml-auto text-xs ${i.status === "fixed" ? "text-rise" : "text-amber"}`}>
                  {i.status === "fixed" ? `✓ Fixed${i.resolvedInRound ? ` · round ${i.resolvedInRound}` : ""}` : i.status === "risk-noted" ? "Noted as a risk" : "Open"}
                </span>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed">{i.message}</p>
              <p className="mt-1 text-sm text-ash">→ {i.fix}</p>
              {i.note && <p className="mt-1 text-xs text-ash/80">Reviewer: {i.note}</p>}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-3 text-sm text-ash">What Analyst (Workhorse) changed (before → after).</p>
        {fixes.length ? (
          <ol className="space-y-2">
            {fixes.map((f, k) => (
              <li key={k} className="card p-4">
                <p className="kicker">
                  Round {f.round} · {f.deliverable}
                </p>
                <ul className="mt-2 space-y-1">
                  {f.changes.slice(0, 12).map((c, j) => (
                    <li key={j} className="num text-xs leading-relaxed text-paper/85">
                      {c}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        ) : (
          <p className="card p-4 text-sm text-ash">No revisions were needed.</p>
        )}
      </div>
    </div>
  );
}

const LIKELY: Record<string, string> = { high: "text-fall", medium: "text-amber", low: "text-ash" };

function RisksPanel({ result }: { result: FinalResult }) {
  if (!result.risks.length) return <p className="card p-5 text-ash">No open risks were raised.</p>;
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {result.risks.map((r, i) => (
        <li key={i} className="card p-5">
          <span className={`chip ${LIKELY[r.likelihood] ?? "text-ash"}`}>{r.likelihood} likelihood</span>
          <p className="mt-3 font-medium">{r.risk}</p>
          <p className="mt-1 text-sm text-ash">Mitigation: {r.mitigation}</p>
        </li>
      ))}
    </ul>
  );
}
