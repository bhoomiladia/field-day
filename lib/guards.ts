// Hard limits that hold even if a model ignores its prompt: the budget and checklist guards run after
// every fix, and the safety repair runs before a plan reaches the user if hard failures are left.

import { addDays, daysBetween, fromMinutes, isValidDate, money, toMinutes } from "./format";
import { MAX_CHECKLIST_TASKS, RESERVE_PCT, minReserve } from "./limits";
import { normalizeChecklist } from "./normalize";
import { categoryKey, keywords, overlapRatio } from "./text";
import type { Brief, Budget, BudgetLine, ChecklistItem, Currency, EventInput, Issue, Plan, ScheduleItem } from "./types";

/** holdChecklist: a dropped task counts as still present if a new task shares this much of its wording... */
const TASK_REWORDED_OVERLAP = 0.5;
/** ...and as deliberately removed if a flagged issue shares this much. */
const TASK_FLAGGED_OVERLAP = 0.6;
/** repairPlan: a slot whose end isn't after its start gets this length (minutes). */
const DEFAULT_SLOT_MIN = 30;
/** repairPlan: the shortest slot it will leave at the end of the day (minutes). */
const MIN_SLOT_MIN = 5;
const LAST_MINUTE_OF_DAY = 23 * 60 + 59;

type Guarded<K extends string, V> = Record<K, V> & { note: string | null };
type ChecklistAndBudget = Pick<Plan, "checklist" | "budget">;

/** Takes `amount` proportionally from `pool` (mutating it), settling the rounding on the largest line. Returns what was taken. */
function trimLines(pool: BudgetLine[], amount: number): number {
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
}

/**
 * Runs after every budget fix. A fix may move money between lines, but it may not drop the reserve
 * below RESERVE_PCT.min or go over the total. Money is taken back in this order: reserve above the
 * minimum, then lines the fix did not raise (so the fix itself survives), then all lines.
 * Returns the held budget and a note for the log; note is null when the fix was already inside the limits.
 */
export function holdBudget(next: Budget, prev: Budget, total: number, currency: Currency): Guarded<"budget", Budget> {
  const floor = minReserve(total);
  const lines = next.lines.filter((l) => l.amount > 0).map((l) => ({ ...l }));
  let reserve = Math.max(next.reserve, floor);
  const restored = reserve > next.reserve;
  let excess = lines.reduce((s, l) => s + l.amount, 0) + reserve - total;
  if (excess === 0 && !restored) return { budget: next, note: null };

  const notes: string[] = [];
  if (restored) notes.push(`the fix cut the reserve below ${RESERVE_PCT.min}%, so it is back to at least ${money(floor, currency)}`);

  if (excess < 0) {
    reserve -= excess; // under budget: the rest goes to the reserve
    notes.push(`the unallocated ${money(-excess, currency)} went into the reserve`);
  } else if (excess > 0) {
    const over = excess;
    const fromReserve = Math.min(excess, reserve - floor);
    reserve -= fromReserve;
    excess -= fromReserve;

    const before = new Map(prev.lines.map((l) => [categoryKey(l.category), l.amount]));
    const notRaised = lines.filter((l) => l.amount <= (before.get(categoryKey(l.category)) ?? -1));
    const fromUntouched = trimLines(notRaised, excess);
    const fromAll = trimLines(lines, excess - fromUntouched);
    const from = [
      fromReserve > 0 && `the reserve above ${RESERVE_PCT.min}%`,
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
  after: ChecklistAndBudget,
  before: ChecklistAndBudget,
  flagged: Pick<Issue, "message" | "fix">[],
): Guarded<"checklist", ChecklistItem[]> {
  const next = after.checklist;
  const kw = (s: string) => new Set(keywords(s));
  const nextTasks = next.map((t) => kw(t.task));
  const asked = flagged.map((i) => kw(`${i.message} ${i.fix}`));
  const lineNow = new Set(after.budget.lines.map((l) => categoryKey(l.category)));
  const lineBefore = new Set(before.budget.lines.map((l) => categoryKey(l.category)));

  const dropped = before.checklist.filter((t) => {
    const k = kw(t.task);
    if (nextTasks.some((n) => overlapRatio(k, n) >= TASK_REWORDED_OVERLAP)) return false; // still there, maybe reworded
    if (asked.some((a) => overlapRatio(k, a) >= TASK_FLAGGED_OVERLAP)) return false; // the reviewer raised this task
    const cat = categoryKey(t.category);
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

/** Lines scaled to fit beside a reserve of at least RESERVE_PCT.min, so lines + reserve = the total exactly. */
function repairBudget(budget: Budget, total: number): Budget {
  const lines = budget.lines.filter((l) => l.amount > 0);
  const reserve = Math.max(budget.reserve, minReserve(total));
  const room = Math.max(0, total - reserve);
  const spent = lines.reduce((s, l) => s + l.amount, 0);
  if (spent > room && spent > 0) {
    const scaled = lines.map((l) => ({ ...l, amount: Math.floor((l.amount * room) / spent) }));
    const used = scaled.reduce((s, l) => s + l.amount, 0);
    return { lines: scaled, reserve: total - used };
  }
  return { lines, reserve: total - spent };
}

/** Readable slots, each pushed later to clear the one before it (keeping its length), inside the event's end. */
function repairSchedule(schedule: ScheduleItem[], endTime: string): ScheduleItem[] {
  const winEnd = toMinutes(endTime) ?? LAST_MINUTE_OF_DAY;
  let cursor = -1;
  return schedule.flatMap((s) => {
    const rawStart = toMinutes(s.start);
    const rawEnd = toMinutes(s.end);
    if (rawStart === null || rawEnd === null) return [];
    const len = rawEnd > rawStart ? rawEnd - rawStart : DEFAULT_SLOT_MIN;
    const start = Math.max(rawStart, cursor);
    const end = Math.min(start + len, Math.max(start + MIN_SLOT_MIN, winEnd));
    cursor = end;
    return [{ ...s, start: fromMinutes(start), end: fromMinutes(end) }];
  });
}

/** Due dates clamped into [today, event date]; unreadable ones move to the day before the event. */
function repairChecklist(checklist: ChecklistItem[], eventDate: string, today: string): ChecklistItem[] {
  return normalizeChecklist(
    checklist.map((t) => {
      let due = isValidDate(t.due) ? t.due : addDays(eventDate, -1);
      if (daysBetween(eventDate, due) > 0) due = eventDate;
      if (daysBetween(today, due) < 0) due = today;
      return { ...t, due };
    }),
  );
}

/**
 * Last-resort repair if the agents run out of revision rounds with blockers left.
 * Applied only to hard rule failures, so the plan the user gets is never broken.
 */
export function repairPlan(plan: Plan, input: EventInput, brief: Pick<Brief, "startTime" | "endTime">, today: string): Plan {
  return {
    schedule: repairSchedule(plan.schedule, brief.endTime),
    budget: repairBudget(plan.budget, input.budget),
    checklist: repairChecklist(plan.checklist, input.date, today),
  };
}

/** The plan after a fix, held to the budget and checklist guards, plus a note for each guard that stepped in. */
export interface GuardedFix {
  plan: Plan;
  notes: string[];
}

/**
 * Applies the revised parts of a fix to `before`, then runs the guards on whatever changed:
 * the budget guard on a budget fix, and the checklist guard on a checklist fix.
 */
export function applyFix(before: Plan, revised: Partial<Plan>, flagged: Issue[], input: EventInput): GuardedFix {
  let plan: Plan = { ...before, ...revised };
  const notes: string[] = [];
  if (revised.budget) {
    const held = holdBudget(plan.budget, before.budget, input.budget, input.currency);
    plan = { ...plan, budget: held.budget };
    if (held.note) notes.push(held.note);
  }
  if (revised.checklist) {
    const kept = holdChecklist(plan, before, flagged);
    plan = { ...plan, checklist: kept.checklist };
    if (kept.note) notes.push(kept.note);
  }
  return { plan, notes };
}
