// Small text helpers: prompt-safe plain text, and rough "same thing?" matching for the rule checks
// and the orchestrator.

/** Zero-width and bidirectional-override characters: invisible, and able to disguise text. */
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

/** True for C0/C1 control characters (whitespace is collapsed to spaces before this runs). */
function isControl(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code < 0x20 || (code >= 0x7f && code <= 0x9f);
}

/**
 * Text that is safe to place inside a prompt block such as <event>…</event>, on one line.
 * Angle brackets go, so "</event>" can't close the block early and smuggle in instructions;
 * line breaks collapse to spaces, so text can't forge extra "budget:" or "guests:" lines;
 * and control, zero-width and bidi characters are dropped.
 */
export function toPlainText(s: string): string {
  const flat = s.replace(/[<>]/g, "").replace(INVISIBLE, "").replace(/\s+/g, " ");
  return Array.from(flat)
    .filter((ch) => !isControl(ch))
    .join("")
    .trim();
}

/** Lower-cased alphanumeric words, in order. */
export function splitWords(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * Share of the smaller set that also appears in the other one (0–1).
 * 1 means one set is contained in the other; 0 means nothing shared, or a set is empty.
 */
export function overlapRatio(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / Math.min(a.size, b.size);
}

/** Words that say nothing about what a budget line is for. */
const STOP = new Set([
  "and",
  "the",
  "for",
  "of",
  "to",
  "a",
  "an",
  "&",
  "misc",
  "miscellaneous",
  "other",
  "costs",
  "cost",
  "expenses",
  "items",
  "general",
]);

/** Stemmed keywords of a budget category or task, minus filler words. */
export function keywords(s: string): string[] {
  return splitWords(s)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((w) => w.replace(/(ies)$/, "y").replace(/s$/, ""));
}

/** Budget categories that pay for food. One pattern, shared by the rule checks and the offline agents. */
export const FOOD_CATEGORY_RE = /food|cater|meal|refresh|lunch|dinner|snack|cake|tea|beverage/i;

/** A budget category as a lookup key: "  Venue " and "venue" are the same line. */
export function categoryKey(category: string): string {
  return category.trim().toLowerCase();
}
