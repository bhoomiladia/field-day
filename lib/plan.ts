// Typed helpers for reading and replacing one deliverable of a plan. A switch on the deliverable
// narrows its data, so no casts are needed anywhere a plan is updated part by part.

import type { Deliverable, DeliverableChange, DeliverablePart, Plan } from "./types";

/** A plan with nothing in it yet. */
export const EMPTY_PLAN: Plan = { schedule: [], budget: { lines: [], reserve: 0 }, checklist: [] };

/** `plan` with one deliverable replaced. */
export function withPart<P extends Partial<Plan>>(plan: P, part: DeliverablePart): P {
  switch (part.deliverable) {
    case "schedule":
      return { ...plan, schedule: part.data };
    case "budget":
      return { ...plan, budget: part.data };
    case "checklist":
      return { ...plan, checklist: part.data };
  }
}

/** One deliverable of a plan, before and after a fix. */
export function changeOf(deliverable: Deliverable, before: Plan, after: Plan): DeliverableChange {
  switch (deliverable) {
    case "schedule":
      return { deliverable, before: before.schedule, after: after.schedule };
    case "budget":
      return { deliverable, before: before.budget, after: after.budget };
    case "checklist":
      return { deliverable, before: before.checklist, after: after.checklist };
  }
}
