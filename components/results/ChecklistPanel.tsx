"use client";

import { useEffect, useMemo, useState } from "react";
import { daysBetween } from "@/lib/format";
import type { ChecklistItem, FinalResult } from "@/lib/types";

/** Tasks grouped by due date; ticks are saved in the browser (localStorage) per event. */
export function ChecklistPanel({ result }: { result: FinalResult }) {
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
