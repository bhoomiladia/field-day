import type { FixRecord } from "@/components/planner/types";
import type { IssueRecord, Severity } from "@/lib/types";

const SEVERITY_COLOR: Record<Severity, string> = { blocker: "text-fall", major: "text-amber", minor: "text-ash" };
/** Most before → after lines shown per fix. */
const MAX_CHANGES = 12;

/** What happened to an issue: fixed (and in which round), noted as a risk, or still open. */
function outcome(issue: IssueRecord): string {
  switch (issue.status) {
    case "fixed":
      return issue.resolvedInRound ? `✓ Fixed · round ${issue.resolvedInRound}` : "✓ Fixed";
    case "risk-noted":
      return "Noted as a risk";
    case "open":
      return "Open";
  }
}

/** One issue: severity, source, deliverable, outcome, and the fix that was asked for. */
function IssueCard({ issue }: { issue: IssueRecord }) {
  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`chip ${SEVERITY_COLOR[issue.severity]}`}>{issue.severity}</span>
        <span className="chip text-ash">{issue.source === "rule" ? "rule check" : "AI review"}</span>
        <span className="chip text-ash">{issue.deliverable}</span>
        <span className={`ml-auto text-xs ${issue.status === "fixed" ? "text-rise" : "text-amber"}`}>{outcome(issue)}</span>
      </div>
      <p className="mt-2.5 text-sm leading-relaxed">{issue.message}</p>
      <p className="mt-1 text-sm text-ash">→ {issue.fix}</p>
      {issue.note && <p className="mt-1 text-xs text-ash">Reviewer: {issue.note}</p>}
    </li>
  );
}

/** Every issue Examiner raised, its source and outcome, next to what Analyst changed. */
export function ReviewPanel({ issues, fixes }: { issues: IssueRecord[]; fixes: FixRecord[] }) {
  if (!issues.length) {
    return (
      <p className="card p-5 text-ash">
        Examiner (Devil&apos;s Advocate) found nothing to fix on the first pass. Every rule check passed and the AI review raised no issues.
      </p>
    );
  }
  return (
    <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr]">
      <div>
        <p className="mb-3 text-sm text-ash">What Examiner (Devil&apos;s Advocate) caught, and what happened next.</p>
        <ul className="space-y-2">
          {issues.map((i) => (
            <IssueCard key={i.id} issue={i} />
          ))}
        </ul>
      </div>
      <div>
        <p className="mb-3 text-sm text-ash">What Analyst (Workhorse) changed (before → after).</p>
        {fixes.length ? (
          <ol className="space-y-2">
            {fixes.map((f) => (
              <li key={`${f.round}-${f.deliverable}`} className="card p-4">
                <p className="kicker">
                  Round {f.round} · {f.deliverable}
                </p>
                <ul className="mt-2 space-y-1">
                  {[...new Set(f.changes)].slice(0, MAX_CHANGES).map((c) => (
                    <li key={c} className="num text-xs leading-relaxed text-paper/85">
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
