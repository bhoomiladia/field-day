// The model boundary. Every model reply arrives as `unknown` and is turned into well-formed plan data
// here, field by field: wrong types become empty values, text is made prompt-safe and length-capped,
// enums are checked, and lists are capped. Nothing downstream ever sees raw model output.

import type { ReviewOutput } from "./agents/types";
import { toMinutes } from "./format";
import {
  MAX_ASSUMPTIONS,
  MAX_BUDGET_LINES,
  MAX_CHECKLIST_TASKS,
  MAX_NEW_AI_ISSUES,
  MAX_RISKS,
  MAX_SCHEDULE_SLOTS,
  MIN_EVENT_MINUTES,
  RESERVE_PCT,
} from "./limits";
import { toPlainText } from "./text";
import type { Brief, Budget, ChecklistItem, Deliverable, ScheduleItem, Step } from "./types";
import { DELIVERABLES, LIKELIHOODS, SEVERITIES } from "./types";

/** Length caps for model-written text. */
const MAX_LEN = {
  title: 120,
  briefTitle: 80,
  stepTitle: 80,
  label: 60,
  note: 240,
  task: 160,
  message: 300,
  step: 700,
  paragraph: 600,
  assumption: 160,
} as const;

type Loose = Record<string, unknown>;

const isRecord = (v: unknown): v is Loose => typeof v === "object" && v !== null && !Array.isArray(v);

/** The objects in a list; anything that isn't a list, and any non-object entry, is dropped. */
const records = (v: unknown): Loose[] => (Array.isArray(v) ? v.filter(isRecord) : []);

/** Model text as single-line, prompt-safe plain text, capped at `max` characters ("" for non-text). */
function text(v: unknown, max: number): string {
  if (typeof v === "number") return String(v);
  return typeof v === "string" ? toPlainText(v).slice(0, max) : "";
}

/** A whole number, or 0. */
const whole = (v: unknown): number => Math.round(Number(v) || 0);

/** `v` if it is one of `allowed`, else undefined. */
function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | undefined {
  return allowed.find((a) => a === v);
}

/** Minutes for a slot start; unreadable times sort last. */
const sortKey = (time: string) => toMinutes(time) ?? Number.MAX_SAFE_INTEGER;

/** Schedule slots in time order. */
export function normalizeSchedule(raw: unknown): ScheduleItem[] {
  return records(raw)
    .slice(0, MAX_SCHEDULE_SLOTS)
    .map((i) => ({
      start: text(i.start, 5),
      end: text(i.end, 5),
      title: text(i.title, MAX_LEN.title),
      owner: text(i.owner, MAX_LEN.label),
      notes: text(i.notes, MAX_LEN.note),
    }))
    .sort((a, b) => sortKey(a.start) - sortKey(b.start));
}

/** Budget lines with whole-number amounts, and a non-negative reserve. */
export function normalizeBudget(raw: unknown): Budget {
  const b = isRecord(raw) ? raw : {};
  const lines = records(b.lines)
    .slice(0, MAX_BUDGET_LINES)
    .map((l) => ({ category: text(l.category, MAX_LEN.label), amount: whole(l.amount), notes: text(l.notes, MAX_LEN.note) }));
  return { lines, reserve: Math.max(0, whole(b.reserve)) };
}

/** Checklist tasks, earliest due date first, without exact repeats (same task on the same date). */
export function normalizeChecklist(raw: unknown): ChecklistItem[] {
  const seen = new Set<string>();
  return records(raw)
    .slice(0, MAX_CHECKLIST_TASKS)
    .map((i) => ({
      task: text(i.task, MAX_LEN.task),
      due: text(i.due, 10),
      category: text(i.category, MAX_LEN.label),
      owner: text(i.owner, MAX_LEN.label),
    }))
    .filter((t) => {
      const key = `${t.due}|${t.task}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.due.localeCompare(b.due));
}

/** True when `start`–`end` are readable times that span at least MIN_EVENT_MINUTES. */
function validHours(start: string, end: string): boolean {
  const s = toMinutes(start);
  const e = toMinutes(end);
  return s !== null && e !== null && e - s >= MIN_EVENT_MINUTES;
}

/** One step per deliverable, in order, assigned to Workhorse; a missing or empty step comes from `fallback`. */
function normalizeSteps(raw: unknown, fallback: Step[]): Step[] {
  const given = records(raw);
  return DELIVERABLES.map((deliverable, i) => {
    const found = given.find((s) => s.deliverable === deliverable && text(s.instructions, 1));
    const backup = fallback.find((s) => s.deliverable === deliverable);
    return {
      id: `S${i + 1}`,
      assignee: "workhorse",
      deliverable,
      title: (found && text(found.title, MAX_LEN.stepTitle)) || (backup?.title ?? deliverable),
      instructions: (found && text(found.instructions, MAX_LEN.step)) || (backup?.instructions ?? ""),
    };
  });
}

/**
 * Mastermind's brief, made usable: valid event hours, a reserve inside RESERVE_PCT, at most
 * MAX_ASSUMPTIONS assumptions and one step per deliverable. Gaps are filled from `fallback`.
 */
export function normalizeBrief(raw: unknown, fallback: Brief): Brief {
  const b = isRecord(raw) ? raw : {};
  const startTime = text(b.startTime, 5);
  const endTime = text(b.endTime, 5);
  const hoursOk = validHours(startTime, endTime);
  const assumptions = (Array.isArray(b.assumptions) ? b.assumptions : []).map((a) => text(a, MAX_LEN.assumption)).filter(Boolean);
  const reserve = Math.round(Number(b.reservePercent) || fallback.reservePercent);
  return {
    title: text(b.title, MAX_LEN.briefTitle) || fallback.title,
    understanding: text(b.understanding, MAX_LEN.paragraph) || fallback.understanding,
    startTime: hoursOk ? startTime : fallback.startTime,
    endTime: hoursOk ? endTime : fallback.endTime,
    reservePercent: Math.min(RESERVE_PCT.max, Math.max(RESERVE_PCT.min, reserve)),
    assumptions: (assumptions.length ? assumptions : fallback.assumptions).slice(0, MAX_ASSUMPTIONS),
    steps: normalizeSteps(b.steps, fallback.steps),
  };
}

/** The Devil's Advocate's review: well-formed verdicts, valid new issues and risks only. */
export function normalizeReview(raw: unknown): ReviewOutput {
  const r = isRecord(raw) ? raw : {};
  const verdicts = records(r.verdicts)
    .filter((v) => typeof v.id === "string")
    .map((v) => ({ id: text(v.id, MAX_LEN.label), resolved: v.resolved === true, note: text(v.note, MAX_LEN.message) }));
  const issues = records(r.issues)
    .flatMap((i) => {
      const deliverable = oneOf<Deliverable>(i.deliverable, DELIVERABLES);
      const severity = oneOf(i.severity, SEVERITIES);
      const message = text(i.message, MAX_LEN.message);
      if (!deliverable || !severity || !message) return [];
      return [{ deliverable, severity, check: text(i.check, MAX_LEN.label) || "ai-review", message, fix: text(i.fix, MAX_LEN.message) }];
    })
    .slice(0, MAX_NEW_AI_ISSUES.first);
  const risks = records(r.risks)
    .flatMap((k) => {
      const risk = text(k.risk, MAX_LEN.message);
      if (!risk) return [];
      return [{ risk, likelihood: oneOf(k.likelihood, LIKELIHOODS) ?? "medium", mitigation: text(k.mitigation, MAX_LEN.message) }];
    })
    .slice(0, MAX_RISKS);
  return { verdicts, issues, risks };
}
