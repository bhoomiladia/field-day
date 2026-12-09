// Deterministic checks used by the Devil's Advocate.
// The model is good at spotting soft risks; arithmetic, clashing times and
// impossible dates are checked here in plain code so they are never missed.
// Input validation lives in ./input, the budget/checklist guards and safety repair in ./guards.

import { daysBetween, isValidDate, money, toMinutes } from "./format";
import { keywords } from "./text";
import type { Brief, Budget, ChecklistItem, EventInput, Issue, Plan, ScheduleItem } from "./types";

export const MIN_RESERVE_PCT = 5;
/** Upper bounds on model output, so a runaway reply can't bloat the plan or the UI. */
export const MAX_BUDGET_LINES = 25;
export const MAX_CHECKLIST_TASKS = 40;
/** A gap between schedule slots longer than this (minutes) leaves guests waiting. */
export const MAX_SLOT_GAP_MIN = 90;
/** Lines + reserve below this share of the budget means money was left unallocated. */
export const MIN_ALLOCATED_SHARE = 0.97;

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
