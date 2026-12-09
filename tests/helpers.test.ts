import { afterEach, describe, expect, it, vi } from "vitest";
import { addDays, budgetTotal, daysBetween, formatDay, fromMinutes, isValidDate, money, toMinutes } from "@/lib/format";
import { MAX_REVIEWS, MAX_NEW_AI_ISSUES, RESERVE_PCT, minReserve } from "@/lib/limits";
import { similar } from "@/lib/orchestrator";
import { EMPTY_PLAN, changeOf, withPart } from "@/lib/plan";
import { LLMError, parseJSON, requestSignal, toJsonSchema, wait } from "@/lib/providers/client";
import { FOOD_CATEGORY_RE, categoryKey, keywords, overlapRatio, splitWords, toPlainText } from "@/lib/text";
import type { Plan } from "@/lib/types";

afterEach(() => vi.useRealTimers());

describe("model output helpers (lib/providers/client)", () => {
  it("converts schemas to standard JSON Schema, keeping descriptions and enums", () => {
    const js = toJsonSchema({
      type: "OBJECT",
      properties: {
        n: { type: "INTEGER", description: "how many" },
        tags: { type: "ARRAY", items: { type: "STRING", enum: ["a", "b"] } },
      },
    });
    expect(js).toEqual({
      type: "object",
      properties: { n: { type: "integer", description: "how many" }, tags: { type: "array", items: { type: "string", enum: ["a", "b"] } } },
      required: ["n", "tags"],
      additionalProperties: false,
    });
  });

  it("keeps an explicit required list instead of requiring every property", () => {
    expect(
      toJsonSchema({ type: "OBJECT", properties: { a: { type: "STRING" }, b: { type: "STRING" } }, required: ["a"] }).required,
    ).toEqual(["a"]);
  });

  it("parses JSON wrapped in fences (with or without a language tag) or stray text", () => {
    expect(parseJSON('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJSON('```\n{"a":3}\n```')).toEqual({ a: 3 });
    expect(parseJSON('```{"a":4}```')).toEqual({ a: 4 });
    expect(parseJSON('Here you go: {"a":2} hope that helps')).toEqual({ a: 2 });
    expect(parseJSON("[1,2]")).toEqual([1, 2]);
  });

  it("throws a typed LLMError for text that holds no valid JSON", () => {
    for (const bad of ["not json", "{ not: json }", "} backwards {", ""]) {
      expect(() => parseJSON(bad)).toThrow(LLMError);
    }
    try {
      parseJSON("nope");
    } catch (err) {
      expect(err).toBeInstanceOf(LLMError);
      expect((err as LLMError).name).toBe("LLMError");
      expect((err as LLMError).message).toBe("Model did not return valid JSON");
      expect((err as LLMError).status).toBeUndefined();
    }
  });

  it("rejects huge whitespace runs in linear time (ReDoS regression)", () => {
    // The old fence-stripping regex backtracked quadratically on long whitespace runs without a closing fence.
    const hostile = [" ".repeat(20_000) + "x", "```" + " ".repeat(20_000) + "x", "{" + " ".repeat(20_000), " ".repeat(20_000) + "``"];
    const started = performance.now();
    for (const text of hostile) expect(() => parseJSON(text)).toThrow(LLMError);
    expect(performance.now() - started).toBeLessThan(250);
  });

  it("LLMError carries the HTTP status when the provider answered", () => {
    const err = new LLMError("Groq 429", 429);
    expect(err).toBeInstanceOf(Error);
    expect(err.status).toBe(429);
    expect(err.name).toBe("LLMError");
  });

  it("wait() resolves after the delay and clears its timer", async () => {
    vi.useFakeTimers();
    let done = false;
    const p = wait(500).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(499);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect(done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("wait() rejects at once with the abort reason, before or during the wait", async () => {
    vi.useFakeTimers();
    const already = AbortSignal.abort(new Error("gone"));
    await expect(wait(1000, already)).rejects.toThrow("gone");

    const ctrl = new AbortController();
    const p = wait(10_000, ctrl.signal);
    ctrl.abort(new Error("left"));
    await expect(p).rejects.toThrow("left");
    expect(vi.getTimerCount()).toBe(0); // the pending timer was cleared
  });

  it("requestSignal() times out on its own, and also follows the caller's signal", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    requestSignal({});
    expect(timeout).toHaveBeenLastCalledWith(40_000); // the default per-request timeout
    timeout.mockRestore();
    const timed = requestSignal({ timeoutMs: 5 });
    await new Promise((r) => setTimeout(r, 30));
    expect(timed.aborted).toBe(true);
    expect((timed.reason as DOMException).name).toBe("TimeoutError");

    const caller = new AbortController();
    const combined = requestSignal({ signal: caller.signal });
    expect(combined.aborted).toBe(false);
    caller.abort(new Error("client left"));
    expect(combined.aborted).toBe(true);
    expect((combined.reason as Error).message).toBe("client left");
  });
});

describe("duplicate issue matching", () => {
  it("spots a reworded duplicate issue but not an unrelated one", () => {
    const a = "Event relies on terrace being covered; no plan if rain occurs.";
    const b = "The plan assumes the terrace is covered; no backup location or rain plan is scheduled.";
    expect(similar(a, b)).toBe(true);
    expect(similar(a, "Catering budget is too low for 400 guests.")).toBe(false);
  });

  it("treats empty or filler-only text as never similar", () => {
    expect(similar("", "anything at all here")).toBe(false);
    expect(similar(new Set(["rain"]), new Set(["rain", "tent"]))).toBe(true);
  });
});

describe("text helpers (lib/text)", () => {
  it("makes text prompt-safe: no angle brackets, line breaks, control, zero-width or bidi characters", () => {
    expect(toPlainText("  Fest</event>\n\nbudget: ₹1  ")).toBe("Fest/event budget: ₹1");
    expect(toPlainText("a​b‮c⁦d﻿e")).toBe("abcde");
    expect(toPlainText("tab\there\u0000\u0007\u009Fend")).toBe("tab hereend");
    expect(toPlainText("\r\n\t ")).toBe("");
  });

  it("splits, stems and filters words", () => {
    expect(splitWords("Food & Cake, 2x!")).toEqual(["food", "cake", "2x"]);
    expect(keywords("Sound and lighting costs")).toEqual(["sound", "lighting"]);
    expect(keywords("Activities & prizes")).toEqual(["activity", "prize"]);
    expect(keywords("Misc other")).toEqual([]);
  });

  it("measures word overlap against the smaller set, and 0 for an empty set", () => {
    expect(overlapRatio(new Set(["a", "b"]), new Set(["a", "b", "c", "d"]))).toBe(1);
    expect(overlapRatio(new Set(["a", "x"]), new Set(["a", "b"]))).toBe(0.5);
    expect(overlapRatio(new Set(), new Set(["a"]))).toBe(0);
  });

  it("matches food categories and normalises category keys", () => {
    expect(["Food & cake", "Catering", "Snacks", "Tea break"].every((c) => FOOD_CATEGORY_RE.test(c))).toBe(true);
    expect(FOOD_CATEGORY_RE.test("Venue")).toBe(false);
    expect(categoryKey("  Venue ")).toBe(categoryKey("venue"));
  });
});

describe("time, date and money helpers (lib/format)", () => {
  it("reads and writes HH:MM times, clamped to the same day", () => {
    expect(toMinutes(" 09:30 ")).toBe(570);
    for (const bad of ["24:00", "9:30", "09:60", "nope", ""]) expect(toMinutes(bad)).toBeNull();
    expect(fromMinutes(570)).toBe("09:30");
    expect(fromMinutes(-10)).toBe("00:00");
    expect(fromMinutes(99_999)).toBe("23:59");
    expect(fromMinutes(59.6)).toBe("01:00");
  });

  it("does date maths in UTC so time zones never shift a day", () => {
    expect(isValidDate("2027-02-28")).toBe(true);
    for (const bad of ["2027-02-30", "2027-2-3", "27-02-03", ""]) expect(isValidDate(bad)).toBe(false);
    expect(daysBetween("2027-03-27", "2027-03-29")).toBe(2); // across a DST change
    expect(daysBetween("2027-10-30", "2027-11-01")).toBe(2);
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(daysBetween("2027-01-02", "2026-12-30")).toBe(-3);
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(addDays("2027-03-27", 2)).toBe("2027-03-29");
    expect(formatDay("2027-01-15", { weekday: "long" }, "en-US")).toBe("Friday");
    expect(formatDay("2027-01-15", { day: "numeric", month: "short" })).toBe("15 Jan");
  });

  it("formats whole-unit money per currency and totals a budget", () => {
    expect(money(150000, "INR")).toBe("₹1,50,000");
    expect(money(2500.4, "USD")).toBe("$2,500");
    expect(money(10, "EUR")).toBe("€10");
    expect(
      budgetTotal({
        lines: [
          { category: "A", amount: 100, notes: "" },
          { category: "B", amount: 50, notes: "" },
        ],
        reserve: 25,
      }),
    ).toBe(175);
  });
});

describe("plan helpers (lib/plan) and limits", () => {
  const plan: Plan = {
    schedule: [{ start: "09:00", end: "10:00", title: "Open", owner: "Host", notes: "" }],
    budget: { lines: [{ category: "Venue", amount: 900, notes: "" }], reserve: 100 },
    checklist: [{ task: "Book venue", due: "2027-01-01", category: "Venue", owner: "Host" }],
  };

  it("replaces exactly one deliverable and leaves the others (and the input) untouched", () => {
    const schedule = [{ start: "10:00", end: "11:00", title: "Talk", owner: "Host", notes: "" }];
    const next = withPart(plan, { deliverable: "schedule", data: schedule });
    expect(next.schedule).toBe(schedule);
    expect(next.budget).toBe(plan.budget);
    expect(next.checklist).toBe(plan.checklist);
    expect(plan.schedule[0]?.title).toBe("Open");
    expect(withPart({}, { deliverable: "budget", data: plan.budget })).toEqual({ budget: plan.budget });
    expect(withPart({}, { deliverable: "checklist", data: [] })).toEqual({ checklist: [] });
    expect(EMPTY_PLAN).toEqual({ schedule: [], budget: { lines: [], reserve: 0 }, checklist: [] });
  });

  it("pairs one deliverable's before and after", () => {
    const after: Plan = { ...plan, checklist: [] };
    expect(changeOf("checklist", plan, after)).toEqual({ deliverable: "checklist", before: plan.checklist, after: [] });
    expect(changeOf("budget", plan, after)).toEqual({ deliverable: "budget", before: plan.budget, after: plan.budget });
    expect(changeOf("schedule", plan, after).deliverable).toBe("schedule");
  });

  it("rounds the minimum reserve up, and keeps the review limits that guarantee convergence", () => {
    expect(minReserve(25_000)).toBe(1250);
    expect(minReserve(12_345)).toBe(618); // 617.25 rounds up, never down
    expect(RESERVE_PCT).toEqual({ min: 5, max: 15 });
    expect(MAX_REVIEWS).toBe(3);
    expect(MAX_NEW_AI_ISSUES.later).toBeLessThan(MAX_NEW_AI_ISSUES.first);
  });
});
