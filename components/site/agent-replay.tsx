"use client";

/** A replay of a real run (recorded while testing): the agent room on the left, the rule checks on the right. */
import { motion } from "motion/react";
import { Check } from "lucide-react";
import clsx from "clsx";
import { site } from "@/lib/landing";

const LINES: { a: "C" | "A" | "E"; kind: string; text: string }[] = [
  { a: "C", kind: "assigned", text: 'Planned "8th Birthday Terrace Bash" and assigned 3 steps to Analyst' },
  { a: "A", kind: "delivered", text: "Budget split into 5 lines + ₹2,500 reserve" },
  { a: "A", kind: "delivered", text: "Checklist of 12 dated tasks" },
  { a: "E", kind: "flagged", text: "Review 1: volunteer roles miss child supervision" },
  { a: "A", kind: "fixed", text: "Added a volunteer to watch the children during play and food" },
  { a: "E", kind: "flagged", text: "Review 2: no first-aid kit, no rain plan for the terrace" },
  { a: "A", kind: "fixed", text: "Added a first-aid kit (due 10 Dec) and a rain canopy (due 12 Dec)" },
  { a: "E", kind: "approved", text: "Review 3: 79 rule checks clean, 3 of 3 issues fixed" },
];

const AVATAR = { C: "bg-mastermind", A: "bg-workhorse", E: "bg-devil" };
const NAME = { C: "Chair", A: "Analyst", E: "Examiner" };
const KIND: Record<string, string> = {
  assigned: "text-mastermind",
  delivered: "text-workhorse",
  fixed: "text-workhorse",
  flagged: "text-devil",
  approved: "text-rise",
};

export function AgentReplay() {
  return (
    <div className="overflow-hidden rounded-[6px] border border-line bg-bg-2 shadow-[0_40px_120px_-40px_rgba(45,74,50,0.45)]">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <span className="flex items-center gap-2 text-sm font-medium">
          <span className="h-2 w-2 animate-pulse rounded-full bg-rise" aria-hidden /> Agent room
        </span>
        <span className="text-sm text-muted">Signed off in 3 reviews</span>
      </div>
      <div className="grid md:grid-cols-[1.25fr_1fr]">
        <ol className="space-y-1.5 p-4" aria-label="Example agent log">
          {LINES.map((l, i) => (
            <motion.li
              key={i}
              initial={{ opacity: 0, x: -14 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, margin: "0px 0px -10% 0px" }}
              transition={{ delay: 0.3 + i * 0.28, duration: 0.5 }}
              className="flex gap-3 rounded-[4px] bg-bg px-3 py-2.5"
            >
              <span className={clsx("grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold text-white", AVATAR[l.a])} aria-hidden>
                {l.a}
              </span>
              <p className="text-sm leading-snug">
                <span className="sr-only">{NAME[l.a]} </span>
                <span className={clsx("mr-2 font-mono text-[0.68rem] uppercase tracking-wider", KIND[l.kind])}>{l.kind}</span>
                {l.text}
              </p>
            </motion.li>
          ))}
        </ol>
        <div className="border-t border-line p-5 md:border-l md:border-t-0">
          <p className="text-sm font-medium">Checked in code, every round</p>
          <ul className="mt-3">
            {site.ruleChecks.map((c, i) => (
              <motion.li
                key={c}
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true }}
                transition={{ delay: 0.6 + i * 0.12 }}
                className="flex gap-2.5 border-b border-line py-2.5 text-sm last:border-0"
              >
                <Check size={16} className="mt-0.5 shrink-0 text-rise" aria-hidden />
                {c}
              </motion.li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted">Then an AI review looks for real-world risks: weather, crowd safety and food per guest.</p>
        </div>
      </div>
    </div>
  );
}
