// Small text helpers shared by the rule checks and the orchestrator, for rough "same thing?" matching.

/** Lower-cased alphanumeric words, in order. */
export function splitWords(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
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
const STOP = new Set(["and", "the", "for", "of", "to", "a", "an", "&", "misc", "miscellaneous", "other", "costs", "cost", "expenses", "items", "general"]);

/** Stemmed keywords of a budget category or task, minus filler words. */
export function keywords(s: string): string[] {
  return splitWords(s)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((w) => w.replace(/(ies)$/, "y").replace(/s$/, ""));
}
