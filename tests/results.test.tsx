// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { modeLabel, Results, slug } from "@/components/results/results";
import { runTrio } from "@/lib/orchestrator";
import type { FinalResult, RunStats } from "@/lib/types";

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

let result: FinalResult;
beforeAll(async () => {
  const input = { eventType: "Birthday party", date: inDays(20), budget: 25000, guests: 35, currency: "INR" as const };
  for await (const ev of runTrio(input, inDays(0), { forceOffline: true })) if (ev.type === "final") result = ev.result;
});

let createUrl: ReturnType<typeof vi.fn>;
let revokeUrl: ReturnType<typeof vi.fn>;
let clicks: { href: string; download: string }[];

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  createUrl = vi.fn(() => "blob:plan");
  revokeUrl = vi.fn();
  Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
  clicks = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicks.push({ href: this.href, download: this.download });
  });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const stats = (over: Partial<RunStats>): RunStats => ({
  rounds: 1,
  modelCalls: 0,
  ruleChecks: 10,
  issuesRaised: 0,
  issuesFixed: 0,
  ms: 1200,
  mode: "offline",
  ...over,
});

describe("slug", () => {
  it("makes a short, file-name-safe name, with a default for titles with no letters", () => {
    expect(slug("  Riya's 30th — Birthday!! ")).toBe("riya-s-30th-birthday");
    expect(slug("x".repeat(80))).toHaveLength(40);
    expect(slug("✨✨")).toBe("event-plan");
  });
});

describe("modeLabel", () => {
  it("names the provider and model, and says when the fallback helped", () => {
    expect(modeLabel(stats({ mode: "ai", provider: "groq", model: "openai/gpt-oss-120b" }))).toBe("Groq · openai/gpt-oss-120b");
    expect(modeLabel(stats({ mode: "mixed", provider: "gemini" }))).toBe("Gemini · model + rule-based fallback");
    expect(modeLabel(stats({ mode: "offline" }))).toBe("Offline rule-based agents");
    expect(modeLabel(stats({ mode: "ai" }))).toBe("Offline rule-based agents");
  });
});

describe("Results exports", () => {
  it("downloads the calendar and JSON files under the plan's name, then frees the object URL", () => {
    vi.useFakeTimers();
    render(<Results result={result} fixes={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to calendar (.ics)" }));
    fireEvent.click(screen.getByRole("button", { name: "Download JSON" }));
    const name = slug(result.brief.title);
    expect(clicks).toEqual([
      { href: "blob:plan", download: `${name}.ics` },
      { href: "blob:plan", download: `${name}.json` },
    ]);
    const [ics, json] = createUrl.mock.calls.map(([blob]) => blob as Blob);
    expect(ics?.type).toBe("text/calendar");
    expect(json?.type).toBe("application/json");
    expect(revokeUrl).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(revokeUrl).toHaveBeenCalledTimes(2);
  });

  it("copies the plan as text, announces it, and resets the button", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<Results result={result} fixes={[]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy as text" }));
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining(result.brief.title));
    expect(screen.getByRole("button", { name: "Copied ✓" })).toBeTruthy();
    expect(screen.getAllByRole("status").some((s) => s.textContent === "Plan copied to the clipboard.")).toBe(true);
    act(() => {
      vi.advanceTimersByTime(1800);
    });
    expect(screen.getByRole("button", { name: "Copy as text" })).toBeTruthy();
  });

  it("says so when the browser blocks the clipboard", async () => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) }, configurable: true });
    render(<Results result={result} fixes={[]} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy as text" }));
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Copy failed" })).toBeTruthy();
    expect(screen.getAllByRole("status").some((s) => s.textContent?.startsWith("Could not copy"))).toBe(true);
  });

  it("opens the print dialog", () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    render(<Results result={result} fixes={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Print / save PDF" }));
    expect(print).toHaveBeenCalledOnce();
  });
});

describe("Results tabs and summary", () => {
  it("jumps to the first and last tab with Home and End, and ignores other keys", () => {
    render(<Results result={result} fixes={[]} />);
    const tabs = screen.getAllByRole("tab");
    fireEvent.keyDown(tabs[0]!, { key: "End" });
    expect(tabs[4]!.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tabs[4]!, { key: "Home" });
    expect(tabs[0]!.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(tabs[0]!, { key: "Enter" });
    expect(tabs[0]!.getAttribute("aria-selected")).toBe("true");
    fireEvent.click(tabs[2]!);
    expect(screen.getByRole("tabpanel").id).toBe("panel-checklist");
  });

  it("shows each assumption once, and the model and call count", () => {
    const brief = { ...result.brief, assumptions: ["Indoor venue", "Indoor venue", "Veg menu"] };
    render(<Results result={{ ...result, brief, stats: stats({ mode: "ai", provider: "groq", model: "m", modelCalls: 1 }) }} fixes={[]} />);
    const list = screen.getByRole("list", { name: "Assumptions" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Indoor venue", "Veg menu"]);
    expect(screen.getByText(/Groq · m · 1 model call · 1\.2s/)).toBeTruthy();
  });
});

describe("result panels", () => {
  it("says when there are no risks, and colours each likelihood", () => {
    const { unmount } = render(<Results result={{ ...result, risks: [] }} fixes={[]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Risks · 0" }));
    expect(screen.getByText("No open risks were raised.")).toBeTruthy();
    unmount();
    const risks = [
      { risk: "Rain", likelihood: "high" as const, mitigation: "Tent" },
      { risk: "Late cake", likelihood: "low" as const, mitigation: "Order early" },
    ];
    render(<Results result={{ ...result, risks }} fixes={[]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Risks · 2" }));
    expect(screen.getByText("high likelihood").className).toContain("text-fall");
    expect(screen.getByText("low likelihood").className).toContain("text-ash");
  });

  it("shows every issue outcome, with the reviewer's note", () => {
    const base = { deliverable: "budget" as const, source: "ai" as const, check: "c", fix: "f", round: 1 };
    const issues: FinalResult["issues"] = [
      { ...base, id: "A-1", severity: "major", message: "Fixed in round 2", status: "fixed", resolvedInRound: 2, note: "Looks right now" },
      { ...base, id: "A-2", severity: "minor", message: "Fixed, round unknown", status: "fixed" },
      { ...base, id: "A-3", severity: "blocker", message: "Still open", status: "open", source: "rule" },
      { ...base, id: "A-4", severity: "minor", message: "Kept as a risk", status: "risk-noted" },
    ];
    render(<Results result={{ ...result, issues }} fixes={[]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Review log · 4" }));
    const panel = screen.getByRole("tabpanel");
    for (const text of ["✓ Fixed · round 2", "✓ Fixed", "Open", "Noted as a risk", "Reviewer: Looks right now"]) {
      expect(within(panel).getByText(text)).toBeTruthy();
    }
  });

  it("flags a budget that does not add up to the total", () => {
    const budget = { ...result.plan.budget, reserve: result.plan.budget.reserve + 500 };
    render(<Results result={{ ...result, plan: { ...result.plan, budget } }} fixes={[]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Budget" }));
    const line = within(screen.getByRole("tabpanel")).getByText(/Lines \+ reserve/);
    expect(line.textContent?.startsWith("!")).toBe(true);
    expect(line.className).toContain("text-amber");
  });

  it("shows schedule slots without notes or an owner", () => {
    const schedule = [{ start: "10:00", end: "11:00", title: "Bare slot", owner: "", notes: "" }];
    render(<Results result={{ ...result, plan: { ...result.plan, schedule } }} fixes={[]} />);
    const item = screen.getByText("Bare slot").closest("li");
    expect(item?.querySelectorAll("p")).toHaveLength(1);
    expect(item?.querySelectorAll("span")).toHaveLength(1);
  });

  it("ignores unreadable saved ticks, and keeps working when storage is full", () => {
    const key = `field-day:${result.input.date}:${result.brief.title}`;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const saved of ["{not json", "[true]", '"text"', JSON.stringify({ "x|y": "yes" })]) {
      localStorage.setItem(key, saved);
      const { unmount } = render(<Results result={result} fixes={[]} />);
      fireEvent.click(screen.getByRole("tab", { name: "Checklist" }));
      expect(screen.getByText(`0 of ${result.plan.checklist.length} done`)).toBeTruthy();
      unmount();
    }
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    render(<Results result={result} fixes={[]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Checklist" }));
    fireEvent.click(within(screen.getByRole("tabpanel")).getAllByRole("checkbox")[0]!);
    expect(screen.getByText(`1 of ${result.plan.checklist.length} done`)).toBeTruthy();
    expect(warn).toHaveBeenCalledWith("[field-day] could not save checklist ticks:", expect.any(DOMException));
  });
});
