// Form state, the example events and date helpers for the planner form.

import type { Currency } from "@/lib/types";

export interface FormState {
  eventType: string;
  date: string;
  budget: string;
  guests: string;
  currency: Currency;
  notes: string;
}

export const EMPTY: FormState = { eventType: "", date: "", budget: "", guests: "", currency: "INR", notes: "" };

export const EXAMPLES: { label: string; days: number; budget: number; guests: number; notes: string }[] = [
  { label: "College tech fest", days: 40, budget: 150000, guests: 400, notes: "Two seminar halls and an open-air stage. Mostly students, vegetarian food." },
  { label: "Birthday party", days: 12, budget: 25000, guests: 35, notes: "8-year-old's party on our home terrace, evening." },
  { label: "AI workshop", days: 20, budget: 40000, guests: 60, notes: "Hands-on session, everyone brings a laptop, needs charging points." },
  { label: "Wedding reception", days: 90, budget: 800000, guests: 250, notes: "" },
];

/** Today in the browser's time zone, as YYYY-MM-DD. */
export function localToday(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function plusDays(base: string, n: number): string {
  return new Date(Date.parse(`${base}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}
