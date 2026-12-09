import type { Deliverable, IssueRecord } from "@/lib/types";

/** One Workhorse fix pass for one deliverable, as before → after lines. */
export interface FixRecord {
  round: number;
  deliverable: Deliverable;
  changes: string[];
}

const SEV: Record<IssueRecord["severity"], string> = { blocker: "text-fall", major: "text-amber", minor: "text-ash" };

/** Every issue Examiner raised, its source and outcome, next to what Analyst changed. */
export function ReviewPanel({ issues, fixes }: { issues: IssueRecord[]; fixes: FixRecord[] }) {
  if (!issues.length)
    return <p className="card p-5 text-ash">Examiner (Devil&apos;s Advocate) found nothing to fix on the first pass. Every rule check passed and the AI review raised no issues.</p>;
  return (
    <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr]">
      <div>
        <p className="mb-3 text-sm text-ash">What Examiner (Devil&apos;s Advocate) caught, and what happened next.</p>
        <ul className="space-y-2">
          {issues.map((i) => (
            <li key={i.id} className="card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`chip ${SEV[i.severity]}`}>{i.severity}</span>
                <span className="chip text-ash">{i.source === "rule" ? "rule check" : "AI review"}</span>
                <span className="chip text-ash">{i.deliverable}</span>
                <span className={`ml-auto text-xs ${i.status === "fixed" ? "text-rise" : "text-amber"}`}>
                  {i.status === "fixed" ? `✓ Fixed${i.resolvedInRound ? ` · round ${i.resolvedInRound}` : ""}` : i.status === "risk-noted" ? "Noted as a risk" : "Open"}
                </span>
              </div>
              <p className="mt-2.5 text-sm leading-relaxed">{i.message}</p>
              <p className="mt-1 text-sm text-ash">→ {i.fix}</p>
              {i.note && <p className="mt-1 text-xs text-ash/80">Reviewer: {i.note}</p>}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-3 text-sm text-ash">What Analyst (Workhorse) changed (before → after).</p>
        {fixes.length ? (
          <ol className="space-y-2">
            {fixes.map((f, k) => (
              <li key={k} className="card p-4">
                <p className="kicker">
                  Round {f.round} · {f.deliverable}
                </p>
                <ul className="mt-2 space-y-1">
                  {f.changes.slice(0, 12).map((c, j) => (
                    <li key={j} className="num text-xs leading-relaxed text-paper/85">
                      {c}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        ) : (
          <p className="card p-4 text-sm text-ash">No revisions were needed.</p>
        )}
      </div>
    </div>
  );
}
