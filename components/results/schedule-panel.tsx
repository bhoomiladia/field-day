import { formatDay } from "@/lib/format";
import type { FinalResult } from "@/lib/types";

/** The event day as a timeline: time, slot, notes and owner. */
export function SchedulePanel({ result }: { result: FinalResult }) {
  const { plan, input } = result;
  const day = formatDay(input.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <div>
      <p className="mb-4 text-sm text-ash">{day}</p>
      <ol className="card divide-y divide-[var(--hair)]">
        {plan.schedule.map((s) => (
          <li key={`${s.start}-${s.end}-${s.title}`} className="grid gap-1 p-4 sm:grid-cols-[150px_1fr_auto] sm:items-baseline sm:gap-6">
            <span className="num text-sm text-sky">
              {s.start} – {s.end}
            </span>
            <div>
              <p className="font-medium">{s.title}</p>
              {s.notes && <p className="mt-0.5 text-sm text-ash">{s.notes}</p>}
            </div>
            {s.owner && <span className="text-xs text-ash sm:text-right">{s.owner}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}
