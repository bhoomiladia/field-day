import { beforeAll, describe, expect, it } from "vitest";
import { REWORDED, diffDeliverable } from "@/lib/diff";
import { buildIcs, planToText } from "@/lib/export";
import { runTrio } from "@/lib/orchestrator";
import type { EventInput, FinalResult } from "@/lib/types";

const TODAY = "2026-12-09";
const input: EventInput = { eventType: "AI workshop, Chennai", date: "2027-01-15", budget: 60000, guests: 80, currency: "INR" };

/** A small hand-written plan, so exact output lines can be asserted. */
const small: FinalResult = {
  input: { eventType: "Birthday party", date: "2026-12-20", budget: 20000, guests: 30, currency: "INR" },
  brief: {
    title: "Riya's 8th, on the terrace",
    understanding: "",
    startTime: "17:00",
    endTime: "21:00",
    reservePercent: 10,
    assumptions: [],
    steps: [],
  },
  plan: {
    schedule: [{ start: "17:00", end: "18:00", title: "Games, music; snacks", owner: "Host", notes: "Line one\nLine two" }],
    budget: { lines: [{ category: "Food", amount: 18000, notes: "" }], reserve: 2000 },
    checklist: [
      { task: "Order the cake", due: "2026-12-18", category: "Food", owner: "Host" },
      { task: "Mystery task", due: "someday", category: "Logistics", owner: "" },
    ],
  },
  issues: [],
  risks: [{ risk: "Rain", likelihood: "medium", mitigation: "Tarp" }],
  stats: { rounds: 1, modelCalls: 5, ruleChecks: 40, issuesRaised: 0, issuesFixed: 0, ms: 1000, mode: "offline" },
};

let result: FinalResult;
beforeAll(async () => {
  for await (const e of runTrio(input, TODAY, { forceOffline: true })) if (e.type === "final") result = e.result;
});

describe("calendar export (.ics)", () => {
  it("builds a valid calendar: one timed event per slot and one reminder per task", () => {
    const ics = buildIcs(result, new Date("2026-12-09T10:00:00Z"));
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.trimEnd().endsWith("END:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(result.plan.schedule.length + result.plan.checklist.length);
    expect(ics).toContain("DTSTART:20270115T");
    expect(ics).toContain("DTSTAMP:20261209T100000Z");
    expect(ics).toContain("AI workshop\\, Chennai"); // commas are escaped (RFC 5545)
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true); // long lines are folded
  });

  it("escapes text, writes all-day tasks and owner notes, and keeps UIDs stable across exports", () => {
    const now = new Date("2026-12-09T04:00:00Z");
    const ics = buildIcs(small, now);
    expect(ics).toContain("DTSTART:20261220T170000");
    expect(ics).toContain("DTEND:20261220T180000");
    expect(ics).toContain("SUMMARY:Games\\, music\\; snacks");
    expect(ics).toContain("DESCRIPTION:Owner: Host\\nLine one\\nLine two");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261218");
    expect(ics).toContain("DTEND;VALUE=DATE:20261219");
    expect(ics).toContain("SUMMARY:To do: Order the cake");
    expect(buildIcs(small, now)).toBe(ics);
  });

  it("leaves out a task with an unreadable due date instead of writing a broken event", () => {
    const ics = buildIcs(small, new Date("2026-12-09T04:00:00Z"));
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2); // 1 slot + 1 valid task; "someday" is skipped
    expect(ics).not.toContain("Mystery task");
    expect(ics).not.toMatch(/VALUE=DATE:(?!\d{8}\r\n)/);
  });
});

describe("plain-text export", () => {
  it("writes every section, with one checkbox line per task", () => {
    const text = planToText(result);
    for (const heading of ["SCHEDULE", "BUDGET", "CHECKLIST"]) expect(text).toContain(heading);
    expect(text).toContain("Reserve: ₹");
    expect(text.split("\n").filter((l) => l.startsWith("[ ] "))).toHaveLength(result.plan.checklist.length);
  });

  it("names owners and lists risks with their mitigations", () => {
    const text = planToText(small);
    expect(text.split("\n")[0]).toBe("Riya's 8th, on the terrace");
    expect(text).toContain("Birthday party · 2026-12-20 · 30 guests · ₹20,000");
    expect(text).toContain("17:00–18:00  Games, music; snacks (Host)");
    expect(text).toContain("[ ] 2026-12-18  Order the cake (Host)");
    expect(text).toContain("[ ] someday  Mystery task\n");
    expect(text).toContain("RISKS\n- Rain → Tarp");
  });

  it("has no risks section when there are none", () => {
    expect(planToText({ ...small, risks: [] })).not.toContain("RISKS");
  });
});

describe("before → after diffs (lib/diff)", () => {
  it("describes budget fixes: changed, added and removed lines, the reserve and the total", () => {
    const changes = diffDeliverable(
      {
        deliverable: "budget",
        before: {
          lines: [
            { category: "Food", amount: 21000, notes: "" },
            { category: "DJ", amount: 3000, notes: "" },
          ],
          reserve: 0,
        },
        after: {
          lines: [
            { category: " food ", amount: 18000, notes: "" },
            { category: "Tent", amount: 1000, notes: "" },
          ],
          reserve: 2000,
        },
      },
      "INR",
    );
    expect(changes).toEqual([
      " food : ₹21,000 → ₹18,000",
      "Added Tent: ₹1,000",
      "Removed DJ",
      "Reserve: ₹0 → ₹2,000",
      "Total: ₹24,000 → ₹21,000",
    ]);
  });

  it("describes schedule fixes: added, moved and removed slots", () => {
    const before = [
      { start: "17:00", end: "18:00", title: "Games", owner: "", notes: "" },
      { start: "18:00", end: "19:00", title: "Cake", owner: "", notes: "" },
    ];
    const after = [
      { start: "17:00", end: "18:30", title: "Games", owner: "", notes: "" },
      { start: "18:30", end: "19:00", title: "Magic show", owner: "", notes: "" },
    ];
    expect(diffDeliverable({ deliverable: "schedule", before, after }, "INR")).toEqual([
      "Games: 17:00–18:00 → 17:00–18:30",
      "Added 18:30–19:00 Magic show",
      "Removed Cake",
    ]);
  });

  it("describes checklist fixes: added, re-dated and removed tasks", () => {
    const before = [
      { task: "Book venue", due: "2027-01-01", category: "Venue", owner: "Host" },
      { task: "Print banners", due: "2027-01-05", category: "Decor", owner: "Host" },
    ];
    const after = [
      { task: "Book venue", due: "2026-12-28", category: "Venue", owner: "Host" },
      { task: "Pack first-aid kit", due: "2027-01-10", category: "Safety", owner: "Host" },
    ];
    expect(diffDeliverable({ deliverable: "checklist", before, after }, "INR")).toEqual([
      '"Book venue": due 2027-01-01 → 2026-12-28',
      'Added "Pack first-aid kit" (due 2027-01-10)',
      'Removed "Print banners"',
    ]);
  });

  it("says a fix only reworded things when no time, amount or date moved", () => {
    const budget = { lines: [{ category: "Food", amount: 100, notes: "old" }], reserve: 10 };
    expect(
      diffDeliverable(
        { deliverable: "budget", before: budget, after: { ...budget, lines: [{ category: "Food", amount: 100, notes: "new" }] } },
        "USD",
      ),
    ).toEqual([REWORDED]);
    expect(diffDeliverable({ deliverable: "schedule", before: [], after: [] }, "USD")).toEqual([REWORDED]);
    expect(diffDeliverable({ deliverable: "checklist", before: [], after: [] }, "USD")).toEqual([REWORDED]);
  });
});
