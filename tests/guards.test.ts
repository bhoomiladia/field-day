import { describe, expect, it } from "vitest";
import { budgetTotal } from "@/lib/format";
import { applyFix, holdBudget, holdChecklist, repairPlan } from "@/lib/guards";
import type { Budget, ChecklistItem, EventInput, Issue, Plan } from "@/lib/types";
import { checkPlan } from "@/lib/validators";

const TODAY = "2026-12-09";
const input: EventInput = { eventType: "College tech fest", date: "2027-01-20", budget: 100000, guests: 300, currency: "INR" };
const hours = { startTime: "09:00", endTime: "18:00" };

const line = (category: string, amount: number) => ({ category, amount, notes: "" });
const task = (text: string, due: string, category = "Logistics"): ChecklistItem => ({ task: text, due, category, owner: "Host" });
const issue = (deliverable: Issue["deliverable"], message: string, fix = ""): Issue => ({
  id: "A-1",
  deliverable,
  severity: "major",
  source: "ai",
  check: "ai-review",
  message,
  fix,
});

describe("holdBudget (runs after every budget fix)", () => {
  // the case seen in a live run: food raised, reserve deleted, ₹3,750 over a ₹25,000 budget
  const prev: Budget = { lines: [line("Food & cake", 12375), line("Decorations", 5000), line("Games & prizes", 5125)], reserve: 2500 };
  const fix: Budget = { lines: [line("Food & cake", 16125), line("Decorations", 6500), line("Games & prizes", 6125)], reserve: 0 };

  it("puts the reserve back to 5% and takes the overspend from lines the fix didn't raise", () => {
    const onlyFood = { ...fix, lines: [line("Food & cake", 16125), line("Decorations", 5000), line("Games & prizes", 5125)] };
    const { budget, note } = holdBudget(onlyFood, prev, 25000, "INR");
    expect(budget).toEqual({ lines: [line("Food & cake", 16125), line("Decorations", 3766), line("Games & prizes", 3859)], reserve: 1250 });
    expect(budgetTotal(budget)).toBe(25000);
    expect(note).toBe(
      "Budget guard: the fix cut the reserve below 5%, so it is back to at least ₹1,250; it was ₹2,500 over, taken back from lines the fix didn't raise. Lines + reserve = ₹25,000.",
    );
  });

  it("falls back to trimming every line when untouched lines are not enough", () => {
    const { budget, note } = holdBudget(fix, prev, 25000, "INR");
    expect(budgetTotal(budget)).toBe(25000);
    expect(budget.reserve).toBe(1250);
    expect(budget.lines.every((l) => l.amount > 0)).toBe(true);
    expect(note).toContain("it was ₹5,000 over, taken back from every line, proportionally.");
  });

  it("takes from the reserve above 5% first, then from untouched lines", () => {
    const fromReserve = holdBudget(
      { lines: [line("Food & cake", 13375), line("Decorations", 5000), line("Games & prizes", 5125)], reserve: 2500 },
      prev,
      25000,
      "INR",
    );
    expect(fromReserve.budget.reserve).toBe(1500);
    expect(fromReserve.note).toBe("Budget guard: it was ₹1,000 over, taken back from the reserve above 5%. Lines + reserve = ₹25,000.");

    const both = holdBudget(
      { lines: [line("Food & cake", 14375), line("Decorations", 5000), line("Games & prizes", 5125)], reserve: 1500 },
      prev,
      25000,
      "INR",
    );
    expect(both.budget.reserve).toBe(1250);
    expect(budgetTotal(both.budget)).toBe(25000);
    expect(both.budget.lines[0]?.amount).toBe(14375);
    expect(both.note).toContain("taken back from the reserve above 5% and lines the fix didn't raise");
  });

  it("matches untouched lines by category, ignoring case and spaces, and drops empty lines", () => {
    const next = {
      lines: [line("Food & cake", 14375), line(" decorations ", 5000), line("Games & prizes", 5125), line("Extra", 0)],
      reserve: 1250,
    };
    const { budget } = holdBudget(next, prev, 25000, "INR");
    expect(budget.lines.map((l) => l.category)).toEqual(["Food & cake", " decorations ", "Games & prizes"]);
    expect(budget.lines[0]?.amount).toBe(14375); // the raised line is untouched
    expect(budgetTotal(budget)).toBe(25000);
  });

  it("moves unallocated money into the reserve and leaves a correct fix alone", () => {
    const under = holdBudget({ lines: prev.lines, reserve: 1000 }, prev, 25000, "INR");
    expect(under.budget).toEqual({ lines: prev.lines, reserve: 2500 });
    expect(under.note).toBe(
      "Budget guard: the fix cut the reserve below 5%, so it is back to at least ₹1,250; the unallocated ₹1,250 went into the reserve. Lines + reserve = ₹25,000.",
    );
    const same = holdBudget(prev, prev, 25000, "INR");
    expect(same.note).toBeNull();
    expect(same.budget).toBe(prev);
  });

  it("never leaves a line at zero or negative, even when trimming everything", () => {
    const tiny = holdBudget({ lines: [line("A", 1), line("B", 30000)], reserve: 0 }, { lines: [], reserve: 0 }, 1000, "USD");
    expect(budgetTotal(tiny.budget)).toBe(1000);
    expect(tiny.budget.lines.every((l) => l.amount > 0)).toBe(true);
    expect(tiny.budget.reserve).toBe(50);
    expect(tiny.note).toMatch(/^Budget guard: .* over, taken back from /);
  });
});

describe("holdChecklist (runs after every checklist fix)", () => {
  const budget: Budget = { lines: [line("Food & cake", 12000), line("Decorations", 5000), line("Magician", 3500)], reserve: 4500 };
  const prev = [
    task("Order birthday cake and snacks", "2026-12-18", "Food & cake"),
    task("Buy balloons and banners", "2026-12-17", "Decorations"),
    task("Book the magician", "2026-12-12", "Magician"),
    task("Pack a first-aid kit", "2026-12-20"),
    task("Arrange a rain tent for the terrace", "2026-12-19"),
    task("Send invitations to parents", "2026-12-11"),
  ];
  const before = { checklist: prev, budget };

  it("brings back tasks a fix dropped without being asked, in due-date order", () => {
    // Modelled on a live run: a checklist fix also lost the first-aid kit and the rain tent, which nobody flagged.
    const flagged = [
      { message: "Volunteer roles miss child supervision.", fix: "Add a task to brief a volunteer to supervise the children." },
    ];
    const next = [...prev.filter((t) => !/first-aid|rain/.test(t.task)), task("Brief a volunteer to supervise the children", "2026-12-19")];
    const { checklist, note } = holdChecklist({ checklist: next, budget }, before, flagged);
    expect(checklist).toHaveLength(7); // 6 - 2 dropped + 1 new + 2 restored
    expect(checklist.map((t) => t.task)).toContain("Pack a first-aid kit");
    expect(checklist.map((t) => t.task)).toContain("Arrange a rain tent for the terrace");
    expect(note).toBe(
      'Checklist guard: the fix dropped 2 tasks nobody flagged ("Pack a first-aid kit", "Arrange a rain tent for the terrace"), so they are back.',
    );
    expect(checklist.map((t) => t.due)).toEqual([...checklist.map((t) => t.due)].sort());
  });

  it("uses the singular for one restored task", () => {
    const next = prev.filter((t) => t.task !== "Pack a first-aid kit");
    expect(holdChecklist({ checklist: next, budget }, before, []).note).toBe(
      'Checklist guard: the fix dropped 1 task nobody flagged ("Pack a first-aid kit"), so it is back.',
    );
  });

  it("allows rewording, removals the reviewer asked for, and tasks whose budget line was removed", () => {
    const flagged = [
      { message: "Sending invitations to parents is redundant: the class group already has them.", fix: "Remove the invitations task." },
    ];
    const newBudget = { lines: budget.lines.filter((l) => l.category !== "Magician"), reserve: 8000 };
    const next = [
      task("Order the birthday cake and party snacks", "2026-12-18", "Food & cake"), // reworded
      task("Buy balloons, banners and streamers", "2026-12-17", "Decorations"),
      task("Pack first-aid kit and medicines", "2026-12-20"),
      task("Arrange a rain tent for the terrace", "2026-12-19"),
      // magician task gone with its budget line; invitations removed on request
    ];
    const { checklist, note } = holdChecklist({ checklist: next, budget: newBudget }, before, flagged);
    expect(note).toBeNull();
    expect(checklist).toBe(next);
  });

  it("restores a task whose budget line still exists", () => {
    const next = prev.filter((t) => t.category !== "Magician");
    expect(holdChecklist({ checklist: next, budget }, before, []).checklist.map((t) => t.task)).toContain("Book the magician");
  });

  it("never restores past the 40-task cap", () => {
    const filler = Array.from({ length: 38 }, (_, i) => task(`Filler step ${i} zq${i}`, "2026-12-15"));
    const almostFull = [
      ...filler,
      task("Order birthday cake and snacks", "2026-12-18", "Food & cake"),
      task("Buy balloons and banners", "2026-12-17", "Decorations"),
    ];
    const one = holdChecklist({ checklist: [...filler.slice(0, 39), ...almostFull.slice(38)].slice(0, 39), budget }, before, []);
    expect(one.checklist).toHaveLength(40);
    expect(one.note).toContain("1 task nobody flagged");

    const full = holdChecklist({ checklist: almostFull, budget }, before, []);
    expect(full.note).toBeNull();
    expect(full.checklist).toHaveLength(40);
  });
});

describe("repairPlan (the safety net)", () => {
  it("removes every blocker from a broken plan and balances the budget exactly", () => {
    const broken: Plan = {
      schedule: [
        { start: "09:00", end: "11:00", title: "A", owner: "", notes: "" },
        { start: "10:00", end: "12:00", title: "B", owner: "", notes: "" },
        { start: "11:30", end: "11:00", title: "C", owner: "", notes: "" },
        { start: "noon", end: "13:00", title: "D", owner: "", notes: "" },
      ],
      budget: { lines: [line("Venue", 90000), line("Food", 60000), line("Nothing", 0)], reserve: 0 },
      checklist: [
        task("Book the venue", "2026-12-20", "Venue"),
        task("Late task", "2027-03-01", "Venue"),
        task("Old task", "2026-11-01"),
        task("Undated", "soon"),
      ],
    };
    const fixed = repairPlan(broken, input, hours, TODAY);
    expect(checkPlan(fixed, input, hours, TODAY).issues.filter((i) => i.severity === "blocker")).toEqual([]);

    expect(fixed.schedule.map((s) => `${s.title} ${s.start}-${s.end}`)).toEqual(["A 09:00-11:00", "B 11:00-13:00", "C 13:00-13:30"]);
    expect(fixed.budget).toEqual({ lines: [line("Venue", 57000), line("Food", 38000)], reserve: 5000 });
    expect(fixed.checklist.map((t) => `${t.due} ${t.task}`)).toEqual([
      "2026-12-09 Old task",
      "2026-12-20 Book the venue",
      "2027-01-19 Undated",
      "2027-01-20 Late task",
    ]);
  });

  it("keeps every slot inside the event's end, with at least five minutes each", () => {
    const fixed = repairPlan(
      {
        schedule: [
          { start: "17:00", end: "17:58", title: "Late", owner: "", notes: "" },
          { start: "17:30", end: "18:30", title: "Later", owner: "", notes: "" },
        ],
        budget: { lines: [], reserve: 0 },
        checklist: [],
      },
      input,
      hours,
      TODAY,
    );
    expect(fixed.schedule.map((s) => `${s.start}-${s.end}`)).toEqual(["17:00-17:58", "17:58-18:03"]);
  });

  it("uses the end of the day when the event's end is unreadable", () => {
    const fixed = repairPlan(
      { schedule: [{ start: "23:00", end: "23:50", title: "X", owner: "", notes: "" }], budget: { lines: [], reserve: 0 }, checklist: [] },
      input,
      { startTime: "", endTime: "late" },
      TODAY,
    );
    expect(fixed.schedule[0]).toMatchObject({ start: "23:00", end: "23:50" });
  });

  it("puts leftover money in the reserve and never holds less than 5%", () => {
    const under = repairPlan(
      { schedule: [], budget: { lines: [line("Venue", 50000)], reserve: 1000 }, checklist: [] },
      input,
      hours,
      TODAY,
    );
    expect(under.budget).toEqual({ lines: [line("Venue", 50000)], reserve: 50000 });
    const noLines = repairPlan({ schedule: [], budget: { lines: [], reserve: 200000 }, checklist: [] }, input, hours, TODAY);
    expect(noLines.budget).toEqual({ lines: [], reserve: 100000 });
  });

  it("moves an undated task to today when the event is tomorrow", () => {
    const fixed = repairPlan(
      { schedule: [], budget: { lines: [], reserve: 0 }, checklist: [task("Undated", "")] },
      { ...input, date: "2026-12-10" },
      hours,
      TODAY,
    );
    expect(fixed.checklist[0]?.due).toBe("2026-12-09");
  });
});

describe("applyFix", () => {
  const before: Plan = {
    schedule: [{ start: "09:00", end: "10:00", title: "Open", owner: "Host", notes: "" }],
    budget: { lines: [line("Venue", 40000), line("Food", 50000)], reserve: 10000 },
    checklist: [
      task("Book the venue", "2026-12-20", "Venue"),
      task("Confirm food order", "2027-01-10", "Food"),
      task("Pack first aid kit", "2027-01-19"),
    ],
  };

  it("applies a schedule-only fix without running either guard", () => {
    const schedule = [{ start: "09:30", end: "10:30", title: "Open", owner: "Host", notes: "" }];
    const { plan, notes } = applyFix(before, { schedule }, [], input);
    expect(notes).toEqual([]);
    expect(plan.schedule).toBe(schedule);
    expect(plan.budget).toBe(before.budget);
    expect(plan.checklist).toBe(before.checklist);
  });

  it("returns no notes when a budget and checklist fix is inside the limits", () => {
    const budget = { lines: [line("Venue", 35000), line("Food", 55000)], reserve: 10000 };
    const checklist = [...before.checklist, task("Hire a DJ", "2027-01-05")];
    const { plan, notes } = applyFix(before, { budget, checklist }, [], input);
    expect(notes).toEqual([]);
    expect(plan).toEqual({ ...before, budget, checklist });
  });

  it("holds an over-budget fix to the total", () => {
    const { plan, notes } = applyFix(before, { budget: { lines: [line("Venue", 40000), line("Food", 70000)], reserve: 0 } }, [], input);
    expect(budgetTotal(plan.budget)).toBe(100000);
    expect(plan.budget.reserve).toBe(5000);
    expect(plan.budget.lines.find((l) => l.category === "Food")?.amount).toBe(70000);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(/^Budget guard: /);
  });

  it("restores dropped tasks, keeps ones the flagged issues asked to remove, and notes both guards in order", () => {
    const flagged = [issue("checklist", "Confirming the food order twice is redundant.", "Remove the food order task.")];
    const revised = {
      budget: { lines: [line("Venue", 40000), line("Food", 70000)], reserve: 0 },
      checklist: [task("Book the venue", "2026-12-20", "Venue")],
    };
    const { plan, notes } = applyFix(before, revised, flagged, input);
    expect(plan.checklist.map((t) => t.task)).toEqual(["Book the venue", "Pack first aid kit"]);
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatch(/^Budget guard: /);
    expect(notes[1]).toBe('Checklist guard: the fix dropped 1 task nobody flagged ("Pack first aid kit"), so it is back.');
  });

  it("lets a task go when the same fix removed its budget line", () => {
    const revised = {
      budget: { lines: [line("Venue", 90000)], reserve: 10000 },
      checklist: before.checklist.filter((t) => t.category !== "Food"),
    };
    const { plan, notes } = applyFix(before, revised, [], input);
    expect(notes).toEqual([]);
    expect(plan.checklist.map((t) => t.task)).toEqual(["Book the venue", "Pack first aid kit"]);
  });
});
