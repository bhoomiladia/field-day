// Human-readable before → after lines for the agent room, when Workhorse fixes a deliverable.

import { budgetTotal, money } from "./format";
import { categoryKey } from "./text";
import type { Budget, ChecklistItem, Currency, DeliverableChange, ScheduleItem } from "./types";

/** Shown when a fix only changed wording. */
export const REWORDED = "Reworded without changing times, amounts or dates.";

/** Added, changed and removed lines, then the reserve and total if they moved. */
function diffBudget(before: Budget, after: Budget, c: Currency): string[] {
  const out: string[] = [];
  const old = new Map(before.lines.map((l) => [categoryKey(l.category), l]));
  const now = new Set(after.lines.map((l) => categoryKey(l.category)));
  for (const l of after.lines) {
    const prev = old.get(categoryKey(l.category));
    if (!prev) out.push(`Added ${l.category}: ${money(l.amount, c)}`);
    else if (prev.amount !== l.amount) out.push(`${l.category}: ${money(prev.amount, c)} → ${money(l.amount, c)}`);
  }
  for (const l of before.lines) if (!now.has(categoryKey(l.category))) out.push(`Removed ${l.category}`);
  if (after.reserve !== before.reserve) out.push(`Reserve: ${money(before.reserve, c)} → ${money(after.reserve, c)}`);
  const [was, is] = [budgetTotal(before), budgetTotal(after)];
  if (is !== was) out.push(`Total: ${money(was, c)} → ${money(is, c)}`);
  return out;
}

/** Added, moved and removed slots, matched by title. */
function diffSchedule(before: ScheduleItem[], after: ScheduleItem[]): string[] {
  const out: string[] = [];
  const old = new Map(before.map((s) => [s.title, s]));
  const now = new Set(after.map((s) => s.title));
  for (const s of after) {
    const prev = old.get(s.title);
    if (!prev) out.push(`Added ${s.start}–${s.end} ${s.title}`);
    else if (prev.start !== s.start || prev.end !== s.end) out.push(`${s.title}: ${prev.start}–${prev.end} → ${s.start}–${s.end}`);
  }
  for (const s of before) if (!now.has(s.title)) out.push(`Removed ${s.title}`);
  return out;
}

/** Added, re-dated and removed tasks, matched by wording. */
function diffChecklist(before: ChecklistItem[], after: ChecklistItem[]): string[] {
  const out: string[] = [];
  const old = new Map(before.map((t) => [t.task, t]));
  const now = new Set(after.map((t) => t.task));
  for (const t of after) {
    const prev = old.get(t.task);
    if (!prev) out.push(`Added "${t.task}" (due ${t.due})`);
    else if (prev.due !== t.due) out.push(`"${t.task}": due ${prev.due} → ${t.due}`);
  }
  for (const t of before) if (!now.has(t.task)) out.push(`Removed "${t.task}"`);
  return out;
}

/** What changed when Workhorse fixed a deliverable, one line per change. */
export function diffDeliverable(change: DeliverableChange, currency: Currency): string[] {
  let out: string[];
  switch (change.deliverable) {
    case "budget":
      out = diffBudget(change.before, change.after, currency);
      break;
    case "schedule":
      out = diffSchedule(change.before, change.after);
      break;
    case "checklist":
      out = diffChecklist(change.before, change.after);
      break;
  }
  return out.length ? out : [REWORDED];
}
