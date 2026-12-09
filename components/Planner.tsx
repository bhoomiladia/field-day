"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { diffDeliverable } from "@/lib/export";
import type { AgentEvent, AgentName, Budget, ChecklistItem, Currency, Deliverable, FinalResult, Plan, ScheduleItem } from "@/lib/types";
import { CURRENCIES, money, validateInput, type InputField } from "@/lib/validators";
import AgentRoom, { type LogEntry } from "./AgentRoom";
import type { FixRecord } from "./Results";

// The results view (tabs, exports, calendar) is only needed once a plan finishes, so it is split
// out of the first load. submit() starts fetching it while the agents work.
const loadResults = () => import("./Results");
const Results = dynamic(loadResults);

// "today" comes from the browser clock; the server renders without it.
const noSubscribe = () => () => {};

type Phase = "idle" | "running" | "done" | "error";

interface FormState {
  eventType: string;
  date: string;
  budget: string;
  guests: string;
  currency: Currency;
  notes: string;
}

const EMPTY: FormState = { eventType: "", date: "", budget: "", guests: "", currency: "INR", notes: "" };

const EXAMPLES: { label: string; days: number; budget: number; guests: number; notes: string }[] = [
  { label: "College tech fest", days: 40, budget: 150000, guests: 400, notes: "Two seminar halls and an open-air stage. Mostly students, vegetarian food." },
  { label: "Birthday party", days: 12, budget: 25000, guests: 35, notes: "8-year-old's party on our home terrace, evening." },
  { label: "AI workshop", days: 20, budget: 40000, guests: 60, notes: "Hands-on session, everyone brings a laptop, needs charging points." },
  { label: "Wedding reception", days: 90, budget: 800000, guests: 250, notes: "" },
];

function localToday(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function plusDays(base: string, n: number): string {
  return new Date(Date.parse(`${base}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

function summarize(d: Deliverable, data: Plan[Deliverable], c: Currency): string {
  if (d === "schedule") {
    const s = data as ScheduleItem[];
    return `schedule with ${s.length} slots${s.length ? `, ${s[0].start}–${s[s.length - 1].end}` : ""}`;
  }
  if (d === "budget") {
    const b = data as Budget;
    return `budget split into ${b.lines.length} lines + ${money(b.reserve, c)} reserve`;
  }
  return `checklist of ${(data as ChecklistItem[]).length} dated tasks`;
}

let seq = 0;

export default function Planner({ intro }: { intro: ReactNode }) {
  const [form, setForm] = useState<FormState>(EMPTY);
  const today = useSyncExternalStore(noSubscribe, localToday, () => "");
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  // The field the error is about, so it can be marked invalid and focused.
  const [errorField, setErrorField] = useState<InputField | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [active, setActive] = useState<AgentName | null>(null);
  const [activity, setActivity] = useState<Partial<Record<AgentName, string>>>({});
  const [fixes, setFixes] = useState<FixRecord[]>([]);
  const [result, setResult] = useState<FinalResult | null>(null);
  const [mode, setMode] = useState<ModeInfo | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const roomRef = useRef<HTMLElement>(null);

  useEffect(() => {
    fetch("/api/plan")
      .then((r) => r.json())
      .then(setMode)
      .catch(() => setMode(null));
    return () => abortRef.current?.abort();
  }, []);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errorField === k) setErrorField(null);
  };

  /** Shows an error; if it is about one field, marks that field invalid and moves focus to it. */
  function showError(message: string, field: InputField | null = null) {
    setError(message);
    setErrorField(field);
    if (field) requestAnimationFrame(() => document.getElementById(field)?.focus());
  }

  /** aria-invalid and aria-describedby for a field, so screen readers tie the error to it. */
  const invalid = (field: InputField) =>
    errorField === field ? ({ "aria-invalid": true, "aria-describedby": "form-error" } as const) : {};

  function fillExample(i: number) {
    const ex = EXAMPLES[i];
    const base = today || localToday();
    setForm({ eventType: ex.label, date: plusDays(base, ex.days), budget: String(ex.budget), guests: String(ex.guests), currency: "INR", notes: ex.notes });
    showError("");
  }

  function push(entry: Omit<LogEntry, "id">) {
    setLog((l) => [...l, { ...entry, id: ++seq }]);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const now = localToday();
    const payload = {
      eventType: form.eventType.trim(),
      date: form.date,
      budget: Number(form.budget),
      guests: Number(form.guests),
      currency: form.currency,
      notes: form.notes.trim(),
      today: now,
    };
    const check = validateInput(payload, now);
    if (!check.ok) {
      showError(check.error, check.field);
      return;
    }

    void loadResults(); // warm the results chunk; it is ready long before the plan is
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    showError("");
    setLog([]);
    setFixes([]);
    setResult(null);
    setActivity({});
    setActive("mastermind");
    setPhase("running");
    requestAnimationFrame(() => roomRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));

    const c = payload.currency;
    const handle = (ev: AgentEvent) => {
      switch (ev.type) {
        case "status":
          setActive(ev.agent);
          setActivity((a) => ({ ...a, [ev.agent]: ev.message }));
          push({ agent: ev.agent, kind: "status", title: ev.message });
          break;
        case "brief":
          push({
            agent: "mastermind",
            kind: "brief",
            title: `Planned "${ev.brief.title}" (${ev.brief.startTime}–${ev.brief.endTime}, ${ev.brief.reservePercent}% reserve) and assigned ${ev.brief.steps.length} steps to Analyst`,
            detail: ev.brief.steps.map((s) => `${s.id} · ${s.title}: ${s.instructions}`),
          });
          break;
        case "step":
          push({ agent: "workhorse", kind: "done", title: `Finished ${ev.stepId}: ${summarize(ev.deliverable, ev.data, c)}` });
          break;
        case "review": {
          const actionable = ev.issues.filter((i) => i.severity !== "minor");
          push({
            agent: "devil",
            kind: ev.passed ? "pass" : "flag",
            title: ev.passed
              ? ev.issues.length
                ? `Review ${ev.round} passed: no blockers or major issues (${ev.issues.length} minor note${ev.issues.length > 1 ? "s" : ""} kept as risks)`
                : `Review ${ev.round} passed: every rule check and the risk review are clean`
              : `Review ${ev.round}: ${ev.issues.length} issue${ev.issues.length > 1 ? "s" : ""} to fix${actionable.length < ev.issues.length ? ` (${actionable.length} serious)` : ""} · ${ev.ruleChecks} rule checks + AI review`,
            detail: ev.issues.slice(0, 8).map((i) => `${i.severity.toUpperCase()} · ${i.source === "rule" ? "rule check" : "AI review"} · ${i.message}`),
          });
          break;
        }
        case "sendback":
          push({ agent: "devil", kind: "sendback", title: `Sent the ${ev.deliverables.join(", ")} back to Analyst with ${ev.issueIds.length} fix request${ev.issueIds.length > 1 ? "s" : ""}` });
          break;
        case "fixed": {
          const changes = diffDeliverable(ev.deliverable, ev.before, ev.after, c);
          setFixes((f) => [...f, { round: ev.round, deliverable: ev.deliverable, changes }]);
          push({ agent: "workhorse", kind: "fixed", title: `Revised the ${ev.deliverable}`, detail: changes });
          break;
        }
        case "final":
          setResult(ev.result);
          setActive(null);
          setPhase("done");
          push({
            agent: "devil",
            kind: "pass",
            title: `Signed off after ${ev.result.stats.rounds} review round${ev.result.stats.rounds > 1 ? "s" : ""}: ${ev.result.stats.issuesFixed} of ${ev.result.stats.issuesRaised} issues fixed`,
          });
          break;
        case "error":
          throw new Error(ev.message);
      }
    };

    try {
      const res = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => null);
        if (j?.field) setErrorField(j.field as InputField);
        throw new Error(j?.error ?? `The planner returned ${res.status}.`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let finished = false;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as AgentEvent;
          if (ev.type === "final") finished = true;
          handle(ev);
        }
      }
      if (!finished) throw new Error("The connection closed before the plan was finished. Please try again.");
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setActive(null);
      setPhase("error");
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  }

  function stop() {
    abortRef.current?.abort();
    setActive(null);
    setPhase(result ? "done" : "idle");
    push({ agent: "mastermind", kind: "status", title: "Stopped by you." });
  }

  const running = phase === "running";

  return (
    <>
      <section className="wrap grid gap-12 pt-32 pb-16 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pt-40" aria-label="Plan an event">
        <div>{intro}</div>

        <form id="planner" onSubmit={submit} className="card rise-in p-5 shadow-2xl shadow-black/40 [animation-delay:200ms] sm:p-7 no-print" noValidate aria-describedby={error ? "form-error" : undefined}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-medium">Your event</h2>
            <ModeBadge mode={mode} />
          </div>

          <div className="mt-5">
            <label htmlFor="eventType" className="label">
              Event type
            </label>
            <input
              id="eventType"
              className="field"
              placeholder="e.g. College tech fest"
              value={form.eventType}
              onChange={(e) => set("eventType", e.target.value)}
              maxLength={80}
              required
              autoComplete="off"
              {...invalid("eventType")}
            />
            <div className="mt-2.5 flex flex-wrap gap-2" aria-label="Examples">
              {EXAMPLES.map((ex, i) => (
                <button key={ex.label} type="button" onClick={() => fillExample(i)} className="rounded-full border border-line px-3 py-1 text-xs text-ash transition hover:border-ash hover:text-paper">
                  {ex.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="date" className="label">
                Date
              </label>
              <input id="date" type="date" className="field" min={today || undefined} value={form.date} onChange={(e) => set("date", e.target.value)} required {...invalid("date")} />
            </div>
            <div>
              <label htmlFor="guests" className="label">
                Guests
              </label>
              <input id="guests" type="number" inputMode="numeric" min={1} max={100000} className="field num" placeholder="120" value={form.guests} onChange={(e) => set("guests", e.target.value)} required {...invalid("guests")} />
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="budget" className="label">
              Total budget
            </label>
            <div className="flex gap-2">
              <select id="currency" aria-label="Currency" className="field w-24! shrink-0 px-3!" value={form.currency} onChange={(e) => set("currency", e.target.value as Currency)} {...invalid("currency")}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <input id="budget" type="number" inputMode="numeric" min={1} className="field num" placeholder="50000" value={form.budget} onChange={(e) => set("budget", e.target.value)} required {...invalid("budget")} />
            </div>
            {Number(form.budget) > 0 && Number(form.guests) > 0 && (
              <p className="mt-1.5 text-xs text-ash">
                {money(Number(form.budget) / Number(form.guests), form.currency)} per guest
              </p>
            )}
          </div>

          <div className="mt-4">
            <label htmlFor="notes" className="label">
              Anything the agents should know? <span className="text-[#5d636b]">(optional)</span>
            </label>
            <textarea
              id="notes"
              rows={2}
              maxLength={400}
              className="field h-auto! py-3 leading-snug"
              placeholder="Venue, food preferences, theme, must-haves…"
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
              {...invalid("notes")}
            />
          </div>

          {error && (
            <p id="form-error" role="alert" className="mt-4 rounded-lg border border-fall/40 bg-fall/10 px-3 py-2 text-sm text-fall">
              {error}
            </p>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <button type="submit" className="btn btn-primary flex-1" disabled={running}>
              {running ? "Agents at work…" : "Plan my event"}
            </button>
            {running && (
              <button type="button" className="btn btn-ghost" onClick={stop}>
                Stop
              </button>
            )}
          </div>
        </form>
      </section>

      {phase !== "idle" && (
        <section ref={roomRef} className="wrap scroll-mt-20 pb-16" aria-label="Agent room and results">
          <AgentRoom log={log} active={active} activity={activity} phase={phase} />
          {result && <Results result={result} fixes={fixes} />}
        </section>
      )}
    </>
  );
}

interface ModeInfo {
  mode: "ai" | "offline";
  provider: "groq" | "gemini" | null;
  model: string | null;
}

function ModeBadge({ mode }: { mode: ModeInfo | null }) {
  if (!mode) return null;
  return mode.mode === "ai" ? (
    <span className="chip max-w-[60%] text-rise" title={`Agents run on ${mode.provider === "gemini" ? "Google Gemini" : "Groq"}: ${mode.model}`}>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rise" aria-hidden /> <span className="truncate">{mode.provider === "gemini" ? "Gemini" : "Groq"} · {mode.model}</span>
    </span>
  ) : (
    <span className="chip text-amber" title="No model key configured: rule-based agents are used">
      Offline agents
    </span>
  );
}
