// Form state, the example events and the request the planner form sends.

import { addDays } from "@/lib/format";
import type { Currency } from "@/lib/types";

/** The form's fields, as typed (numbers stay strings until submit). */
export interface FormState {
  eventType: string;
  date: string;
  budget: string;
  guests: string;
  currency: Currency;
  notes: string;
}

export const EMPTY_FORM: FormState = { eventType: "", date: "", budget: "", guests: "", currency: "INR", notes: "" };

/** A one-click example event: `days` from today, in INR. */
export interface ExampleEvent {
  label: string;
  days: number;
  budget: number;
  guests: number;
  notes: string;
}

export const EXAMPLES: readonly ExampleEvent[] = [
  {
    label: "College tech fest",
    days: 40,
    budget: 150000,
    guests: 400,
    notes: "Two seminar halls and an open-air stage. Mostly students, vegetarian food.",
  },
  { label: "Birthday party", days: 12, budget: 25000, guests: 35, notes: "8-year-old's party on our home terrace, evening." },
  {
    label: "AI workshop",
    days: 20,
    budget: 40000,
    guests: 60,
    notes: "Hands-on session, everyone brings a laptop, needs charging points.",
  },
  { label: "Wedding reception", days: 90, budget: 800000, guests: 250, notes: "" },
];

/** The form filled in with an example event, dated from `today`. */
export function exampleForm(ex: ExampleEvent, today: string): FormState {
  return {
    eventType: ex.label,
    date: addDays(today, ex.days),
    budget: String(ex.budget),
    guests: String(ex.guests),
    currency: "INR",
    notes: ex.notes,
  };
}

/** What POST /api/plan receives. */
export interface PlanRequest {
  eventType: string;
  date: string;
  budget: number;
  guests: number;
  currency: Currency;
  notes: string;
  /** The browser's local date, so "today" matches the user. */
  today: string;
}

/** The request body for the form as it stands. */
export function toRequest(form: FormState, today: string): PlanRequest {
  return {
    eventType: form.eventType.trim(),
    date: form.date,
    budget: Number(form.budget),
    guests: Number(form.guests),
    currency: form.currency,
    notes: form.notes.trim(),
    today,
  };
}

/** Today in the browser's time zone, as YYYY-MM-DD. */
export function localToday(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}
