"use client";

/** A replay of a real run (recorded while testing): the agent room on the left, the rule checks on the right. */
import { motion } from "motion/react";
import { Check } from "lucide-react";
import clsx from "clsx";
import { AGENT_META } from "@/lib/agent-meta";
import { site } from "@/lib/landing";
import type { AgentName } from "@/lib/types";

type ReplayKind = "assigned" | "delivered" | "flagged" | "fixed" | "approved";

interface ReplayLine {
  id: string;
  agent: AgentName;
  kind: ReplayKind;
  text: string;
}

const LINES: ReplayLine[] = [
  { id: "brief", agent: "mastermind", kind: "assigned", text: 'Planned "8th Birthday Terrace Bash" and assigned 3 steps to Analyst' },
  { id: "budget", agent: "workhorse", kind: "delivered", text: "Budget split into 5 lines + ₹2,500 reserve" },
  { id: "checklist", agent: "workhorse", kind: "delivered", text: "Checklist of 12 dated tasks" },
  { id: "review-1", agent: "devil", kind: "flagged", text: "Review 1: volunteer roles miss child supervision" },
  { id: "fix-1", agent: "workhorse", kind: "fixed", text: "Added a volunteer to watch the children during play and food" },
  { id: "review-2", agent: "devil", kind: "flagged", text: "Review 2: no first-aid kit, no rain plan for the terrace" },
  { id: "fix-2", agent: "workhorse", kind: "fixed", text: "Added a first-aid kit (due 10 Dec) and a rain canopy (due 12 Dec)" },
  { id: "sign-off", agent: "devil", kind: "approved", text: "Review 3: 79 rule checks clean, 3 of 3 issues fixed" },
];

const KIND_COLOUR: Record<ReplayKind, string> = {
  assigned: "text-mastermind",
  delivered: "text-workhorse",
  fixed: "text-workhorse",
  flagged: "text-devil",
  approved: "text-rise",
};

/** One line of the recorded agent log. */
function ReplayRow({ line, order }: { line: ReplayLine; order: number }) {
  const agent = AGENT_META[line.agent];
  return (
    <motion.li
      initial={{ opacity: 0, x: -14 }}
      whileInView={{ opacity: 1, x: 0 }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ delay: 0.3 + order * 0.28, duration: 0.5 }}
      className="flex gap-3 rounded-[4px] bg-bg px-3 py-2.5"
    >
      <span
        className={clsx("grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-semibold text-white", agent.bg)}
        aria-hidden
      >
        {agent.letter}
      </span>
      <p className="text-sm leading-snug">
        <span className="sr-only">{agent.name} </span>
        <span className={clsx("mr-2 font-mono text-[0.68rem] tracking-wider uppercase", KIND_COLOUR[line.kind])}>{line.kind}</span>
        {line.text}
      </p>
    </motion.li>
  );
}

/** The recorded run: the agent log, and the rule checks run in code every round. */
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
          {LINES.map((line, order) => (
            <ReplayRow key={line.id} line={line} order={order} />
          ))}
        </ol>
        <div className="border-t border-line p-5 md:border-t-0 md:border-l">
          <p className="text-sm font-medium">Checked in code, every round</p>
          <ul className="mt-3">
            {site.ruleChecks.map((check, order) => (
              <motion.li
                key={check}
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true }}
                transition={{ delay: 0.6 + order * 0.12 }}
                className="flex gap-2.5 border-b border-line py-2.5 text-sm last:border-0"
              >
                <Check size={16} className="mt-0.5 shrink-0 text-rise" aria-hidden />
                {check}
              </motion.li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted">Then an AI review looks for real-world risks: weather, crowd safety and food per guest.</p>
        </div>
      </div>
    </div>
  );
}
