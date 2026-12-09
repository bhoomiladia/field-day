// Validation of what the user submits. Runs in the browser before sending and again on the server.

import { daysBetween, isValidDate } from "./format";
import type { Currency, EventInput } from "./types";

export const CURRENCIES: Currency[] = ["INR", "USD", "EUR", "GBP"];

/** Limits on what the user can submit. */
export const INPUT_LIMITS = {
  eventTypeMin: 2,
  eventTypeMax: 80,
  notesMax: 400,
  maxDaysAhead: 730, // two years
  budgetMax: 1_000_000_000,
  guestsMax: 100_000,
} as const;

/**
 * User text is placed inside an <event>…</event> block in every prompt. Removing angle brackets means
 * a user can't type "</event>" to close that block early and smuggle in instructions.
 */
export function toPlainText(s: string): string {
  return s.replace(/[<>]/g, "").trim();
}

export type InputField = keyof EventInput;
export type InputCheck = { ok: true; input: EventInput } | { ok: false; error: string; field?: InputField };

/** A string, or the fallback when the value is missing. Anything else (objects, arrays, numbers) is null. */
function text(v: unknown, fallback?: string): string | null {
  if (typeof v === "string") return v;
  return v === undefined || v === null ? (fallback ?? null) : null;
}

/** A number, or a numeric string as an HTML form would send it. Booleans, objects and "" are NaN. */
function numeric(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v);
  return NaN;
}

export function validateInput(raw: unknown, today: string): InputCheck {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Send the event details as JSON." };
  const r = raw as Record<string, unknown>;
  const L = INPUT_LIMITS;
  const fail = (field: InputField, error: string): InputCheck => ({ ok: false, error, field });

  const rawType = text(r.eventType);
  if (rawType === null) return fail("eventType", "Event type should be text.");
  const eventType = toPlainText(rawType);
  const date = text(r.date)?.trim() ?? "";
  const budget = Math.round(numeric(r.budget));
  const guests = Math.round(numeric(r.guests));
  const currency = text(r.currency, "INR");
  const rawNotes = text(r.notes, "");
  if (rawNotes === null) return fail("notes", "Notes should be text.");
  const notes = toPlainText(rawNotes);

  if (eventType.length < L.eventTypeMin || eventType.length > L.eventTypeMax) return fail("eventType", `Event type should be ${L.eventTypeMin}–${L.eventTypeMax} characters.`);
  if (!isValidDate(date)) return fail("date", "Pick a valid event date.");
  if (daysBetween(today, date) < 0) return fail("date", "The event date is in the past. Pick today or a later date.");
  if (daysBetween(today, date) > L.maxDaysAhead) return fail("date", "Pick a date within the next two years.");
  if (!Number.isFinite(budget) || budget < 1 || budget > L.budgetMax) return fail("budget", "Budget should be a positive number.");
  if (!Number.isFinite(guests) || guests < 1 || guests > L.guestsMax) return fail("guests", "Guests should be between 1 and 100,000.");
  if (currency === null || !CURRENCIES.includes(currency as Currency)) return fail("currency", "Unsupported currency.");
  if (notes.length > L.notesMax) return fail("notes", `Keep notes under ${L.notesMax} characters.`);

  return { ok: true, input: { eventType, date, budget, guests, currency: currency as Currency, notes: notes || undefined } };
}
