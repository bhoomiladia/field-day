// Analyst (Workhorse): completes each step, and fixes work Examiner (Devil's Advocate) sends back.
import type { FixRequest, PlanContext } from "@/lib/agents/types";
import { money } from "@/lib/format";
import { RESERVE_PCT, minReserve } from "@/lib/limits";
import type { Schema } from "@/lib/providers/client";
import type { Deliverable, Step } from "@/lib/types";
import { RULES, TEAM, briefBlock, eventBlock, planBlock } from "./shared";

/** Workhorse's system prompt: its role and what good output looks like for each deliverable. */
export const WORKHORSE_SYSTEM = `${TEAM}

You are Analyst (the Workhorse), the one who does the work. Chair gives you one step at a time. Examiner checks your output afterwards with strict code checks, so be precise.

What good output looks like:
SCHEDULE: 5–12 slots in time order, all inside the event hours. No overlaps: a slot may start exactly when the previous one ends, never earlier. Include setup/arrival at the start, wrap-up/cleanup at the end, and meal or rest breaks where the event length needs them.
BUDGET: 4–10 categories. The lines plus the reserve must add up to EXACTLY the total budget. The reserve equals Chair's reserve percent of the total. Each line's note says what it buys and how the amount was estimated (for example "₹250 per head × 120 guests").
CHECKLIST: 8–20 concrete tasks, earliest first. Every due date is between today and the event date, with realistic lead times (venue and vendors early, reminders and final confirmations late). Every budget category has at least one task that books, buys or confirms it, and that task uses the budget category name as its category.

${RULES}`;

/** The user prompt for one step: the event, the brief, the work so far, and Chair's instructions. */
export function workPrompt(step: Step, ctx: PlanContext): string {
  const { input, brief } = ctx;
  const target = Math.round((input.budget * brief.reservePercent) / 100);
  const exact =
    step.deliverable === "budget"
      ? `\nTotal budget is ${money(input.budget, input.currency)}: lines + reserve must equal exactly ${input.budget}. Reserve should be about ${target}.`
      : "";
  return `${eventBlock(ctx)}

${briefBlock(brief)}

Work done so far:
${planBlock(ctx.plan)}

Your step (${step.id}): ${step.title}
Instructions from Chair: ${step.instructions}${exact}

Produce the ${step.deliverable.toUpperCase()}.`;
}

/** The user prompt for a fix pass: the full plan, the issues sent back, and the hard limits. */
export function fixPrompt({ deliverables, issues }: FixRequest, ctx: PlanContext): string {
  const { input, brief, plan } = ctx;
  const names = deliverables.map((d) => d.toUpperCase()).join(", ");
  const list = issues.map((i) => `- [${i.severity}] (${i.deliverable}) ${i.message} → Fix: ${i.fix}`).join("\n");
  const exact = deliverables.includes("budget")
    ? `\nReminder: budget lines + reserve must equal exactly ${input.budget}. The reserve is ${plan.budget.reserve} now and must stay at ${minReserve(input.budget)} or more: never remove it to pay for a fix.`
    : "";
  return `${eventBlock(ctx)}

${briefBlock(brief)}

The full plan right now:
${planBlock(plan)}

Examiner sent back your ${names} with these issues:
${list}

Fix every issue above inside the hard limits: event hours ${brief.startTime}–${brief.endTime} (setup and cleanup included), total budget ${input.budget}, every due date on or before ${input.date}. These limits override any fix request: if an issue asks for more than the limits allow, do the best you can inside them. If a fix needs money, move it from another line or the reserve (keep the reserve at ${RESERVE_PCT.min}% or more) instead of going over.
Keep everything that was not flagged as it is.${exact}
Return the complete corrected ${names}.`;
}

/** A required-fields object schema with string properties. */
function stringObject(fields: string[]): Schema {
  return { type: "OBJECT", properties: Object.fromEntries(fields.map((f) => [f, { type: "STRING" }])), required: fields };
}

const scheduleItemSchema = stringObject(["start", "end", "title", "owner", "notes"]);
const checklistItemSchema = stringObject(["task", "due", "category", "owner"]);

const budgetSchema: Schema = {
  type: "OBJECT",
  properties: {
    lines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { category: { type: "STRING" }, amount: { type: "INTEGER" }, notes: { type: "STRING" } },
        required: ["category", "amount", "notes"],
      },
    },
    reserve: { type: "INTEGER" },
  },
  required: ["lines", "reserve"],
};

/** The list schema for schedule and checklist items, or the budget schema. */
const PART_SCHEMAS: Record<Deliverable, Schema> = {
  schedule: { type: "ARRAY", items: scheduleItemSchema },
  budget: budgetSchema,
  checklist: { type: "ARRAY", items: checklistItemSchema },
};

/** Response schemas for one step. Lists are wrapped as { items: [...] } because the APIs want an object at the top. */
export const WORKHORSE_SCHEMAS: Record<Deliverable, Schema> = {
  schedule: { type: "OBJECT", properties: { items: PART_SCHEMAS.schedule }, required: ["items"] },
  budget: budgetSchema,
  checklist: { type: "OBJECT", properties: { items: PART_SCHEMAS.checklist }, required: ["items"] },
};

/** Response schema for a fix pass: only the deliverables that were sent back, keyed by name. */
export function fixSchema(deliverables: Deliverable[]): Schema {
  return {
    type: "OBJECT",
    properties: Object.fromEntries(deliverables.map((d) => [d, PART_SCHEMAS[d]])),
    required: deliverables,
  };
}
