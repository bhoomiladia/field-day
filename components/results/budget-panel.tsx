import { budgetTotal, money } from "@/lib/format";
import type { FinalResult } from "@/lib/types";

/** Decorative fills for the split bar; each line's colour is repeated next to it in the table. */
const SWATCHES = ["#4f9ca6", "#8fb35a", "#e8b04b", "#c78bd6", "#e07a5f", "#7fb7d9", "#b5c97a", "#d9a7a0", "#9aa5ce", "#e2c799"];
const RESERVE_SWATCH = "var(--muted)";

/** A row of the table (a budget line, or the reserve) with its colour and a key that is unique even for repeated categories. */
interface Row {
  id: string;
  category: string;
  amount: number;
  notes: string;
  color: string;
}

const percent = (part: number, whole: number) => (part / Math.max(whole, 1)) * 100;

/** A split bar and a table whose lines + reserve add up to the total budget. */
export function BudgetPanel({ result }: { result: FinalResult }) {
  const { plan, input } = result;
  const c = input.currency;
  const total = budgetTotal(plan.budget);
  const exact = total === input.budget;
  const rows: Row[] = [
    ...plan.budget.lines.map((l, i) => ({ ...l, id: `${i}:${l.category}`, color: SWATCHES[i % SWATCHES.length] ?? RESERVE_SWATCH })),
    {
      id: "reserve",
      category: "Contingency reserve",
      amount: plan.budget.reserve,
      notes: "Held back for surprises",
      color: RESERVE_SWATCH,
    },
  ];
  return (
    <div>
      <p className={`mb-4 text-sm ${exact ? "text-rise" : "text-amber"}`}>
        {exact ? "✓" : "!"} Lines + reserve = {money(total, c)} of {money(input.budget, c)} · {money(input.budget / input.guests, c)} per
        guest
      </p>
      {/* The table below has the same numbers, so the bar is decorative. */}
      <div className="flex h-4 w-full overflow-hidden rounded-full bg-line" aria-hidden>
        {rows.map((r) => (
          <span
            key={r.id}
            style={{ width: `${percent(r.amount, total)}%`, background: r.color }}
            title={`${r.category}: ${money(r.amount, c)}`}
          />
        ))}
      </div>
      <table className="mt-6 w-full text-left text-sm">
        <caption className="sr-only">Budget lines</caption>
        <thead className="text-xs text-ash">
          <tr className="hairline border-b">
            <th className="py-2 font-normal">Category</th>
            <th className="hidden py-2 font-normal md:table-cell">What it covers</th>
            <th className="py-2 text-right font-normal">Amount</th>
            <th className="py-2 text-right font-normal">Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="hairline border-b align-top">
              <td className="py-3 pr-3">
                <span className="mr-2 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: r.color }} aria-hidden />
                {r.category}
                <p className="mt-0.5 text-xs text-ash md:hidden">{r.notes}</p>
              </td>
              <td className="hidden py-3 pr-3 text-ash md:table-cell">{r.notes}</td>
              <td className="num py-3 text-right">{money(r.amount, c)}</td>
              <td className="num py-3 pl-3 text-right text-ash">{percent(r.amount, input.budget).toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td className="py-3 font-medium">Total</td>
            <td className="hidden md:table-cell" />
            <td className="num py-3 text-right font-medium">{money(total, c)}</td>
            <td className="num py-3 pl-3 text-right text-ash">100%</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
