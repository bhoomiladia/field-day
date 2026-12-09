// Validation of what the user submits. Runs in the browser before sending and again on the server.

import { daysBetween, isValidDate } from "./format";
import { toPlainText } from "./text";
import type { Currency, EventInput } from "./types";
import { CURRENCIES } from "./types";

/** Limits on what the user can submit. The form uses them too, so the browser and server agree. */
export const INPUT_LIMITS = {
  eventTypeMin: 2,
  eventTypeMax: 80,
  notesMax: 400,
  /** Two years. */
  maxDaysAhead: 730,
  budgetMax: 1_000_000_000,
  guestsMax: 100_000,
} as const;

export type InputField = keyof EventInput;
export type InputCheck = { ok: true; input: EventInput } | { ok: false; error: string; field?: InputField };

const L = INPUT_LIMITS;
const fail = (field: InputField, error: string): InputCheck => ({ ok: false, error, field });

/** A string, or the fallback when the value is missing. Anything else (objects, arrays, numbers) is null. */
function text(v: unknown, fallback?: string): string | null {
  if (typeof v === "string") return v;
  return v === undefined || v === null ? (fallback ?? null) : null;
}

/** A whole number, from a number or a numeric string as an HTML form would send it. Booleans, objects and "" are NaN. */
function whole(v: unknown): number {
  if (typeof v === "number") return Math.round(v);
  if (typeof v === "string" && v.trim() !== "") return Math.round(Number(v));
  return NaN;
}

/** True for a finite whole number in [1, max]. */
const inRange = (n: number, max: number) => Number.isFinite(n) && n >= 1 && n <= max;

const isCurrency = (v: string): v is Currency => CURRENCIES.some((c) => c === v);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The error for an event date, or null if it is a real date from today up to two years ahead. */
function dateError(date: string, today: string): string | null {
  if (!isValidDate(date)) return "Pick a valid event date.";
  const ahead = daysBetween(today, date);
  if (ahead < 0) return "The event date is in the past. Pick today or a later date.";
  if (ahead > L.maxDaysAhead) return "Pick a date within the next two years.";
  return null;
}

/** The event type and notes as plain text within their limits, or the first problem with them. */
function readText(r: Record<string, unknown>): { eventType: string; notes: string } | InputCheck {
  const rawType = text(r.eventType);
  if (rawType === null) return fail("eventType", "Event type should be text.");
  const rawNotes = text(r.notes, "");
  if (rawNotes === null) return fail("notes", "Notes should be text.");
  const eventType = toPlainText(rawType);
  const notes = toPlainText(rawNotes);
  if (eventType.length < L.eventTypeMin || eventType.length > L.eventTypeMax) {
    return fail("eventType", `Event type should be ${L.eventTypeMin}–${L.eventTypeMax} characters.`);
  }
  if (notes.length > L.notesMax) return fail("notes", `Keep notes under ${L.notesMax} characters.`);
  return { eventType, notes };
}

/**
 * Checks a submitted event and returns it cleaned up (plain text, whole numbers, a supported
 * currency), or the first problem found and which field it is about.
 */
export function validateInput(raw: unknown, today: string): InputCheck {
  if (!isObject(raw)) return { ok: false, error: "Send the event details as JSON." };
  const r = raw;
  const words = readText(r);
  if ("ok" in words) return words;
  const { eventType, notes } = words;
  const date = text(r.date)?.trim() ?? "";
  const budget = whole(r.budget);
  const guests = whole(r.guests);
  const currency = text(r.currency, "INR") ?? "";

  const badDate = dateError(date, today);
  if (badDate) return fail("date", badDate);
  if (!inRange(budget, L.budgetMax)) return fail("budget", "Budget should be a positive number.");
  if (!inRange(guests, L.guestsMax)) return fail("guests", `Guests should be between 1 and ${L.guestsMax.toLocaleString("en-US")}.`);
  if (!isCurrency(currency)) return fail("currency", "Unsupported currency.");

  return { ok: true, input: { eventType, date, budget, guests, currency, notes: notes || undefined } };
}
