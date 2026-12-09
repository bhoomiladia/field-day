// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AgentRoom } from "@/components/planner/agent-room";
import { Planner } from "@/components/planner/planner";
import type { LogEntry } from "@/components/planner/types";
import { Results } from "@/components/results/results";
import { runTrio } from "@/lib/orchestrator";
import type { FinalResult } from "@/lib/types";

/** Runs axe on the rendered DOM. Colour contrast needs real layout, so it is checked in tests/landing.test.ts instead. */
async function a11yViolations(el: Element): Promise<string[]> {
  const r = await axe.run(el, { rules: { "color-contrast": { enabled: false } } });
  return r.violations.map((v) => `${v.id}: ${v.nodes.length} node(s) · ${v.help}`);
}

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

// A real plan from the offline agents, so the results view is tested with the shape the API really sends.
let result: FinalResult;
beforeAll(async () => {
  const input = { eventType: "Birthday party", date: inDays(20), budget: 25000, guests: 35, currency: "INR" as const };
  for await (const ev of runTrio(input, inDays(0), { forceOffline: true })) if (ev.type === "final") result = ev.result;
});

beforeEach(() => {
  // jsdom has no layout, so scrolling is a no-op here.
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  window.matchMedia = vi.fn((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Results", () => {
  it("moves focus to the plan title so keyboard and screen-reader users land on the result", () => {
    render(<Results result={result} fixes={[]} />);
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2, name: result.brief.title }));
  });

  it("has keyboard tabs: arrow keys move selection and focus, and wrap around", () => {
    render(<Results result={result} fixes={[]} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual([
      "Schedule",
      "Budget",
      "Checklist",
      `Review log · ${result.issues.length}`,
      `Risks · ${result.risks.length}`,
    ]);
    expect(tabs[0]).toHaveProperty("tabIndex", 0);
    expect(tabs[1]).toHaveProperty("tabIndex", -1); // roving tabindex: only the selected tab is in the tab order

    fireEvent.keyDown(tabs[0]!, { key: "ArrowRight" });
    expect(tabs[1]!.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabs[1]);
    expect(screen.getByRole("tabpanel").id).toBe("panel-budget"); // hidden panels are out of the accessibility tree

    fireEvent.keyDown(tabs[1]!, { key: "ArrowLeft" });
    fireEvent.keyDown(tabs[0]!, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(tabs[4]);
    expect(screen.getByRole("tabpanel").id).toBe("panel-risks");
  });

  it("shows a budget that adds up exactly to the total", () => {
    render(<Results result={result} fixes={[]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Budget" }));
    const panel = screen.getByRole("tabpanel");
    expect(panel.textContent).toContain("✓ Lines + reserve = ₹25,000 of ₹25,000");
    expect(within(panel).getByRole("table", { name: "Budget lines" })).toBeTruthy();
  });

  it("ticks off checklist tasks and remembers them in the browser", () => {
    render(<Results result={result} fixes={[]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Checklist" }));
    const boxes = within(screen.getByRole("tabpanel")).getAllByRole("checkbox");
    fireEvent.click(boxes[0]!);
    expect(screen.getByText(`1 of ${result.plan.checklist.length} done`)).toBeTruthy();
    const first = result.plan.checklist[0]!;
    const saved = Object.entries(localStorage).find(([k]) => k.startsWith("field-day:"));
    expect(saved?.[1]).toBe(JSON.stringify({ [`${first.due}|${first.task}`]: true }));
  });

  it("traces each issue from flagged to fixed in the review log, next to the before → after changes", () => {
    const issues: FinalResult["issues"] = [
      {
        id: "R-budget-reserve",
        deliverable: "budget",
        severity: "major",
        source: "rule",
        check: "budget-reserve",
        message: "Reserve is 2%.",
        fix: "Hold back 5%.",
        round: 1,
        status: "fixed",
        resolvedInRound: 2,
      },
      {
        id: "A-1",
        deliverable: "checklist",
        severity: "minor",
        source: "ai",
        check: "rain-plan",
        message: "No rain cover.",
        fix: "Book a canopy.",
        round: 1,
        status: "risk-noted",
        note: "Still open",
      },
    ];
    render(<Results result={{ ...result, issues }} fixes={[{ round: 1, deliverable: "budget", changes: ["Reserve ₹500 → ₹1,250"] }]} />);
    fireEvent.click(screen.getByRole("tab", { name: "Review log · 2" }));
    const panel = screen.getByRole("tabpanel");
    expect(panel.textContent).toContain("✓ Fixed · round 2");
    expect(panel.textContent).toContain("Noted as a risk");
    expect(panel.textContent).toContain("rule check");
    expect(panel.textContent).toContain("AI review");
    expect(panel.textContent).toContain("Reserve ₹500 → ₹1,250");
    expect(panel.textContent).toContain("Reviewer: Still open");
  });

  it("has no axe accessibility violations", async () => {
    const { container } = render(
      <Results result={result} fixes={[{ round: 1, deliverable: "budget", changes: ["Food ₹10,000 → ₹9,000"] }]} />,
    );
    expect(await a11yViolations(container)).toEqual([]);
  });
});

describe("AgentRoom", () => {
  const log: LogEntry[] = [
    { id: 1, agent: "mastermind", kind: "brief", title: "Assigned 3 steps" },
    { id: 2, agent: "devil", kind: "flag", title: "Review 1: 2 issues to fix", detail: ["MAJOR · rule check · reserve too low"] },
  ];

  it("announces new log entries politely, naming the agent for screen readers", () => {
    render(<AgentRoom log={log} active="devil" activity={{ devil: "Reviewing" }} phase="running" />);
    const list = screen.getByRole("list", { name: "Agent activity log" });
    expect(list.getAttribute("tabindex")).toBe("0"); // the scrollable log is reachable by keyboard
    expect(list.textContent).toContain("Examiner");
    expect(list.textContent).toContain("flagged");
    // the latest milestone is read out once through a polite status region, naming the agent
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toContain("Examiner flagged: Review 1: 2 issues to fix");
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain("Reviewing");
  });

  it("has no axe accessibility violations", async () => {
    const { container } = render(<AgentRoom log={log} active="workhorse" activity={{ workhorse: "Fixing" }} phase="running" />);
    expect(await a11yViolations(container)).toEqual([]);
  });
});

describe("Planner form", () => {
  const modeResponse = () => Response.json({ mode: "offline", provider: null, model: null });

  async function renderPlanner(post?: () => Response) {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
      Promise.resolve(init?.method === "POST" && post ? post() : modeResponse()),
    );
    vi.stubGlobal("fetch", fetchMock);
    const view = render(<Planner intro={<h1>Plan an event</h1>} />);
    await screen.findByText("Offline agents"); // the mode badge has loaded
    return { ...view, fetchMock };
  }

  it("marks the invalid field, ties the error to it and moves focus there", async () => {
    await renderPlanner();
    fireEvent.click(screen.getByRole("button", { name: "Plan my event" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Event type/);
    const field = screen.getByLabelText("Event type");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.getAttribute("aria-describedby")).toBe("form-error");
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect(screen.getByLabelText("Guests").getAttribute("aria-invalid")).toBeNull();

    fireEvent.change(field, { target: { value: "Picnic" } });
    expect(field.getAttribute("aria-invalid")).toBeNull(); // editing the field clears its error state
  });

  it("fills the form from an example", async () => {
    await renderPlanner();
    fireEvent.click(screen.getByRole("button", { name: "Birthday party" }));
    expect(screen.getByLabelText<HTMLInputElement>("Event type").value).toBe("Birthday party");
    expect(screen.getByLabelText<HTMLInputElement>("Guests").value).toBe("35");
    expect(screen.getByLabelText<HTMLInputElement>("Total budget").value).toBe("25000");
  });

  it("marks the field named in a server-side validation error", async () => {
    const { fetchMock } = await renderPlanner(() =>
      Response.json({ error: "Guests should be between 1 and 100,000.", field: "guests" }, { status: 400 }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Birthday party" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Plan my event" })));
    expect((await screen.findByRole("alert")).textContent).toBe("Guests should be between 1 and 100,000.");
    expect(screen.getByLabelText("Guests").getAttribute("aria-invalid")).toBe("true");
    const sent = JSON.parse(fetchMock.mock.calls.find(([, init]) => init?.method === "POST")![1]!.body as string);
    expect(sent).toMatchObject({ eventType: "Birthday party", guests: 35, budget: 25000, currency: "INR" });
  });

  it("has no axe accessibility violations, including in the error state", async () => {
    const { container } = await renderPlanner();
    expect(await a11yViolations(container)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Plan my event" }));
    await screen.findByRole("alert");
    expect(await a11yViolations(container)).toEqual([]);
  });
});
