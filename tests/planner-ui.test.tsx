// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { MotionGlobalConfig } from "motion/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import ErrorPage from "@/app/error";
import AppPage from "@/app/app/page";
import RootLayout, { metadata } from "@/app/layout";
import NotFound from "@/app/not-found";
import { AgentRoom } from "@/components/planner/agent-room";
import { ModeBadge, useAgentMode } from "@/components/planner/mode-badge";
import { Planner } from "@/components/planner/planner";
import type { LogEntry } from "@/components/planner/types";
import type { ModeResponse } from "@/lib/types";

/** Runs axe on the rendered DOM. Colour contrast needs real layout, so it is checked in tests/landing.test.ts instead. */
async function a11yViolations(el: Element): Promise<string[]> {
  const r = await axe.run(el, { rules: { "color-contrast": { enabled: false } } });
  return r.violations.map((v) => `${v.id}: ${v.nodes.length} node(s) · ${v.help}`);
}

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

let reducedMotion = false;
let fetchMock: Mock<typeof fetch>;
const OFFLINE: ModeResponse = { mode: "offline", provider: null, model: null };

/** GET answers with the mode; POST waits until it is aborted, like a run in progress. */
function serveApi(mode: unknown = OFFLINE) {
  fetchMock.mockImplementation((_url, init) => {
    if (init?.method !== "POST") return Promise.resolve(Response.json(mode));
    return new Promise((_resolve, reject) =>
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))),
    );
  });
}

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal("ResizeObserver", Observer);
  HTMLCanvasElement.prototype.getContext = () => null;
});

beforeEach(() => {
  reducedMotion = false;
  window.matchMedia = vi.fn((query: string) => ({
    matches: query.includes("prefers-reduced-motion") ? reducedMotion : false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollTo = vi.fn();
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
  serveApi();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.stubGlobal("fetch", fetchMock);
});

describe("app shell", () => {
  it("renders the root layout with a skip link to the content, in English", () => {
    const html = renderToStaticMarkup(<RootLayout params={Promise.resolve({})}>page</RootLayout>);
    expect(html).toMatch(/^<html lang="en">/);
    expect(html).toContain('<a href="#content" class="skip-link">Skip to content</a>');
    expect(String(metadata.title)).toContain("Field Day");
  });

  it("renders the planner page with one h1, the three agents and no axe violations", async () => {
    const { container } = render(<AppPage />);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(container.querySelector("main#content")).not.toBeNull();
    const intro = screen.getByRole("region", { name: "Plan an event" });
    expect(
      within(intro)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      expect.stringContaining("Chair (Mastermind)"),
      expect.stringContaining("Analyst (Workhorse)"),
      expect.stringContaining("Examiner (Devil's Advocate)"),
    ]);
    await waitFor(() => expect(screen.getByText("Offline agents")).toBeTruthy());
    expect(await a11yViolations(container)).toEqual([]);
  });

  it("shows a retry when a page crashes, and logs the error", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const retry = vi.fn();
    render(<ErrorPage error={new Error("boom")} retry={retry} />);
    expect(screen.getByRole("heading", { level: 1, name: "Something went wrong." })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
    expect(error).toHaveBeenCalledWith("[field-day] page crashed:", expect.any(Error));
  });

  it("has a 404 page with one h1, the skip-link target and ways back", async () => {
    const { container } = render(<NotFound />);
    expect(container.querySelector("main#content")).not.toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("This page doesn't exist.");
    expect(screen.getByRole("link", { name: "Plan an event" }).getAttribute("href")).toBe("/app");
    expect(screen.getByRole("link", { name: "Go to the home page" }).getAttribute("href")).toBe("/");
    expect(await a11yViolations(container)).toEqual([]);
  });
});

describe("Planner", () => {
  it("moves focus back to the submit button when a run is stopped", async () => {
    render(<Planner intro={<h1>Plan</h1>} />);
    fireEvent.click(screen.getByRole("button", { name: /College tech fest/ }));
    fireEvent.click(screen.getByRole("button", { name: "Plan my event" }));
    const stop = await screen.findByRole("button", { name: "Stop" });
    expect(screen.getByRole("region", { name: "Agent room and results" })).toBeTruthy();
    fireEvent.click(stop);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Plan my event" })));
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    // With no plan yet, stopping returns to the form: the agent room closes and the request is cancelled.
    expect(screen.queryByRole("region", { name: "Agent room and results" })).toBeNull();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(post?.[1]?.signal?.aborted).toBe(true);
  });

  it("scrolls without animation when the user prefers reduced motion", async () => {
    reducedMotion = true;
    render(<Planner intro={<h1>Plan</h1>} />);
    fireEvent.click(screen.getByRole("button", { name: /College tech fest/ }));
    fireEvent.click(screen.getByRole("button", { name: "Plan my event" }));
    await screen.findByRole("button", { name: "Stop" });
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ behavior: "auto" })));
  });

  it("updates every field as the user types, and shows the money per guest", () => {
    render(<Planner intro={<h1>Plan</h1>} />);
    fireEvent.change(screen.getByLabelText("Event type"), { target: { value: "Team offsite" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2030-01-15" } });
    fireEvent.change(screen.getByLabelText("Guests"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("Total budget"), { target: { value: "1000" } });
    fireEvent.change(screen.getByLabelText("Currency"), { target: { value: "USD" } });
    fireEvent.change(screen.getByLabelText(/Anything the agents should know/), { target: { value: "Vegan lunch" } });
    expect(screen.getByText("$50 per guest")).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Anything the agents should know/).value).toBe("Vegan lunch");
  });
});

describe("AgentRoom", () => {
  const entry = (id: number, over: Partial<LogEntry>): LogEntry => ({
    id,
    agent: "mastermind",
    kind: "status",
    title: `entry ${id}`,
    ...over,
  });

  it("shows idle cards before anything happens, with nothing announced", () => {
    render(<AgentRoom log={[]} active={null} activity={{}} phase="running" />);
    expect(screen.getByText("Waiting")).toBeTruthy();
    expect(screen.getByText("0 deliverables handed in")).toBeTruthy();
    expect(screen.getByText("0 reviews done")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("counts each agent's work, colours each kind, and announces only milestones", () => {
    const log = [
      entry(1, { kind: "brief", detail: ["S1 → Analyst · Schedule", "S1 → Analyst · Schedule"] }),
      entry(2, { agent: "workhorse", kind: "done" }),
      entry(3, { agent: "devil", kind: "flag" }),
      entry(4, { agent: "devil", kind: "sendback" }),
      entry(5, { agent: "workhorse", kind: "fixed" }),
      entry(6, { agent: "devil", kind: "pass", title: "Review 2 passed" }),
      entry(7, { agent: "devil", kind: "status", title: "Signing off" }),
    ];
    render(<AgentRoom log={log} active={null} activity={{ devil: "Signing off" }} phase="done" />);
    expect(screen.getByText("Steps assigned")).toBeTruthy();
    expect(screen.getByText("2 deliverables handed in")).toBeTruthy();
    expect(screen.getByText("2 reviews done")).toBeTruthy();
    // The status line ignores the trailing status update and reads the last milestone.
    expect(screen.getByRole("status").textContent).toContain("Review 2 passed");
    // Repeated detail lines are shown once.
    expect(screen.getAllByText("S1 → Analyst · Schedule")).toHaveLength(1);
  });

  it("says a single review in the singular, and marks the working agent", () => {
    const log = [entry(1, { agent: "devil", kind: "pass" }), entry(2, { agent: "workhorse", kind: "done" })];
    render(<AgentRoom log={log} active="devil" activity={{ devil: "Reviewing" }} phase="running" />);
    expect(screen.getByText("1 deliverable handed in")).toBeTruthy();
    expect(screen.getByText("Reviewing")).toBeTruthy();
  });
});

describe("ModeBadge", () => {
  function ModeProbe() {
    return <ModeBadge mode={useAgentMode()} />;
  }

  it("names the provider and model for an AI run", async () => {
    serveApi({ mode: "ai", provider: "groq", model: "openai/gpt-oss-120b" });
    render(<ModeProbe />);
    expect(await screen.findByText("openai/gpt-oss-120b", { exact: false })).toBeTruthy();
  });

  it("shows nothing for a malformed answer, such as an unknown mode or provider", async () => {
    for (const body of [
      { mode: "turbo" },
      { mode: "ai", provider: "other", model: "x" },
      { mode: "ai", provider: "groq", model: 7 },
      null,
    ]) {
      serveApi(body);
      const { container, unmount } = render(<ModeProbe />);
      await waitFor(() => expect(fetchMock).toHaveBeenCalled());
      await act(() => Promise.resolve());
      expect(container.textContent).toBe("");
      unmount();
      fetchMock.mockClear();
    }
  });

  it("logs a failed request, but not one cancelled by unmounting", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    render(<ModeProbe />);
    await waitFor(() => expect(warn).toHaveBeenCalledWith("[field-day] could not read the agent mode:", expect.any(TypeError)));

    warn.mockClear();
    fetchMock.mockImplementationOnce(
      (_url, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted")))),
    );
    const { unmount } = render(<ModeProbe />);
    unmount();
    await act(() => Promise.resolve());
    expect(warn).not.toHaveBeenCalled();
  });
});
