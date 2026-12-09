"use client";

import { useEffect, useMemo, useState } from "react";
import { daysBetween, formatDay } from "@/lib/format";
import type { ChecklistItem, FinalResult } from "@/lib/types";

/** A task's identity for its tick: stable when tasks are re-sorted, unlike its position. */
const taskKey = (t: ChecklistItem) => `${t.due}|${t.task}`;

/** Ticked task keys saved for this event, or none if storage is empty, unavailable or unreadable. */
function loadTicks(storageKey: string): Record<string, boolean> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    if (typeof saved !== "object" || saved === null || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved).filter(([, v]) => v === true));
  } catch {
    return {};
  }
}

/** "event day", or how many days before the event a date is. */
function beforeEvent(due: string, eventDate: string): string {
  const n = daysBetween(due, eventDate);
  if (n === 0) return "event day";
  return `${n} day${n > 1 ? "s" : ""} before`;
}

/** Tasks grouped by due date; ticks are saved in the browser (localStorage) per event. */
export function ChecklistPanel({ result }: { result: FinalResult }) {
  const { plan, input, brief } = result;
  const storageKey = `field-day:${input.date}:${brief.title}`;
  const [done, setDone] = useState<Record<string, boolean>>(() => loadTicks(storageKey));
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(done));
    } catch (err) {
      console.warn("[field-day] could not save checklist ticks:", err);
    }
  }, [done, storageKey]);

  const groups = useMemo(() => {
    const byDue = new Map<string, ChecklistItem[]>();
    for (const item of plan.checklist) byDue.set(item.due, [...(byDue.get(item.due) ?? []), item]);
    return [...byDue.entries()];
  }, [plan.checklist]);

  const total = plan.checklist.length;
  // Only ticks for tasks in this plan count (old ticks may linger in storage).
  const count = plan.checklist.filter((t) => done[taskKey(t)]).length;

  return (
    <div>
      <div className="mb-4 flex items-center gap-3 text-sm text-ash">
        <span id="checklist-progress">
          {count} of {total} done
        </span>
        <span
          className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"
          role="progressbar"
          aria-labelledby="checklist-progress"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={count}
        >
          <span className="block h-full bg-rise transition-all" style={{ width: `${(count / Math.max(total, 1)) * 100}%` }} />
        </span>
      </div>
      <div className="space-y-5">
        {groups.map(([due, items]) => (
          <section key={due} aria-labelledby={`due-${due}`}>
            <h4 id={`due-${due}`} className="kicker mb-2">
              {formatDay(due, { day: "numeric", month: "short" })} · {beforeEvent(due, input.date)}
            </h4>
            <ul className="card divide-y divide-[var(--hair)]">
              {items.map((item) => {
                const key = taskKey(item);
                return (
                  <li key={key}>
                    <label className="flex cursor-pointer items-start gap-3 p-4">
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 accent-grass"
                        checked={done[key] === true}
                        onChange={(e) => setDone((d) => ({ ...d, [key]: e.target.checked }))}
                      />
                      <span className="flex-1">
                        <span className={done[key] ? "text-ash line-through" : ""}>{item.task}</span>
                        <span className="mt-0.5 block text-xs text-ash">
                          {item.category}
                          {item.owner ? ` · ${item.owner}` : ""}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
