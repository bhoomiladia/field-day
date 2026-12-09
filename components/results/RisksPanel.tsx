import type { FinalResult } from "@/lib/types";

const LIKELY: Record<string, string> = { high: "text-fall", medium: "text-amber", low: "text-ash" };

/** Risks that remain even with a good plan, each with a mitigation. */
export function RisksPanel({ result }: { result: FinalResult }) {
  if (!result.risks.length) return <p className="card p-5 text-ash">No open risks were raised.</p>;
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {result.risks.map((r, i) => (
        <li key={i} className="card p-5">
          <span className={`chip ${LIKELY[r.likelihood] ?? "text-ash"}`}>{r.likelihood} likelihood</span>
          <p className="mt-3 font-medium">{r.risk}</p>
          <p className="mt-1 text-sm text-ash">Mitigation: {r.mitigation}</p>
        </li>
      ))}
    </ul>
  );
}
