// Hard limits that hold even if a model ignores its prompt: the budget and checklist guards run after
// every fix, and the safety repair runs before a plan reaches the user if hard failures are left.

import { addDays, daysBetween, fromMinutes, isValidDate, money, toMinutes } from "./format";
import { keywords, overlapRatio } from "./text";
import type { Brief, Budget, ChecklistItem, Currency, EventInput, Issue, Plan } from "./types";
import { MAX_CHECKLIST_TASKS, MIN_RESERVE_PCT, normalizeChecklist } from "./validators";

/** holdChecklist: a dropped task counts as still present if a new task shares this much of its wording... */
export const TASK_REWORDED_OVERLAP = 0.5;
/** ...and as deliberately removed if a flagged issue shares this much. */
export const TASK_FLAGGED_OVERLAP = 0.6;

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
