// Deterministic checks used by the Devil's Advocate.
// The model is good at spotting soft risks; arithmetic, clashing times and impossible dates are
// checked here in plain code so they are never missed. Model output is cleaned in ./normalize,
// user input is validated in ./input, and the budget/checklist guards and safety repair live in ./guards.

import { daysBetween, isValidDate, money, toMinutes } from "./format";
import { MAX_SLOT_GAP_MIN, MIN_ALLOCATED_SHARE, MIN_CHECKLIST_TASKS, MIN_SCHEDULE_SLOTS, RESERVE_PCT, minReserve } from "./limits";
import { FOOD_CATEGORY_RE, categoryKey, keywords } from "./text";
import type { Brief, Budget, ChecklistItem, Deliverable, EventInput, Issue, Plan, ScheduleItem, Severity } from "./types";

/** What one group of checks found. */
export interface CheckResult {
  issues: Issue[];
  /** Individual assertions evaluated. */
  count: number;
  /** Computed numbers handed to the AI critic, so it never has to do the maths itself. */
  facts: string[];
}

type EventHours = Pick<Brief, "startTime" | "endTime">;

/** A rule finding, before it is tied to a deliverable. */
interface Finding {
  check: string;
  /** Distinguishes repeats of one check, e.g. the slot or line index. */
  key?: number;
  severity: Severity;
  message: string;
  fix: string;
}

/** Collects findings for one deliverable as issues with stable ids, e.g. "R-schedule-clash-2". */
function issueSink(deliverable: Deliverable): { issues: Issue[]; add: (f: Finding) => void } {
  const issues: Issue[] = [];
  const add = ({ check, key, severity, message, fix }: Finding) => {
    const id = key === undefined ? `R-${check}` : `R-${check}-${key}`;
    issues.push({ id, deliverable, severity, source: "rule", check, message, fix });
  };
  return { issues, add };
}

// ---------------------------------------------------------------- schedule

/** A slot that has passed the format check, with its times in minutes. */
interface TimedSlot {
  item: ScheduleItem;
  index: number;
  start: number;
  end: number;
}

/** Checks one readable slot against the event hours and the slot before it. Returns the number of checks run. */
function checkSlot(slot: TimedSlot, prev: TimedSlot | null, hours: EventHours, add: (f: Finding) => void): number {
  const { item, index, start, end } = slot;
  const winStart = toMinutes(hours.startTime);
  const winEnd = toMinutes(hours.endTime);
  let count = 1;
  if (end <= start) {
    add({
      check: "schedule-ends-before-start",
      key: index,
      severity: "blocker",
      message: `"${item.title}" ends (${item.end}) before it starts (${item.start}).`,
      fix: "Give the slot an end time after its start time.",
    });
  }
  if (winStart !== null && winEnd !== null) {
    count++;
    if (start < winStart || end > winEnd) {
      add({
        check: "schedule-window",
        key: index,
        severity: "major",
        message: `"${item.title}" (${item.start}–${item.end}) falls outside the event hours ${hours.startTime}–${hours.endTime}.`,
        fix: `Keep every slot between ${hours.startTime} and ${hours.endTime}.`,
      });
    }
  }
  if (!prev) return count;
  count++;
  if (start < prev.end) {
    add({
      check: "schedule-clash",
      key: index,
      severity: "blocker",
      message: `"${prev.item.title}" (${prev.item.start}–${prev.item.end}) clashes with "${item.title}" (${item.start}–${item.end}).`,
      fix: `Move "${item.title}" to start at or after ${prev.item.end}, or shorten the earlier slot.`,
    });
  } else if (start - prev.end > MAX_SLOT_GAP_MIN) {
    add({
      check: "schedule-gap",
      key: index,
      severity: "minor",
      message: `There is a ${start - prev.end}-minute dead gap before "${item.title}".`,
      fix: "Fill or close the gap so guests are not left waiting.",
    });
  }
  return count;
}

/** Slots are readable, inside the event hours, in order, without clashes or long dead gaps. */
export function checkSchedule(schedule: ScheduleItem[], hours: EventHours): CheckResult {
  const { issues, add } = issueSink("schedule");
  let count = 1;
  if (schedule.length < MIN_SCHEDULE_SLOTS) {
    add({
      check: "schedule-size",
      severity: "major",
      message: `The schedule has only ${schedule.length} slot(s).`,
      fix: `Break the day into at least ${MIN_SCHEDULE_SLOTS} clear slots, including arrival and wrap-up.`,
    });
  }

  // The latest-ending slot so far: a new slot clashes if it starts before that one ends.
  let prev: TimedSlot | null = null;
  schedule.forEach((item, index) => {
    const start = toMinutes(item.start);
    const end = toMinutes(item.end);
    count++;
    if (start === null || end === null) {
      add({
        check: "schedule-time-format",
        key: index,
        severity: "blocker",
        message: `"${item.title}" has an unreadable time (${item.start}–${item.end}).`,
        fix: "Use 24-hour HH:MM times.",
      });
      return;
    }
    const slot = { item, index, start, end };
    count += checkSlot(slot, prev, hours, add);
    if (!prev || end > prev.end) prev = slot;
  });

  return { issues, count, facts: [`Schedule: ${schedule.length} slots, event hours ${hours.startTime}–${hours.endTime}.`] };
}

// ---------------------------------------------------------------- budget

/** Food spend facts for the AI critic. */
function foodFact(budget: Budget, input: EventInput): string {
  const c = input.currency;
  const food = budget.lines.filter((l) => FOOD_CATEGORY_RE.test(l.category)).reduce((s, l) => s + l.amount, 0);
  if (food <= 0) return "Food lines: none found in the budget.";
  const share = ((food / input.budget) * 100).toFixed(0);
  return `Food lines: ${money(food, c)} = ${money(food / Math.max(input.guests, 1), c)} per guest (${share}% of the budget).`;
}

/** Totals: never over the budget, nothing left unallocated, a big enough reserve. */
function checkBudgetTotals(budget: Budget, input: EventInput, add: (f: Finding) => void): void {
  const c = input.currency;
  const spent = budget.lines.reduce((s, l) => s + l.amount, 0);
  const total = spent + budget.reserve;
  if (total > input.budget) {
    const over = money(total - input.budget, c);
    add({
      check: "budget-over",
      severity: "blocker",
      message: `The plan spends ${money(total, c)}, which is ${over} over the ${money(input.budget, c)} budget.`,
      fix: `Remove exactly ${over} from the lines (lines now ${money(spent, c)}, reserve ${money(budget.reserve, c)}) so lines + reserve = ${money(input.budget, c)}.`,
    });
  }
  if (total < input.budget * MIN_ALLOCATED_SHARE) {
    const left = money(input.budget - total, c);
    add({
      check: "budget-unallocated",
      severity: "minor",
      message: `${left} of the budget is not allocated.`,
      fix: `Add exactly ${left} to the reserve or a line that needs it.`,
    });
  }
  const reservePct = (budget.reserve / input.budget) * 100;
  if (reservePct < RESERVE_PCT.min) {
    add({
      check: "budget-reserve",
      severity: "major",
      message: `The contingency reserve is ${reservePct.toFixed(1)}% of the budget. A small surprise would cause overspending.`,
      fix: `Hold back at least ${RESERVE_PCT.min}% (${money(minReserve(input.budget), c)}) as reserve.`,
    });
  }
}

/** Lines add up to the budget with a reserve of at least RESERVE_PCT.min, every line positive and listed once. */
export function checkBudget(budget: Budget, input: EventInput): CheckResult {
  const { issues, add } = issueSink("budget");
  const c = input.currency;
  const seen = new Set<string>();
  budget.lines.forEach((l, index) => {
    if (!(l.amount > 0)) {
      add({
        check: "budget-non-positive",
        key: index,
        severity: "blocker",
        message: `"${l.category}" has an amount of ${money(l.amount, c)}.`,
        fix: "Every line needs a positive amount, or remove the line.",
      });
    }
    const key = categoryKey(l.category);
    if (seen.has(key)) {
      add({
        check: "budget-duplicate",
        key: index,
        severity: "minor",
        message: `"${l.category}" appears twice in the budget.`,
        fix: "Merge the duplicate lines into one.",
      });
    }
    seen.add(key);
  });
  checkBudgetTotals(budget, input, add);

  const spent = budget.lines.reduce((s, l) => s + l.amount, 0);
  const reservePct = ((budget.reserve / input.budget) * 100).toFixed(1);
  return {
    issues,
    // per line: amount + duplicate; then over, unallocated and reserve
    count: budget.lines.length * 2 + 3,
    facts: [
      `Budget: total ${money(input.budget, c)} (fixed, cannot grow), lines sum to ${money(spent, c)}, reserve ${money(budget.reserve, c)} (${reservePct}%).`,
      `Whole budget per guest, covering ALL costs (not just food): ${money(input.budget / input.guests, c)} for ${input.guests} guests.`,
      foodFact(budget, input),
    ],
  };
}

// ---------------------------------------------------------------- checklist

/** When the checks run: the event and today's date. */
interface Dates {
  input: EventInput;
  today: string;
}

/** One task's due date: readable, not after the event, not already past. Returns the number of checks run. */
function checkDueDate(task: ChecklistItem, index: number, { input, today }: Dates, add: (f: Finding) => void): number {
  if (!isValidDate(task.due)) {
    // A blocker, so the safety repair fixes it if it survives review (an unreadable date would break the calendar export).
    add({
      check: "checklist-date-format",
      key: index,
      severity: "blocker",
      message: `"${task.task}" has no valid due date (${task.due || "empty"}).`,
      fix: "Give every task a YYYY-MM-DD due date.",
    });
    return 1;
  }
  if (daysBetween(input.date, task.due) > 0) {
    add({
      check: "checklist-after-event",
      key: index,
      severity: "blocker",
      message: `"${task.task}" is due ${task.due}, after the event on ${input.date}.`,
      fix: `Move it to on or before ${input.date}.`,
    });
  }
  if (daysBetween(today, task.due) < 0) {
    add({
      check: "checklist-overdue",
      key: index,
      severity: "major",
      message: `"${task.task}" is due ${task.due}, which is already in the past.`,
      fix: `Reschedule it between ${today} and ${input.date}.`,
    });
  }
  return 3;
}

/** True if some task's keywords match one of the category's keywords (either may be a prefix of the other). */
function isCovered(categoryWords: string[], taskWords: string[][]): boolean {
  return taskWords.some((h) => categoryWords.some((w) => h.some((x) => x.startsWith(w) || w.startsWith(x))));
}

/** Enough tasks, every due date valid and in range, and every paid budget line booked by some task. */
export function checkChecklist(checklist: ChecklistItem[], budget: Budget, input: EventInput, today: string): CheckResult {
  const { issues, add } = issueSink("checklist");
  let count = 1;
  if (checklist.length < MIN_CHECKLIST_TASKS) {
    add({
      check: "checklist-size",
      severity: "major",
      message: `The checklist has only ${checklist.length} task(s).`,
      fix: `List every booking, purchase and confirmation needed (at least ${MIN_CHECKLIST_TASKS} tasks).`,
    });
  }
  checklist.forEach((task, index) => {
    count += checkDueDate(task, index, { input, today }, add);
  });

  // Every paid budget line should have at least one task that books or buys it.
  const taskWords = checklist.map((t) => keywords(`${t.task} ${t.category}`));
  budget.lines.forEach((l, index) => {
    const words = keywords(l.category);
    if (words.length === 0) return;
    count++;
    if (!isCovered(words, taskWords)) {
      add({
        check: "checklist-coverage",
        key: index,
        severity: "major",
        message: `The budget pays for "${l.category}" (${money(l.amount, input.currency)}) but no task books, buys or confirms it.`,
        fix: `Add a dated task for "${l.category}".`,
      });
    }
  });

  const lead = daysBetween(today, input.date);
  return {
    issues,
    count,
    facts: [`Lead time: ${lead} day(s) from ${today} to the event on ${input.date}.`, `Checklist: ${checklist.length} tasks.`],
  };
}

/** Runs every rule check on the plan. */
export function checkPlan(plan: Plan, input: EventInput, hours: EventHours, today: string): CheckResult {
  const parts = [
    checkSchedule(plan.schedule, hours),
    checkBudget(plan.budget, input),
    checkChecklist(plan.checklist, plan.budget, input, today),
  ];
  return {
    issues: parts.flatMap((p) => p.issues),
    count: parts.reduce((s, p) => s + p.count, 0),
    facts: parts.flatMap((p) => p.facts),
  };
}
