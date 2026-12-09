// Rule-based fallback agents. Used when no model key (Groq or Gemini) is configured or the
// model is unavailable, so the planner still works end to end. Labelled "offline mode" in the UI.

import { addDays, daysBetween, fromMinutes, money, toMinutes } from "../format";
import { repairPlan } from "../guards";
import { MAX_RISKS } from "../limits";
import { normalizeChecklist } from "../normalize";
import { withPart } from "../plan";
import { FOOD_CATEGORY_RE } from "../text";
import type { Brief, Budget, ChecklistItem, DeliverablePart, EventInput, Issue, Plan, Risk, ScheduleItem } from "../types";
import { FOOD_FLOOR, HOURS, type Kind, SEGMENTS, SHARES, kindOf } from "./templates";
import type { Agents, PlanContext, ReviewOutput, RunContext } from "./types";

/** The shortest slot the template schedule makes (minutes), and the step slot lengths round to. */
const MIN_TEMPLATE_SLOT = 10;
const SLOT_STEP = 5;
/** Lead times are compressed proportionally when the event is closer than this many days. */
const FULL_LEAD_DAYS = 30;
const DEFAULT_LEAD_DAYS = 10;
/** Reserve percent the offline Mastermind picks: more for big crowds. */
const RESERVE_FOR = { small: 10, large: 12, largeFrom: 150 } as const;
/** Each non-food line gives up at most this share when food is short. */
const MAX_SHARE_TAKEN = 0.3;
/** Crowd size at which first aid becomes a must-have. */
const CROWD_SAFETY_FROM = 100;
/** Lead time (days) under which booking is a high risk. */
const SHORT_LEAD_DAYS = 10;

const isFood = (category: string) => FOOD_CATEGORY_RE.test(category);

/** A due date `daysBefore` the event, compressed when the event is close, never in the past. */
function due({ input, today }: RunContext, daysBefore: number): string {
  const lead = Math.max(0, daysBetween(today, input.date));
  const offset = lead < FULL_LEAD_DAYS ? Math.round((daysBefore * lead) / FULL_LEAD_DAYS) : daysBefore;
  const d = addDays(input.date, -Math.min(offset, lead));
  return daysBetween(today, d) < 0 ? today : d;
}

/** The template run of show, stretched to the brief's event hours. */
function buildSchedule(kind: Kind, brief: Brief): ScheduleItem[] {
  const start = toMinutes(brief.startTime) ?? 0;
  const end = toMinutes(brief.endTime) ?? start;
  const segs = SEGMENTS[kind];
  const weight = segs.reduce((s, x) => s + x.weight, 0);
  let cursor = start;
  return segs.map(({ title, weight: w, owner }, i) => {
    const share = Math.round(((end - start) * w) / weight / SLOT_STEP) * SLOT_STEP;
    const len = i === segs.length - 1 ? end - cursor : Math.max(MIN_TEMPLATE_SLOT, share);
    const item = { start: fromMinutes(cursor), end: fromMinutes(Math.min(end, cursor + len)), title, owner, notes: "" };
    cursor = Math.min(end, cursor + len);
    return item;
  });
}

/** The template budget split, with the brief's reserve; lines + reserve equal the budget exactly. */
function buildBudget(kind: Kind, input: EventInput, brief: Brief): Budget {
  const reserve = Math.round((input.budget * brief.reservePercent) / 100);
  const room = input.budget - reserve;
  const lines = SHARES[kind].map(({ category, pct, note }) => ({
    category,
    amount: Math.floor((room * pct) / 100),
    notes: `${note} (${pct}% of spend)`,
  }));
  const used = lines.reduce((s, l) => s + l.amount, 0);
  return { lines, reserve: input.budget - used };
}

/** The verb a booking task starts with for a budget category. */
function bookingVerb(category: string): string {
  if (isFood(category)) return "Book and confirm headcount for";
  return /print|invit|market/i.test(category) ? "Design and send" : "Book / buy";
}

/** The task that books or buys one budget line. */
function bookingTask(category: string, kind: Kind, ctx: RunContext): ChecklistItem {
  const row = SHARES[kind].find((r) => r.category === category);
  return {
    task: `${bookingVerb(category)} ${category.toLowerCase()}`,
    due: due(ctx, row?.leadDays ?? DEFAULT_LEAD_DAYS),
    category,
    owner: isFood(category) ? "Caterer contact" : "Host",
  };
}

/** One booking task per budget line, plus guest, logistics and day-of tasks. */
function buildChecklist(kind: Kind, ctx: PlanContext): ChecklistItem[] {
  const task = (text: string, daysBefore: number, category: string, owner = "Host"): ChecklistItem => ({
    task: text,
    due: due(ctx, daysBefore),
    category,
    owner,
  });
  return normalizeChecklist([
    ...ctx.plan.budget.lines.map((l) => bookingTask(l.category, kind, ctx)),
    task("Finalise guest list / registrations", 14, "Guests"),
    task("Prepare run-of-show and assign roles", 3, "Logistics"),
    task("Send reminders to guests", 2, "Guests"),
    task("Reconfirm every vendor and arrival time", 1, "Logistics"),
    task("Pack emergency kit (first aid, tape, chargers, cash)", 1, "Logistics", "Volunteer lead"),
    task("Settle vendor payments and record final spend", 0, "Budget", "Treasurer"),
  ]);
}

/** Total spend on food lines. */
const foodSpend = (budget: Budget) => budget.lines.filter((l) => isFood(l.category)).reduce((s, l) => s + l.amount, 0);

/** Notes mention an outdoor venue. */
const isOutdoor = (input: EventInput) => /outdoor|open[- ]air|lawn|garden|terrace|beach|rooftop/i.test(input.notes ?? "");

/** Real-world risks that stay even with a good plan. */
function risksFor(input: EventInput, today: string): Risk[] {
  const lead = daysBetween(today, input.date);
  const risks: Risk[] = [
    {
      risk: "A vendor cancels or arrives late",
      likelihood: "medium",
      mitigation: "Keep one backup contact per key vendor and confirm a day before.",
    },
    {
      risk: "Turnout differs from the guest count",
      likelihood: "medium",
      mitigation: "Confirm RSVPs three days out and give the caterer a final number.",
    },
  ];
  if (lead < SHORT_LEAD_DAYS)
    risks.unshift({
      risk: `Only ${lead} day(s) to book vendors`,
      likelihood: "high",
      mitigation: "Book the venue and food first, today if possible.",
    });
  if (isOutdoor(input))
    risks.push({
      risk: "Bad weather on the day",
      likelihood: "medium",
      mitigation: "Hold a tent or indoor backup and check the forecast two days before.",
    });
  return risks.slice(0, MAX_RISKS);
}

/** Soft checks a rule can still make: food per guest, crowd safety, weather backup. */
function softReview(input: EventInput, plan: Plan): ReviewOutput["issues"] {
  const issues: ReviewOutput["issues"] = [];
  const food = foodSpend(plan.budget);
  const perHead = food / input.guests;
  if (food > 0 && perHead < FOOD_FLOOR[input.currency]) {
    issues.push({
      deliverable: "budget",
      severity: "major",
      check: "food-per-guest",
      message: `Food works out to ${money(perHead, input.currency)} per guest, which is likely too low for ${input.guests} guests.`,
      fix: "Move money from lower-priority lines into food, or plan snacks instead of a full meal.",
    });
  }
  const text = plan.checklist.map((t) => t.task.toLowerCase()).join(" | ");
  if (input.guests >= CROWD_SAFETY_FROM && !/first aid|first-aid|safety|security/.test(text)) {
    issues.push({
      deliverable: "checklist",
      severity: "major",
      check: "crowd-safety",
      message: `${input.guests} guests but no task covers first aid or crowd safety.`,
      fix: "Add a task to arrange first aid and a safety volunteer.",
    });
  }
  if (isOutdoor(input) && !/rain|tent|canopy|backup/.test(text)) {
    issues.push({
      deliverable: "checklist",
      severity: "major",
      check: "weather-backup",
      message: "The event is outdoors but there is no rain or heat backup.",
      fix: "Add a task to book a tent/canopy or an indoor backup space.",
    });
  }
  return issues;
}

/** Moves up to MAX_SHARE_TAKEN of each non-food line (largest first) into food until the per-guest floor is met. */
function fixBudget(budget: Budget, issues: Issue[], input: EventInput): Budget {
  const foodIdx = budget.lines.findIndex((l) => isFood(l.category));
  const foodLine = budget.lines[foodIdx];
  if (!foodLine || !issues.some((i) => i.check === "food-per-guest")) return budget;
  const lines = budget.lines.map((l) => ({ ...l }));
  const food = { ...foodLine };
  lines[foodIdx] = food;
  let need = Math.max(0, FOOD_FLOOR[input.currency] * input.guests - food.amount);
  for (const l of [...lines].sort((a, b) => b.amount - a.amount)) {
    if (need <= 0) break;
    if (isFood(l.category)) continue;
    const take = Math.min(need, Math.floor(l.amount * MAX_SHARE_TAKEN));
    l.amount -= take;
    food.amount += take;
    need -= take;
  }
  return { lines, reserve: budget.reserve };
}

/** Tasks that answer one flagged checklist issue (none if the rules can't fix it). */
function tasksFor(issue: Issue, kind: Kind, ctx: PlanContext, existing: string): ChecklistItem[] {
  switch (issue.check) {
    case "checklist-coverage": {
      const category = /"([^"]+)"/.exec(issue.message)?.[1];
      return category && !existing.includes(category.toLowerCase()) ? [bookingTask(category, kind, ctx)] : [];
    }
    case "crowd-safety":
      return [{ task: "Arrange first aid kit and a safety volunteer", due: due(ctx, 3), category: "Safety", owner: "Volunteer lead" }];
    case "weather-backup":
      return [{ task: "Book a tent/canopy or indoor rain backup", due: due(ctx, 7), category: "Logistics", owner: "Host" }];
    case "checklist-size":
      return [{ task: "Walk through the venue and test equipment", due: due(ctx, 1), category: "Logistics", owner: "Host" }];
    default:
      return [];
  }
}

/** The repaired checklist plus a task for each flagged issue the rules know how to answer. */
function fixChecklist(checklist: ChecklistItem[], issues: Issue[], ctx: PlanContext): ChecklistItem[] {
  const kind = kindOf(ctx.input.eventType);
  const items = [...checklist];
  for (const issue of issues) {
    const existing = items.map((t) => `${t.task} ${t.category}`.toLowerCase()).join(" | ");
    items.push(...tasksFor(issue, kind, ctx, existing));
  }
  return normalizeChecklist(items);
}

/** The offline Mastermind's brief: template hours and a reserve sized to the crowd. */
function offlineBrief({ input, today }: RunContext): Brief {
  const kind = kindOf(input.eventType);
  const [startTime, endTime] = HOURS[kind];
  const reservePercent = input.guests > RESERVE_FOR.largeFrom ? RESERVE_FOR.large : RESERVE_FOR.small;
  const perGuest = money(input.budget / input.guests, input.currency);
  const step = (n: number, deliverable: Brief["steps"][number]["deliverable"], title: string, instructions: string) => ({
    id: `S${n}`,
    assignee: "workhorse" as const,
    deliverable,
    title,
    instructions,
  });
  return {
    title: `${input.eventType} plan`,
    understanding: `A ${input.eventType.toLowerCase()} for ${input.guests} guests on ${input.date} with ${money(input.budget, input.currency)} (${perGuest} per guest). The plan keeps ${reservePercent}% in reserve and books the most time-sensitive items first.`,
    startTime,
    endTime,
    reservePercent,
    assumptions: [
      `Planned as a ${kind} event template`,
      "Prices are rough local estimates",
      `${daysBetween(today, input.date)} day(s) of lead time`,
    ],
    steps: [
      step(1, "schedule", "Draft the run of show", `Lay out the day from ${startTime} to ${endTime} with setup and cleanup.`),
      step(
        2,
        "budget",
        "Split the budget",
        `Split ${money(input.budget, input.currency)} across categories with a ${reservePercent}% reserve.`,
      ),
      step(3, "checklist", "Build the task checklist", "One dated booking task per budget line, plus reminders and day-of prep."),
    ],
  };
}

/** Checks these rules can detect; earlier issues of any other kind stay open rather than being guessed as fixed. */
const OFFLINE_CHECKS = new Set(["food-per-guest", "crowd-safety", "weather-backup"]);

/** The offline review: soft checks, verdicts on earlier soft issues, and standing risks. */
function reviewOffline(previous: Issue[], { input, plan, today }: PlanContext): ReviewOutput {
  const issues = softReview(input, plan);
  const stillOpen = new Set(issues.map((i) => i.check));
  const mine = previous.filter((p) => OFFLINE_CHECKS.has(p.check));
  return {
    verdicts: mine.map((p) => {
      const open = stillOpen.has(p.check);
      return { id: p.id, resolved: !open, note: open ? "Still present." : "Resolved in this revision (rule check)." };
    }),
    issues: issues.filter((i) => !previous.some((p) => p.check === i.check)),
    risks: risksFor(input, today),
  };
}

/**
 * Rule-based stand-ins for the three agents: template plans by event kind, repairs by rule, and a
 * review of what rules can judge. Used offline, and for any step where the model fails.
 */
export const offlineAgents: Agents = {
  mastermind(ctx) {
    return Promise.resolve(offlineBrief(ctx));
  },

  work(step, ctx) {
    const kind = kindOf(ctx.input.eventType);
    const part = ((): DeliverablePart => {
      switch (step.deliverable) {
        case "schedule":
          return { deliverable: "schedule", data: buildSchedule(kind, ctx.brief) };
        case "budget":
          return { deliverable: "budget", data: buildBudget(kind, ctx.input, ctx.brief) };
        case "checklist":
          return { deliverable: "checklist", data: buildChecklist(kind, ctx) };
      }
    })();
    return Promise.resolve(part);
  },

  fix({ deliverables, issues }, ctx) {
    const repaired = repairPlan(ctx.plan, ctx.input, ctx.brief, ctx.today);
    const flagged = (d: string) => issues.filter((i) => i.deliverable === d);
    let revised: Partial<Plan> = {};
    for (const d of deliverables) {
      if (d === "schedule") revised = withPart(revised, { deliverable: d, data: repaired.schedule });
      if (d === "budget") revised = withPart(revised, { deliverable: d, data: fixBudget(repaired.budget, flagged(d), ctx.input) });
      if (d === "checklist") revised = withPart(revised, { deliverable: d, data: fixChecklist(repaired.checklist, flagged(d), ctx) });
    }
    return Promise.resolve(revised);
  },

  review({ previous }, ctx) {
    return Promise.resolve(reviewOffline(previous, ctx));
  },
};
