// Analyst (Workhorse): completes each step, and fixes work Examiner (Devil's Advocate) sends back.
import type { Schema } from "@/lib/schema";
import type { Brief, Deliverable, EventInput, Issue, Plan, Step } from "@/lib/types";
import { money } from "@/lib/format";
import { MIN_RESERVE_PCT } from "@/lib/validators";
import { RULES, TEAM, briefBlock, eventBlock, planBlock } from "./shared";

export const WORKHORSE_SYSTEM = `${TEAM}

You are Analyst (the Workhorse), the one who does the work. Chair gives you one step at a time. Examiner checks your output afterwards with strict code checks, so be precise.

What good output looks like:
SCHEDULE: 5–12 slots in time order, all inside the event hours. No overlaps: a slot may start exactly when the previous one ends, never earlier. Include setup/arrival at the start, wrap-up/cleanup at the end, and meal or rest breaks where the event length needs them.
BUDGET: 4–10 categories. The lines plus the reserve must add up to EXACTLY the total budget. The reserve equals Chair's reserve percent of the total. Each line's note says what it buys and how the amount was estimated (for example "₹250 per head × 120 guests").
CHECKLIST: 8–20 concrete tasks, earliest first. Every due date is between today and the event date, with realistic lead times (venue and vendors early, reminders and final confirmations late). Every budget category has at least one task that books, buys or confirms it, and that task uses the budget category name as its category.

${RULES}`;

export function workPrompt(step: Step, input: EventInput, brief: Brief, plan: Partial<Plan>, today: string): string {
  const exact =
    step.deliverable === "budget"
      ? `\nTotal budget is ${money(input.budget, input.currency)}: lines + reserve must equal exactly ${input.budget}. Reserve should be about ${Math.round((input.budget * brief.reservePercent) / 100)}.`
      : "";
  return `${eventBlock(input, today)}

${briefBlock(brief)}

Work done so far:
${planBlock(plan)}

Your step (${step.id}): ${step.title}
Instructions from Chair: ${step.instructions}${exact}

Produce the ${step.deliverable.toUpperCase()}.`;
}

export function fixPrompt(deliverables: Deliverable[], issues: Issue[], input: EventInput, brief: Brief, plan: Plan, today: string): string {
  const names = deliverables.map((d) => d.toUpperCase()).join(", ");
  const list = issues.map((i) => `- [${i.severity}] (${i.deliverable}) ${i.message} → Fix: ${i.fix}`).join("\n");
  const minReserve = Math.ceil((input.budget * MIN_RESERVE_PCT) / 100);
  const exact = deliverables.includes("budget")
    ? `\nReminder: budget lines + reserve must equal exactly ${input.budget}. The reserve is ${plan.budget.reserve} now and must stay at ${minReserve} or more: never remove it to pay for a fix.`
    : "";
  return `${eventBlock(input, today)}

${briefBlock(brief)}

The full plan right now:
${planBlock(plan)}

Examiner sent back your ${names} with these issues:
${list}

Fix every issue above inside the hard limits: event hours ${brief.startTime}–${brief.endTime} (setup and cleanup included), total budget ${input.budget}, every due date on or before ${input.date}. These limits override any fix request: if an issue asks for more than the limits allow, do the best you can inside them. If a fix needs money, move it from another line or the reserve (keep the reserve at 5% or more) instead of going over.
Keep everything that was not flagged as it is.${exact}
Return the complete corrected ${names}.`;
}

/** Response schema for a fix pass: only the deliverables that were sent back. */
export function fixSchema(deliverables: Deliverable[]): Schema {
  const properties: Record<string, Schema> = {};
  for (const d of deliverables) properties[d] = d === "budget" ? budgetSchema : (WORKHORSE_SCHEMAS[d].properties!.items as Schema);
  return { type: "OBJECT", properties, required: deliverables };
}

const scheduleSchema: Schema = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          start: { type: "STRING" },
          end: { type: "STRING" },
          title: { type: "STRING" },
          owner: { type: "STRING" },
          notes: { type: "STRING" },
        },
        required: ["start", "end", "title", "owner", "notes"],
      },
    },
  },
  required: ["items"],
};

const budgetSchema: Schema = {
  type: "OBJECT",
  properties: {
    lines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          category: { type: "STRING" },
          amount: { type: "INTEGER" },
          notes: { type: "STRING" },
        },
        required: ["category", "amount", "notes"],
      },
    },
    reserve: { type: "INTEGER" },
  },
  required: ["lines", "reserve"],
};

const checklistSchema: Schema = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          task: { type: "STRING" },
          due: { type: "STRING" },
          category: { type: "STRING" },
          owner: { type: "STRING" },
        },
        required: ["task", "due", "category", "owner"],
      },
    },
  },
  required: ["items"],
};

export const WORKHORSE_SCHEMAS: Record<Deliverable, Schema> = {
  schedule: scheduleSchema,
  budget: budgetSchema,
  checklist: checklistSchema,
};
