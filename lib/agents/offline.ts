// Rule-based fallback agents. Used when no model key (Groq or Gemini) is configured or the
// model is unavailable, so the planner still works end to end. Labelled "offline mode" in the UI.

import type { Brief, Budget, ChecklistItem, Currency, Deliverable, EventInput, Issue, Plan, Risk, ScheduleItem } from "../types";
import { addDays, daysBetween, fromMinutes, money, toMinutes } from "../format";
import { repairPlan } from "../guards";
import { normalizeChecklist } from "../validators";
import type { Agents, ReviewOutput } from "./types";

type Kind = "fest" | "workshop" | "party" | "wedding" | "general";

export function kindOf(eventType: string): Kind {
  const t = eventType.toLowerCase();
  if (/fest|hackathon|conference|summit|expo|carnival|tournament|sports/.test(t)) return "fest";
  if (/workshop|seminar|bootcamp|training|meetup|talk|class|webinar/.test(t)) return "workshop";
  if (/wedding|reception|engagement|marriage/.test(t)) return "wedding";
  if (/birthday|party|anniversary|baby|shower|farewell|reunion|celebration/.test(t)) return "party";
  return "general";
}

const HOURS: Record<Kind, [string, string]> = {
  fest: ["09:00", "18:00"],
  workshop: ["09:30", "16:30"],
  party: ["17:00", "21:00"],
  wedding: ["17:00", "23:00"],
  general: ["10:00", "17:00"],
};

// [title, relative length, owner]
const SEGMENTS: Record<Kind, [string, number, string][]> = {
  fest: [
    ["Setup and registration desk", 60, "Volunteer lead"],
    ["Inauguration", 45, "Host"],
    ["Competitions block 1", 120, "Event coordinators"],
    ["Lunch break", 60, "Caterer"],
    ["Competitions block 2 and workshops", 120, "Event coordinators"],
    ["Cultural performances", 75, "Cultural lead"],
    ["Prize distribution and closing", 45, "Host"],
    ["Cleanup", 15, "Volunteer lead"],
  ],
  workshop: [
    ["Registration and seating", 30, "Volunteer lead"],
    ["Welcome and introductions", 20, "Host"],
    ["Session 1", 90, "Speaker"],
    ["Tea break", 15, "Caterer"],
    ["Session 2", 75, "Speaker"],
    ["Lunch", 45, "Caterer"],
    ["Hands-on lab", 90, "Speaker"],
    ["Q&A and feedback", 30, "Host"],
    ["Wrap-up and certificates", 25, "Host"],
  ],
  party: [
    ["Decor setup", 45, "Host"],
    ["Guests arrive, welcome drinks", 30, "Host"],
    ["Games and activities", 45, "Activity lead"],
    ["Cake cutting", 20, "Host"],
    ["Dinner", 60, "Caterer"],
    ["Music and dancing", 30, "Music lead"],
    ["Goodbyes and cleanup", 10, "Host"],
  ],
  wedding: [
    ["Venue setup and decor check", 60, "Decor vendor"],
    ["Guest arrival and welcome", 30, "Hospitality lead"],
    ["Ceremony", 60, "Officiant"],
    ["Family photos", 30, "Photographer"],
    ["Dinner", 75, "Caterer"],
    ["Speeches and toasts", 30, "Host"],
    ["Music and dance", 60, "DJ"],
    ["Send-off and wrap", 15, "Hospitality lead"],
  ],
  general: [
    ["Setup", 45, "Volunteer lead"],
    ["Guest arrival", 30, "Host"],
    ["Opening", 20, "Host"],
    ["Main session", 120, "Host"],
    ["Lunch", 60, "Caterer"],
    ["Activities", 105, "Activity lead"],
    ["Closing", 25, "Host"],
    ["Cleanup", 15, "Volunteer lead"],
  ],
};

// [category, share %, note, days-before-event to book]
const SHARES: Record<Kind, [string, number, string, number][]> = {
  fest: [
    ["Venue and stage", 20, "Stage, seating and permissions", 30],
    ["Sound and lighting", 15, "PA system, mics, lights", 21],
    ["Food and refreshments", 25, "Lunch and tea for guests", 14],
    ["Prizes and certificates", 12, "Trophies, prize money, certificates", 10],
    ["Marketing and printing", 8, "Posters, social media, banners", 21],
    ["Decoration", 8, "Stage and entrance decor", 10],
    ["Volunteers and logistics", 7, "T-shirts, transport, ID cards", 10],
    ["Safety and first aid", 5, "First-aid kit, security", 7],
  ],
  workshop: [
    ["Venue", 25, "Hall with projector and Wi-Fi", 28],
    ["Food and tea", 30, "Lunch and two tea breaks", 10],
    ["Kits and materials", 20, "Handouts, kits, stationery", 14],
    ["Speaker honorarium", 15, "Speaker fee and travel", 28],
    ["Printing and certificates", 10, "Banners, badges, certificates", 7],
  ],
  party: [
    ["Food and cake", 40, "Dinner, snacks and cake", 10],
    ["Decoration", 20, "Balloons, banners, lights", 7],
    ["Venue", 15, "Hall or terrace booking", 21],
    ["Return gifts", 10, "Small gifts for guests", 7],
    ["Music and games", 10, "Speaker, playlist, game props", 7],
    ["Invitations", 5, "Printed or digital invites", 14],
  ],
  wedding: [
    ["Venue", 30, "Venue hire with seating", 60],
    ["Catering", 35, "Dinner per head", 30],
    ["Decoration and flowers", 12, "Mandap/stage, flowers, lights", 21],
    ["Photography", 10, "Photographer for the evening", 30],
    ["Music and DJ", 6, "DJ and sound", 21],
    ["Attire and makeup", 5, "Outfits and makeup artist", 21],
    ["Invitations", 2, "Cards and digital invites", 30],
  ],
  general: [
    ["Venue", 25, "Venue hire", 21],
    ["Food", 30, "Meals and refreshments", 10],
    ["Equipment and AV", 15, "Projector, sound, chairs", 14],
    ["Decoration", 10, "Basic decor and signage", 7],
    ["Printing and marketing", 10, "Invites, posters, signage", 14],
    ["Logistics", 10, "Transport and supplies", 7],
  ],
};

const FOOD_FLOOR: Record<Currency, number> = { INR: 150, USD: 5, EUR: 5, GBP: 4 };
const FOOD_RE = /food|catering|cake|meal|refresh|lunch|dinner|tea/i;

function due(input: EventInput, today: string, daysBefore: number): string {
  const lead = Math.max(0, daysBetween(today, input.date));
  // Compress lead times proportionally when the event is close.
  const offset = lead < 30 ? Math.round((daysBefore * lead) / 30) : daysBefore;
  const d = addDays(input.date, -Math.min(offset, lead));
  return daysBetween(today, d) < 0 ? today : d;
}

function buildSchedule(kind: Kind, brief: Brief): ScheduleItem[] {
  const start = toMinutes(brief.startTime)!;
  const end = toMinutes(brief.endTime)!;
  const segs = SEGMENTS[kind];
  const weight = segs.reduce((s, x) => s + x[1], 0);
  let cursor = start;
  return segs.map(([title, w, owner], i) => {
    const len = i === segs.length - 1 ? end - cursor : Math.max(10, Math.round(((end - start) * w) / weight / 5) * 5);
    const item = { start: fromMinutes(cursor), end: fromMinutes(Math.min(end, cursor + len)), title, owner, notes: "" };
    cursor = Math.min(end, cursor + len);
    return item;
  });
}

function buildBudget(kind: Kind, input: EventInput, brief: Brief): Budget {
  const reserve = Math.round((input.budget * brief.reservePercent) / 100);
  const room = input.budget - reserve;
  const lines = SHARES[kind].map(([category, pct, note]) => ({
    category,
    amount: Math.floor((room * pct) / 100),
    notes: `${note} (${pct}% of spend)`,
  }));
  const used = lines.reduce((s, l) => s + l.amount, 0);
  return { lines, reserve: input.budget - used };
}

function bookingTask(category: string, kind: Kind, input: EventInput, today: string): ChecklistItem {
  const row = SHARES[kind].find((r) => r[0] === category);
  const verb = FOOD_RE.test(category) ? "Book and confirm headcount for" : /print|invit|market/i.test(category) ? "Design and send" : "Book / buy";
  return { task: `${verb} ${category.toLowerCase()}`, due: due(input, today, row?.[3] ?? 10), category, owner: FOOD_RE.test(category) ? "Caterer contact" : "Host" };
}

function buildChecklist(kind: Kind, plan: Plan, input: EventInput, today: string): ChecklistItem[] {
  const items: ChecklistItem[] = plan.budget.lines.map((l) => bookingTask(l.category, kind, input, today));
  items.push(
    { task: "Finalise guest list / registrations", due: due(input, today, 14), category: "Guests", owner: "Host" },
    { task: "Prepare run-of-show and assign roles", due: due(input, today, 3), category: "Logistics", owner: "Host" },
    { task: "Send reminders to guests", due: due(input, today, 2), category: "Guests", owner: "Host" },
    { task: "Reconfirm every vendor and arrival time", due: due(input, today, 1), category: "Logistics", owner: "Host" },
    { task: "Pack emergency kit (first aid, tape, chargers, cash)", due: due(input, today, 1), category: "Logistics", owner: "Volunteer lead" },
    { task: "Settle vendor payments and record final spend", due: input.date, category: "Budget", owner: "Treasurer" },
  );
  return normalizeChecklist(items);
}

function softReview(input: EventInput, plan: Plan, today: string): { issues: ReviewOutput["issues"]; risks: Risk[] } {
  const issues: ReviewOutput["issues"] = [];
  const food = plan.budget.lines.filter((l) => FOOD_RE.test(l.category)).reduce((s, l) => s + l.amount, 0);
  const perHead = food / input.guests;
  if (food > 0 && perHead < FOOD_FLOOR[input.currency])
    issues.push({
      deliverable: "budget",
      severity: "major",
      check: "food-per-guest",
      message: `Food works out to ${money(perHead, input.currency)} per guest, which is likely too low for ${input.guests} guests.`,
      fix: "Move money from lower-priority lines into food, or plan snacks instead of a full meal.",
    });
  const text = plan.checklist.map((t) => t.task.toLowerCase()).join(" | ");
  if (input.guests >= 100 && !/first aid|first-aid|safety|security/.test(text))
    issues.push({ deliverable: "checklist", severity: "major", check: "crowd-safety", message: `${input.guests} guests but no task covers first aid or crowd safety.`, fix: "Add a task to arrange first aid and a safety volunteer." });
  const outdoor = /outdoor|open[- ]air|lawn|garden|terrace|beach|rooftop/i.test(input.notes ?? "");
  if (outdoor && !/rain|tent|canopy|backup/.test(text))
    issues.push({ deliverable: "checklist", severity: "major", check: "weather-backup", message: "The event is outdoors but there is no rain or heat backup.", fix: "Add a task to book a tent/canopy or an indoor backup space." });

  const lead = daysBetween(today, input.date);
  const risks: Risk[] = [
    { risk: "A vendor cancels or arrives late", likelihood: "medium", mitigation: "Keep one backup contact per key vendor and confirm a day before." },
    { risk: "Turnout differs from the guest count", likelihood: "medium", mitigation: "Confirm RSVPs three days out and give the caterer a final number." },
  ];
  if (lead < 10) risks.unshift({ risk: `Only ${lead} day(s) to book vendors`, likelihood: "high", mitigation: "Book the venue and food first, today if possible." });
  if (outdoor) risks.push({ risk: "Bad weather on the day", likelihood: "medium", mitigation: "Hold a tent or indoor backup and check the forecast two days before." });
  return { issues, risks: risks.slice(0, 4) };
}

export const offlineAgents: Agents = {
  async mastermind(input, today) {
    const kind = kindOf(input.eventType);
    const [startTime, endTime] = HOURS[kind];
    const reservePercent = input.guests > 150 ? 12 : 10;
    return {
      title: `${input.eventType} plan`,
      understanding: `A ${input.eventType.toLowerCase()} for ${input.guests} guests on ${input.date} with ${money(input.budget, input.currency)} (${money(input.budget / input.guests, input.currency)} per guest). The plan keeps ${reservePercent}% in reserve and books the most time-sensitive items first.`,
      startTime,
      endTime,
      reservePercent,
      assumptions: [
        `Planned as a ${kind === "general" ? "general" : kind} event template`,
        "Prices are rough local estimates",
        `${daysBetween(today, input.date)} day(s) of lead time`,
      ],
      steps: [
        { id: "S1", deliverable: "schedule", title: "Draft the run of show", instructions: `Lay out the day from ${startTime} to ${endTime} with setup and cleanup.` },
        { id: "S2", deliverable: "budget", title: "Split the budget", instructions: `Split ${money(input.budget, input.currency)} across categories with a ${reservePercent}% reserve.` },
        { id: "S3", deliverable: "checklist", title: "Build the task checklist", instructions: "One dated booking task per budget line, plus reminders and day-of prep." },
      ],
    };
  },

  async work(step, input, brief, plan, today) {
    const kind = kindOf(input.eventType);
    if (step.deliverable === "schedule") return buildSchedule(kind, brief);
    if (step.deliverable === "budget") return buildBudget(kind, input, brief);
    return buildChecklist(kind, plan, input, today);
  },

  async fix(deliverables, issues, input, brief, plan, today) {
    const out: Partial<Plan> = {};
    for (const d of deliverables) Object.assign(out, { [d]: fixOne(d, issues.filter((i) => i.deliverable === d), input, brief, plan, today) });
    return out;
  },

  async review(_round, input, _brief, plan, _facts, _rules, previous: Issue[], today) {
    return reviewOffline(input, plan, previous, today);
  },
};

function fixOne(deliverable: Deliverable, issues: Issue[], input: EventInput, brief: Brief, plan: Plan, today: string): Plan[Deliverable] {
  const repaired = repairPlan(plan, input, brief, today);
  if (deliverable === "schedule") return repaired.schedule;

  if (deliverable === "budget") {
    const b = repaired.budget;
    const foodIdx = b.lines.findIndex((l) => FOOD_RE.test(l.category));
    if (!issues.some((i) => i.check === "food-per-guest") || foodIdx < 0) return b;
    // Move up to 30% from each non-food line (largest first) into food until the per-head floor is met.
    const lines = b.lines.map((l) => ({ ...l }));
    let need = Math.max(0, FOOD_FLOOR[input.currency] * input.guests - lines[foodIdx].amount);
    for (const l of [...lines].sort((a, x) => x.amount - a.amount)) {
      if (need <= 0 || FOOD_RE.test(l.category)) continue;
      const take = Math.min(need, Math.floor(l.amount * 0.3));
      l.amount -= take;
      lines[foodIdx].amount += take;
      need -= take;
    }
    return { lines, reserve: b.reserve };
  }

  const kind = kindOf(input.eventType);
  const items = [...repaired.checklist];
  const text = () => items.map((t) => `${t.task} ${t.category}`.toLowerCase()).join(" | ");
  for (const issue of issues) {
    if (issue.check === "checklist-coverage") {
      const m = /"([^"]+)"/.exec(issue.message);
      if (m && !text().includes(m[1].toLowerCase())) items.push(bookingTask(m[1], kind, input, today));
    }
    if (issue.check === "crowd-safety") items.push({ task: "Arrange first aid kit and a safety volunteer", due: due(input, today, 3), category: "Safety", owner: "Volunteer lead" });
    if (issue.check === "weather-backup") items.push({ task: "Book a tent/canopy or indoor rain backup", due: due(input, today, 7), category: "Logistics", owner: "Host" });
    if (issue.check === "checklist-size") items.push({ task: "Walk through the venue and test equipment", due: due(input, today, 1), category: "Logistics", owner: "Host" });
  }
  return normalizeChecklist(items);
}

const OFFLINE_CHECKS = new Set(["food-per-guest", "crowd-safety", "weather-backup"]);

function reviewOffline(input: EventInput, plan: Plan, previous: Issue[], today: string): ReviewOutput {
  const { issues, risks } = softReview(input, plan, today);
  const stillOpen = new Set(issues.map((i) => i.check));
  // Only judge issues these rules can actually detect; anything else stays open rather than being guessed as fixed.
  const mine = previous.filter((p) => OFFLINE_CHECKS.has(p.check));
  return {
    verdicts: mine.map((p) => ({ id: p.id, resolved: !stillOpen.has(p.check), note: stillOpen.has(p.check) ? "Still present." : "Resolved in this revision (rule check)." })),
    issues: issues.filter((i) => !previous.some((p) => p.check === i.check)),
    risks,
  };
}
