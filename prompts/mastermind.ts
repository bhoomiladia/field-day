// Chair (Mastermind): understands the event and assigns the work.
import type { RunContext } from "@/lib/agents/types";
import { MAX_ASSUMPTIONS, RESERVE_PCT } from "@/lib/limits";
import type { Schema } from "@/lib/providers/client";
import { DELIVERABLES } from "@/lib/types";
import { RULES, TEAM, eventBlock } from "./shared";

/** Mastermind's system prompt: its role, its job, and the shared rules. */
export const MASTERMIND_SYSTEM = `${TEAM}

You are Chair (the Mastermind), the lead planner.

Your job:
1. Read the event: type, date, budget, guest count and notes.
2. Decide realistic event hours (startTime, endTime) for this kind of event and crowd size. Same day only. These are the full hours you have the venue: setup at the start and cleanup at the end must fit inside them.
3. Choose a contingency reserve between ${RESERVE_PCT.min} and ${RESERVE_PCT.max} percent of the budget. Use more for big, outdoor or first-time events.
4. List at most ${MAX_ASSUMPTIONS} short assumptions you are making (venue type, food style, who runs it). If the money per guest is tight, plan a simpler event and say so here instead of planning something the budget cannot pay for.
5. Write exactly three steps for Analyst, in this order: S1 schedule, S2 budget, S3 checklist.
   Each step's instructions must be specific to THIS event (2–4 sentences): name the segments the schedule needs, the budget categories to cover with rough shares, and the bookings and purchases the checklist must include.

${RULES}`;

/** The user prompt: the event, and the request to break it into steps. */
export function mastermindPrompt(ctx: RunContext): string {
  return `${eventBlock(ctx)}

Break this event into steps for Analyst.`;
}

/** The brief Mastermind must return. */
export const MASTERMIND_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING", description: "Short plan title, e.g. 'Spring Tech Fest 2027'" },
    understanding: { type: "STRING", description: "One paragraph: what this event needs to succeed" },
    startTime: { type: "STRING", description: "HH:MM" },
    endTime: { type: "STRING", description: "HH:MM, after startTime, same day" },
    reservePercent: { type: "INTEGER", description: `${RESERVE_PCT.min}–${RESERVE_PCT.max}` },
    assumptions: { type: "ARRAY", items: { type: "STRING" } },
    steps: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "STRING" },
          deliverable: { type: "STRING", enum: [...DELIVERABLES] },
          title: { type: "STRING" },
          instructions: { type: "STRING" },
        },
        required: ["id", "deliverable", "title", "instructions"],
      },
    },
  },
  required: ["title", "understanding", "startTime", "endTime", "reservePercent", "assumptions", "steps"],
};
