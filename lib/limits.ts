// Plan limits, declared once. The prompts quote these numbers to the models, and the rule checks,
// guards and orchestrator enforce the same numbers in code, so the two can't drift apart.

/** Contingency reserve, as a percent of the total budget: Mastermind picks a value in this range. */
export const RESERVE_PCT = { min: 5, max: 15 } as const;

/** The smallest reserve (whole currency units) a budget of `total` may hold. */
export function minReserve(total: number): number {
  return Math.ceil((total * RESERVE_PCT.min) / 100);
}

/** Upper bounds on model output, so a runaway reply can't bloat the plan or the UI. */
export const MAX_SCHEDULE_SLOTS = 30;
export const MAX_BUDGET_LINES = 25;
export const MAX_CHECKLIST_TASKS = 40;
export const MAX_ASSUMPTIONS = 5;
export const MAX_RISKS = 4;

/** Lower bounds the rule checks hold the deliverables to. */
export const MIN_SCHEDULE_SLOTS = 3;
export const MIN_CHECKLIST_TASKS = 5;

/** A gap between schedule slots longer than this (minutes) leaves guests waiting. */
export const MAX_SLOT_GAP_MIN = 90;
/** Lines + reserve below this share of the budget means money was left unallocated. */
export const MIN_ALLOCATED_SHARE = 0.97;
/** Mastermind's event hours must span at least this long (minutes). */
export const MIN_EVENT_MINUTES = 60;

/** Review rounds: the first review plus up to two fix-and-recheck rounds. */
export const MAX_REVIEWS = 3;
/** New AI issues accepted per review: the first review may raise more; later ones mainly verify fixes. */
export const MAX_NEW_AI_ISSUES = { first: 5, later: 2 } as const;
