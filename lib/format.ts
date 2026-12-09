// Time, date and money helpers shared by the server and the browser.

import type { Budget, Currency } from "./types";

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LAST_MINUTE_OF_DAY = 23 * 60 + 59;

/** Milliseconds in a day. */
const DAY_MS = 86_400_000;

/** Midnight UTC on a YYYY-MM-DD date, so date maths never shifts with the local time zone. */
function utcDate(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

/** Minutes since midnight for a 24-hour "HH:MM" time, or null if it isn't one. */
export function toMinutes(t: string): number | null {
  const m = TIME_RE.exec(t.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/** "HH:MM" for minutes since midnight, clamped to the same day. */
export function fromMinutes(min: number): string {
  const clamped = Math.max(0, Math.min(LAST_MINUTE_OF_DAY, Math.round(min)));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

/** True for a real calendar date written as YYYY-MM-DD (rejects 2027-02-30). */
export function isValidDate(d: string): boolean {
  if (!DATE_RE.test(d)) return false;
  const dt = utcDate(d);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === d;
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcDate(to).getTime() - utcDate(from).getTime()) / DAY_MS);
}

/** The date `n` days after `d` (before, for negative `n`). */
export function addDays(d: string, n: number): string {
  return new Date(utcDate(d).getTime() + n * DAY_MS).toISOString().slice(0, 10);
}

/** A date for display, e.g. "Friday" or "Fri, 12 Mar", read in UTC so it matches the stored date. */
export function formatDay(date: string, options: Intl.DateTimeFormatOptions, locale = "en-GB"): string {
  return utcDate(date).toLocaleDateString(locale, { ...options, timeZone: "UTC" });
}

/** Whole-unit currency, e.g. "₹1,50,000" or "$2,500". */
export function money(n: number, c: Currency): string {
  return new Intl.NumberFormat(c === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency: c,
    maximumFractionDigits: 0,
  }).format(n);
}

/** Budget lines plus reserve. */
export function budgetTotal(b: Budget): number {
  return b.lines.reduce((s, l) => s + l.amount, 0) + b.reserve;
}
