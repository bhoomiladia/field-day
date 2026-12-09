// Deterministic checks used by the Devil's Advocate.
// The model is good at spotting soft risks; arithmetic, clashing times and
// impossible dates are checked here in plain code so they are never missed.

import type {
  Brief,
  Budget,
  ChecklistItem,
  Currency,
  EventInput,
  Issue,
  Plan,
  ScheduleItem,
} from "./types";
import { overlapRatio, splitWords } from "./text";

export const CURRENCIES: Currency[] = ["INR", "USD", "EUR", "GBP"];
export const MIN_RESERVE_PCT = 5;
/** Upper bounds on model output, so a runaway reply can't bloat the plan or the UI. */
export const MAX_BUDGET_LINES = 25;
export const MAX_CHECKLIST_TASKS = 40;

/** Limits on what the user can submit. */
export const INPUT_LIMITS = {
  eventTypeMin: 2,
  eventTypeMax: 80,
  notesMax: 400,
  maxDaysAhead: 730, // two years
  budgetMax: 1_000_000_000,
  guestsMax: 100_000,
} as const;

/** A gap between schedule slots longer than this (minutes) leaves guests waiting. */
export const MAX_SLOT_GAP_MIN = 90;
/** Lines + reserve below this share of the budget means money was left unallocated. */
export const MIN_ALLOCATED_SHARE = 0.97;
/** holdChecklist: a dropped task counts as still present if a new task shares this much of its wording... */
export const TASK_REWORDED_OVERLAP = 0.5;
/** ...and as deliberately removed if a flagged issue shares this much. */
export const TASK_FLAGGED_OVERLAP = 0.6;

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function toMinutes(t: string): number | null {
  const m = TIME_RE.exec(t?.trim() ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function fromMinutes(min: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(min)));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

export function isValidDate(d: string): boolean {
  if (!DATE_RE.test(d)) return false;
  const dt = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === d;
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function addDays(d: string, n: number): string {
  return new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export function money(n: number, c: Currency): string {
  return new Intl.NumberFormat(c === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency: c,
    maximumFractionDigits: 0,
  }).format(n);
}

export function budgetTotal(b: Budget): number {
  return b.lines.reduce((s, l) => s + (Number(l.amount) || 0), 0) + (Number(b.reserve) || 0);
}

// ---------------------------------------------------------------- input

/**
 * User text is placed inside an <event>…</event> block in every prompt. Removing angle brackets means
 * a user can't type "</event>" to close that block early and smuggle in instructions.
 */
export function toPlainText(s: string): string {
  return s.replace(/[<>]/g, "").trim();
}

export type InputField = keyof EventInput;
export type InputCheck = { ok: true; input: EventInput } | { ok: false; error: string; field?: InputField };

/** A string, or the fallback when the value is missing. Anything else (objects, arrays, numbers) is null. */
function text(v: unknown, fallback?: string): string | null {
  if (typeof v === "string") return v;
  return v === undefined || v === null ? (fallback ?? null) : null;
}

/** A number, or a numeric string as an HTML form would send it. Booleans, objects and "" are NaN. */
function numeric(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return NaN;
}

export function validateInput(raw: unknown, today: string): InputCheck {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Send the event details as JSON." };
  const r = raw as Record<string, unknown>;
  const L = INPUT_LIMITS;
  const fail = (field: InputField, error: string): InputCheck => ({ ok: false, error, field });

  const rawType = text(r.eventType);
  if (rawType === null) return fail("eventType", "Event type should be text.");
  const eventType = toPlainText(rawType);
  const date = text(r.date)?.trim() ?? "";
  const budget = Math.round(numeric(r.budget));
  const guests = Math.round(numeric(r.guests));
  const currency = text(r.currency, "INR");
  const rawNotes = text(r.notes, "");
  if (rawNotes === null) return fail("notes", "Notes should be text.");
  const notes = toPlainText(rawNotes);

  if (eventType.length < L.eventTypeMin || eventType.length > L.eventTypeMax) return fail("eventType", `Event type should be ${L.eventTypeMin}–${L.eventTypeMax} characters.`);
  if (!isValidDate(date)) return fail("date", "Pick a valid event date.");
  if (daysBetween(today, date) < 0) return fail("date", "The event date is in the past. Pick today or a later date.");
  if (daysBetween(today, date) > L.maxDaysAhead) return fail("date", "Pick a date within the next two years.");
  if (!Number.isFinite(budget) || budget < 1 || budget > L.budgetMax) return fail("budget", "Budget should be a positive number.");
  if (!Number.isFinite(guests) || guests < 1 || guests > L.guestsMax) return fail("guests", "Guests should be between 1 and 100,000.");
  if (currency === null || !CURRENCIES.includes(currency as Currency)) return fail("currency", "Unsupported currency.");
  if (notes.length > L.notesMax) return fail("notes", `Keep notes under ${L.notesMax} characters.`);

  return { ok: true, input: { eventType, date, budget, guests, currency: currency as Currency, notes: notes || undefined } };
}

// ---------------------------------------------------------------- normalise

/** Cleans model output: trims text, rounds money, sorts the schedule. */
export function normalizeSchedule(items: ScheduleItem[]): ScheduleItem[] {
  return (Array.isArray(items) ? items : [])
    .slice(0, 30)
    .map((i) => ({
      start: String(i.start ?? "").trim(),
      end: String(i.end ?? "").trim(),
      title: String(i.title ?? "").trim().slice(0, 120),
      owner: String(i.owner ?? "").trim().slice(0, 60),
      notes: String(i.notes ?? "").trim().slice(0, 240),
    }))
    .sort((a, b) => (toMinutes(a.start) ?? 9999) - (toMinutes(b.start) ?? 9999));
}

export function normalizeBudget(b: Budget): Budget {
  const lines = (Array.isArray(b?.lines) ? b.lines : []).slice(0, MAX_BUDGET_LINES).map((l) => ({
    category: String(l.category ?? "").trim().slice(0, 60),
    amount: Math.round(Number(l.amount) || 0),
    notes: String(l.notes ?? "").trim().slice(0, 240),
  }));
  return { lines, reserve: Math.max(0, Math.round(Number(b?.reserve) || 0)) };
}

export function normalizeChecklist(items: ChecklistItem[]): ChecklistItem[] {
  return (Array.isArray(items) ? items : [])
    .slice(0, MAX_CHECKLIST_TASKS)
    .map((i) => ({
      task: String(i.task ?? "").trim().slice(0, 160),
      due: String(i.due ?? "").trim(),
      category: String(i.category ?? "").trim().slice(0, 60),
      owner: String(i.owner ?? "").trim().slice(0, 60),
    }))
    .sort((a, b) => a.due.localeCompare(b.due));
}

// ---------------------------------------------------------------- checks

export interface CheckResult {
  issues: Issue[];
  count: number; // individual assertions evaluated
  facts: string[]; // computed numbers handed to the AI critic
}

export function checkSchedule(schedule: ScheduleItem[], brief: Pick<Brief, "startTime" | "endTime">): CheckResult {
  const issues: Issue[] = [];
  let count = 0;
  const add = (check: string, key: string, severity: Issue["severity"], message: string, fix: string) =>
    issues.push({ id: `R-${check}${key ? `-${key}` : ""}`, deliverable: "schedule", severity, source: "rule", check, message, fix });

  count++;
  if (schedule.length < 3) add("schedule-size", "", "major", `The schedule has only ${schedule.length} slot(s).`, "Break the day into at least 3 clear slots, including arrival and wrap-up.");

  const winStart = toMinutes(brief.startTime);
  const winEnd = toMinutes(brief.endTime);
  let prev: { item: ScheduleItem; end: number } | null = null;

  schedule.forEach((item, i) => {
    const s = toMinutes(item.start);
    const e = toMinutes(item.end);
    count++;
    if (s === null || e === null) {
      add("schedule-time-format", String(i), "blocker", `"${item.title}" has an unreadable time (${item.start}–${item.end}).`, "Use 24-hour HH:MM times.");
      return;
    }
    count++;
    if (e <= s) add("schedule-ends-before-start", String(i), "blocker", `"${item.title}" ends (${item.end}) before it starts (${item.start}).`, "Give the slot an end time after its start time.");
    if (winStart !== null && winEnd !== null) {
      count++;
      if (s < winStart || e > winEnd)
        add("schedule-window", String(i), "major", `"${item.title}" (${item.start}–${item.end}) falls outside the event hours ${brief.startTime}–${brief.endTime}.`, `Keep every slot between ${brief.startTime} and ${brief.endTime}.`);
    }
    if (prev) {
      count++;
      if (s < prev.end)
        add("schedule-clash", String(i), "blocker", `"${prev.item.title}" (${prev.item.start}–${prev.item.end}) clashes with "${item.title}" (${item.start}–${item.end}).`, `Move "${item.title}" to start at or after ${prev.item.end}, or shorten the earlier slot.`);
      else if (s - prev.end > MAX_SLOT_GAP_MIN) {
        add("schedule-gap", String(i), "minor", `There is a ${s - prev.end}-minute dead gap before "${item.title}".`, "Fill or close the gap so guests are not left waiting.");
      }
    }
    if (!prev || e > prev.end) prev = { item, end: e };
  });

  return { issues, count, facts: [`Schedule: ${schedule.length} slots, event hours ${brief.startTime}–${brief.endTime}.`] };
}

export function checkBudget(budget: Budget, input: EventInput): CheckResult {
  const issues: Issue[] = [];
  let count = 0;
  const c = input.currency;
  const add = (check: string, key: string, severity: Issue["severity"], message: string, fix: string) =>
    issues.push({ id: `R-${check}${key ? `-${key}` : ""}`, deliverable: "budget", severity, source: "rule", check, message, fix });

  const spent = budget.lines.reduce((s, l) => s + l.amount, 0);
  const total = spent + budget.reserve;

  budget.lines.forEach((l, i) => {
    count++;
    if (!(l.amount > 0)) add("budget-non-positive", String(i), "blocker", `"${l.category}" has an amount of ${money(l.amount, c)}.`, "Every line needs a positive amount, or remove the line.");
  });

  count++;
  if (total > input.budget)
    add("budget-over", "", "blocker", `The plan spends ${money(total, c)}, which is ${money(total - input.budget, c)} over the ${money(input.budget, c)} budget.`, `Remove exactly ${money(total - input.budget, c)} from the lines (lines now ${money(spent, c)}, reserve ${money(budget.reserve, c)}) so lines + reserve = ${money(input.budget, c)}.`);

  count++;
  if (total < input.budget * MIN_ALLOCATED_SHARE)
    add("budget-unallocated", "", "minor", `${money(input.budget - total, c)} of the budget is not allocated.`, `Add exactly ${money(input.budget - total, c)} to the reserve or a line that needs it.`);

  count++;
  const reservePct = input.budget > 0 ? (budget.reserve / input.budget) * 100 : 0;
  if (reservePct < MIN_RESERVE_PCT)
    add("budget-reserve", "", "major", `The contingency reserve is ${reservePct.toFixed(1)}% of the budget. A small surprise would cause overspending.`, `Hold back at least ${MIN_RESERVE_PCT}% (${money(Math.ceil(input.budget * MIN_RESERVE_PCT / 100), c)}) as reserve.`);

  const seen = new Map<string, number>();
  budget.lines.forEach((l, i) => {
    count++;
    const k = l.category.toLowerCase();
    if (seen.has(k)) add("budget-duplicate", String(i), "minor", `"${l.category}" appears twice in the budget.`, "Merge the duplicate lines into one.");
    seen.set(k, i);
  });

  const perGuest = input.guests > 0 ? input.budget / input.guests : 0;
  const food = budget.lines.filter((l) => /food|cater|meal|refresh|lunch|dinner|snack|cake|tea|beverage/i.test(l.category)).reduce((s, l) => s + l.amount, 0);
  return {
    issues,
    count,
    facts: [
      `Budget: total ${money(input.budget, c)} (fixed, cannot grow), lines sum to ${money(spent, c)}, reserve ${money(budget.reserve, c)} (${reservePct.toFixed(1)}%).`,
      `Whole budget per guest, covering ALL costs (not just food): ${money(perGuest, c)} for ${input.guests} guests.`,
      food > 0 ? `Food lines: ${money(food, c)} = ${money(food / Math.max(input.guests, 1), c)} per guest (${((food / input.budget) * 100).toFixed(0)}% of the budget).` : "Food lines: none found in the budget.",
    ],
  };
}

/** Words that say nothing about what a budget line is for. */
const STOP = new Set(["and", "the", "for", "of", "to", "a", "an", "&", "misc", "miscellaneous", "other", "costs", "cost", "expenses", "items", "general"]);

function keywords(s: string): string[] {
  return splitWords(s)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((w) => w.replace(/(ies)$/, "y").replace(/s$/, ""));
}

export function checkChecklist(checklist: ChecklistItem[], budget: Budget, input: EventInput, today: string): CheckResult {
  const issues: Issue[] = [];
  let count = 0;
  const add = (check: string, key: string, severity: Issue["severity"], message: string, fix: string) =>
    issues.push({ id: `R-${check}${key ? `-${key}` : ""}`, deliverable: "checklist", severity, source: "rule", check, message, fix });

  count++;
  if (checklist.length < 5) add("checklist-size", "", "major", `The checklist has only ${checklist.length} task(s).`, "List every booking, purchase and confirmation needed (at least 5 tasks).");

  checklist.forEach((t, i) => {
    count++;
    if (!isValidDate(t.due)) {
      add("checklist-date-format", String(i), "major", `"${t.task}" has no valid due date (${t.due || "empty"}).`, "Give every task a YYYY-MM-DD due date.");
      return;
    }
    count++;
    if (daysBetween(input.date, t.due) > 0)
      add("checklist-after-event", String(i), "blocker", `"${t.task}" is due ${t.due}, after the event on ${input.date}.`, `Move it to on or before ${input.date}.`);
    count++;
    if (daysBetween(today, t.due) < 0)
      add("checklist-overdue", String(i), "major", `"${t.task}" is due ${t.due}, which is already in the past.`, `Reschedule it between ${today} and ${input.date}.`);
  });

  // Every paid budget line should have at least one task that books or buys it.
  const haystack = checklist.map((t) => keywords(`${t.task} ${t.category}`));
  budget.lines.forEach((l, i) => {
    const words = keywords(l.category);
    if (words.length === 0) return;
    count++;
    const covered = haystack.some((h) => words.some((w) => h.some((x) => x.startsWith(w) || w.startsWith(x))));
    if (!covered)
      add("checklist-coverage", String(i), "major", `The budget pays for "${l.category}" (${money(l.amount, input.currency)}) but no task books, buys or confirms it.`, `Add a dated task for "${l.category}".`);
  });

  const lead = daysBetween(today, input.date);
  return { issues, count, facts: [`Lead time: ${lead} day(s) from ${today} to the event on ${input.date}.`, `Checklist: ${checklist.length} tasks.`] };
}

export function checkPlan(plan: Plan, input: EventInput, brief: Pick<Brief, "startTime" | "endTime">, today: string): CheckResult {
  const parts = [checkSchedule(plan.schedule, brief), checkBudget(plan.budget, input), checkChecklist(plan.checklist, plan.budget, input, today)];
  return {
    issues: parts.flatMap((p) => p.issues),
    count: parts.reduce((s, p) => s + p.count, 0),
    facts: parts.flatMap((p) => p.facts),
  };
}

// ---------------------------------------------------------------- safety net

/**
 * Runs after every budget fix. A fix may move money between lines, but it may not drop the reserve
 * below MIN_RESERVE_PCT or go over the total. Money is taken back in this order: reserve above the
 * minimum, then lines the fix did not raise (so the fix itself survives), then all lines.
 * Returns the held budget and a note for the log; note is null when the fix was already inside the limits.
 */
export function holdBudget(next: Budget, prev: Budget, total: number, currency: Currency): { budget: Budget; note: string | null } {
  const minReserve = Math.ceil((total * MIN_RESERVE_PCT) / 100);
  const lines = next.lines.filter((l) => l.amount > 0).map((l) => ({ ...l }));
  let reserve = Math.max(next.reserve, minReserve);
  const restored = reserve > next.reserve;
  let excess = lines.reduce((s, l) => s + l.amount, 0) + reserve - total;
  if (excess === 0 && !restored) return { budget: next, note: null };

  const notes: string[] = [];
  if (restored) notes.push(`the fix cut the reserve below ${MIN_RESERVE_PCT}%, so it is back to at least ${money(minReserve, currency)}`);

  if (excess < 0) {
    reserve -= excess; // under budget: the rest goes to the reserve
    notes.push(`the unallocated ${money(-excess, currency)} went into the reserve`);
  } else if (excess > 0) {
    const over = excess;
    const fromReserve = Math.min(excess, reserve - minReserve);
    reserve -= fromReserve;
    excess -= fromReserve;

    // take `amount` proportionally from `pool`, settling the rounding on the largest line
    const trim = (pool: Budget["lines"], amount: number) => {
      const sum = pool.reduce((s, l) => s + l.amount, 0);
      if (sum <= 0 || amount <= 0) return 0;
      const take = Math.min(amount, sum);
      let taken = 0;
      for (const l of pool) {
        const cut = Math.floor((l.amount * take) / sum);
        l.amount -= cut;
        taken += cut;
      }
      const biggest = pool.reduce((a, b) => (b.amount > a.amount ? b : a));
      const rest = Math.min(take - taken, biggest.amount);
      biggest.amount -= rest;
      return taken + rest;
    };
    const before = new Map(prev.lines.map((l) => [l.category.trim().toLowerCase(), l.amount]));
    const notRaised = lines.filter((l) => l.amount <= (before.get(l.category.trim().toLowerCase()) ?? -1));
    const fromUntouched = trim(notRaised, excess);
    const fromAll = trim(lines, excess - fromUntouched);
    const from = [
      fromReserve > 0 && `the reserve above ${MIN_RESERVE_PCT}%`,
      fromUntouched > 0 && "lines the fix didn't raise",
      fromAll > 0 && "every line, proportionally",
    ].filter(Boolean);
    notes.push(`it was ${money(over, currency)} over, taken back from ${from.join(" and ")}`);
  }

  return {
    budget: { lines: lines.filter((l) => l.amount > 0), reserve },
    note: `Budget guard: ${notes.join("; ")}. Lines + reserve = ${money(total, currency)}.`,
  };
}

/**
 * Runs after every checklist fix. A fix may reword, re-date or add tasks, but it may not quietly drop a
 * task nobody flagged (a live run lost its first-aid kit and rain tent this way). A dropped task comes
 * back unless an issue sent back in this round is about it, or its budget line was removed in the same fix.
 */
export function holdChecklist(
  next: ChecklistItem[],
  prev: ChecklistItem[],
  flagged: Pick<Issue, "message" | "fix">[],
  budget: Budget,
  prevBudget: Budget,
): { checklist: ChecklistItem[]; note: string | null } {
  const kw = (s: string) => new Set(keywords(s));
  const nextTasks = next.map((t) => kw(t.task));
  const asked = flagged.map((i) => kw(`${i.message} ${i.fix}`));
  const lineNow = new Set(budget.lines.map((l) => l.category.trim().toLowerCase()));
  const lineBefore = new Set(prevBudget.lines.map((l) => l.category.trim().toLowerCase()));

  const dropped = prev.filter((t) => {
    const k = kw(t.task);
    if (nextTasks.some((n) => overlapRatio(k, n) >= TASK_REWORDED_OVERLAP)) return false; // still there, maybe reworded
    if (asked.some((a) => overlapRatio(k, a) >= TASK_FLAGGED_OVERLAP)) return false; // the reviewer raised this task
    const cat = t.category.trim().toLowerCase();
    if (lineBefore.has(cat) && !lineNow.has(cat)) return false; // its budget line went in the same fix
    return true;
  });
  const back = dropped.slice(0, Math.max(0, MAX_CHECKLIST_TASKS - next.length));
  if (!back.length) return { checklist: next, note: null };

  const names = back.map((t) => `"${t.task}"`).join(", ");
  return {
    checklist: normalizeChecklist([...next, ...back]),
    note: `Checklist guard: the fix dropped ${back.length} task${back.length > 1 ? "s" : ""} nobody flagged (${names}), so ${back.length > 1 ? "they are" : "it is"} back.`,
  };
}

/**
 * Last-resort repair if the agents run out of revision rounds with blockers left.
 * Applied only to hard rule failures, so the plan the user gets is never broken.
 */
export function repairPlan(plan: Plan, input: EventInput, brief: Pick<Brief, "startTime" | "endTime">, today: string): Plan {
  // Budget: keep the reserve at >= MIN_RESERVE_PCT, scale lines to fit exactly.
  const lines = plan.budget.lines.filter((l) => l.amount > 0);
  const reserve = Math.max(plan.budget.reserve, Math.ceil((input.budget * MIN_RESERVE_PCT) / 100));
  const room = Math.max(0, input.budget - reserve);
  const spent = lines.reduce((s, l) => s + l.amount, 0);
  let budget: Budget = { lines, reserve };
  if (spent > room && spent > 0) {
    const scaled = lines.map((l) => ({ ...l, amount: Math.floor((l.amount * room) / spent) }));
    const used = scaled.reduce((s, l) => s + l.amount, 0);
    budget = { lines: scaled, reserve: input.budget - used };
  } else if (spent + reserve !== input.budget) {
    budget = { lines, reserve: input.budget - spent };
  }

  // Schedule: push clashing slots later, keeping each slot's length.
  const winEnd = toMinutes(brief.endTime) ?? 23 * 60 + 59;
  let cursor = -1;
  const schedule = plan.schedule
    .filter((s) => toMinutes(s.start) !== null && toMinutes(s.end) !== null)
    .map((s) => {
      let start = toMinutes(s.start)!;
      let end = toMinutes(s.end)!;
      if (end <= start) end = start + 30;
      const len = end - start;
      if (start < cursor) {
        start = cursor;
        end = start + len;
      }
      end = Math.min(end, Math.max(start + 5, winEnd));
      cursor = end;
      return { ...s, start: fromMinutes(start), end: fromMinutes(end) };
    });

  // Checklist: clamp due dates into [today, event date].
  const checklist = plan.checklist.map((t) => {
    let due = isValidDate(t.due) ? t.due : addDays(input.date, -1);
    if (daysBetween(input.date, due) > 0) due = input.date;
    if (daysBetween(today, due) < 0) due = today;
    return { ...t, due };
  });

  return { schedule, budget, checklist: normalizeChecklist(checklist) };
}
