// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { PlanRequest } from "@/components/planner/form";
import { INITIAL_RUN, runReducer, usePlanRun, type RunState } from "@/components/planner/use-plan-run";
import { runTrio } from "@/lib/orchestrator";
import type { AgentEvent, FinalResult } from "@/lib/types";

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const request: PlanRequest = {
  eventType: "Birthday party",
  date: inDays(20),
  budget: 25000,
  guests: 35,
  currency: "INR",
  notes: "",
  today: inDays(0),
};

// Every event of a real offline run, so the hook is tested with the shapes the API really streams.
const events: AgentEvent[] = [];
let result: FinalResult;
beforeAll(async () => {
  for await (const ev of runTrio(request, inDays(0), { forceOffline: true })) events.push(ev);
  const final = events.at(-1);
  if (final?.type !== "final") throw new Error("the offline run did not finish");
  result = final.result;
});

/** A streamed NDJSON response carrying these events, split mid-line across chunks. */
function ndjson(evs: AgentEvent[]): Response {
  const text = evs.map((e) => JSON.stringify(e)).join("\n") + "\n";
  const bytes = new TextEncoder().encode(text);
  const mid = Math.floor(bytes.length / 2);
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(bytes.slice(0, mid));
      c.enqueue(bytes.slice(mid));
      c.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "Content-Type": "application/x-ndjson" } });
}

const running = (): RunState => runReducer(INITIAL_RUN, { type: "start" });

describe("runReducer", () => {
  it("starts a fresh run with the Chair active, keeping log ids unique across runs", () => {
    const before: RunState = { ...INITIAL_RUN, nextId: 7, error: "old", log: [{ id: 6, agent: "devil", kind: "pass", title: "x" }] };
    const s = runReducer(before, { type: "start" });
    expect(s).toMatchObject({ phase: "running", active: "mastermind", error: "", log: [], nextId: 7 });
  });

  it("tracks who is working from status events, and logs them", () => {
    const s = runReducer(running(), { type: "event", event: { type: "status", agent: "workhorse", message: "Building" }, currency: "INR" });
    expect(s.active).toBe("workhorse");
    expect(s.activity).toEqual({ workhorse: "Building" });
    expect(s.log).toEqual([{ id: 1, agent: "workhorse", kind: "status", title: "Building" }]);
  });

  it("records each fix with its change list", () => {
    const fixed = events.find((e) => e.type === "fixed");
    const event: AgentEvent = fixed ?? {
      type: "fixed",
      round: 1,
      deliverable: "schedule",
      before: [],
      after: [{ start: "10:00", end: "11:00", title: "Setup", owner: "Host", notes: "" }],
    };
    const s = runReducer(running(), { type: "event", event, currency: "INR" });
    expect(s.fixes).toHaveLength(1);
    expect(s.fixes[0]!.changes.length).toBeGreaterThan(0);
    expect(s.log.at(-1)!.kind).toBe("fixed");
  });

  it("finishes on the final event", () => {
    const s = runReducer(running(), { type: "event", event: { type: "final", result }, currency: "INR" });
    expect(s).toMatchObject({ phase: "done", active: null, result });
  });

  it("shows a streamed error without logging it", () => {
    const s = runReducer(running(), { type: "event", event: { type: "error", message: "Model down" }, currency: "INR" });
    expect(s).toMatchObject({ phase: "error", active: null, error: "Model down", log: [] });
  });

  it("keeps the phase when a form error arrives outside a run, and marks the field", () => {
    const s = runReducer(INITIAL_RUN, { type: "fail", message: "Pick a date", field: "date" });
    expect(s).toMatchObject({ phase: "idle", error: "Pick a date", errorField: "date" });
    expect(runReducer(running(), { type: "fail", message: "Boom" })).toMatchObject({ phase: "error", errorField: null });
  });

  it("stops back to idle, or to done when a plan already arrived, and logs the stop", () => {
    const idle = runReducer(running(), { type: "stop" });
    expect(idle.phase).toBe("idle");
    expect(idle.log.at(-1)!.title).toBe("Stopped by you.");
    expect(runReducer({ ...running(), result }, { type: "stop" }).phase).toBe("done");
  });

  it("clears only the field being edited, and dismisses errors", () => {
    const failed = runReducer(INITIAL_RUN, { type: "fail", message: "Bad budget", field: "budget" });
    expect(runReducer(failed, { type: "clear-field", field: "guests" })).toBe(failed);
    expect(runReducer(failed, { type: "clear-field", field: "budget" }).errorField).toBeNull();
    expect(runReducer(failed, { type: "dismiss" })).toMatchObject({ error: "", errorField: null });
  });
});

describe("usePlanRun", () => {
  let fetchMock: Mock<typeof fetch>;
  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("streams a whole run into the state, ending with the plan", async () => {
    fetchMock.mockResolvedValueOnce(ndjson(events));
    const { result: hook } = renderHook(() => usePlanRun());
    await act(() => hook.current.start(request));
    expect(hook.current.state.phase).toBe("done");
    expect(hook.current.state.result?.stats).toEqual(result.stats);
    expect(hook.current.state.log.length).toBeGreaterThan(5);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/plan");
    expect(JSON.parse(init.body as string)).toEqual(request);
  });

  it("shows the API's message and marks the field it names", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error: "Guests must be at least 1.", field: "guests" }, { status: 400 }));
    const { result: hook } = renderHook(() => usePlanRun());
    await act(() => hook.current.start(request));
    expect(hook.current.state).toMatchObject({ phase: "error", error: "Guests must be at least 1.", errorField: "guests" });
  });

  it("ignores a malformed error body and falls back to the status", async () => {
    const { result: hook } = renderHook(() => usePlanRun());
    for (const res of [
      new Response("<html>gateway</html>", { status: 502 }),
      Response.json(["not", "an", "object"], { status: 500 }),
      Response.json({ error: 42, field: "password" }, { status: 429 }),
    ]) {
      fetchMock.mockResolvedValueOnce(res);
      await act(() => hook.current.start(request));
      expect(hook.current.state.error).toBe(`The planner returned ${res.status}.`);
      expect(hook.current.state.errorField).toBeNull();
    }
  });

  it("reports a stream that closes before the plan is finished", async () => {
    fetchMock.mockResolvedValueOnce(ndjson(events.slice(0, 3)));
    const { result: hook } = renderHook(() => usePlanRun());
    await act(() => hook.current.start(request));
    expect(hook.current.state.phase).toBe("error");
    expect(hook.current.state.error).toMatch(/connection closed/);
  });

  it("treats a streamed error as already reported", async () => {
    fetchMock.mockResolvedValueOnce(ndjson([...events.slice(0, 2), { type: "error", message: "All models are busy." }]));
    const { result: hook } = renderHook(() => usePlanRun());
    await act(() => hook.current.start(request));
    expect(hook.current.state).toMatchObject({ phase: "error", error: "All models are busy." });
  });

  it("shows a generic message when the request fails without an Error", async () => {
    fetchMock.mockRejectedValueOnce("offline");
    const { result: hook } = renderHook(() => usePlanRun());
    await act(() => hook.current.start(request));
    expect(hook.current.state.error).toBe("Something went wrong. Please try again.");
  });

  it("stops quietly: the request is aborted and no error is shown", async () => {
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_url, init) => {
      signal = init?.signal ?? undefined;
      return new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    });
    const { result: hook } = renderHook(() => usePlanRun());
    let run: Promise<void> | undefined;
    act(() => {
      run = hook.current.start(request);
    });
    await waitFor(() => expect(signal).toBeDefined());
    await act(async () => {
      hook.current.stop();
      await run;
    });
    expect(signal?.aborted).toBe(true);
    expect(hook.current.state).toMatchObject({ phase: "idle", error: "" });
    expect(hook.current.state.log.at(-1)!.title).toBe("Stopped by you.");
  });

  it("aborts the stream when the planner unmounts", async () => {
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_url, init) => {
      signal = init?.signal ?? undefined;
      return new Promise(() => undefined);
    });
    const { result: hook, unmount } = renderHook(() => usePlanRun());
    act(() => {
      void hook.current.start(request);
    });
    await waitFor(() => expect(signal).toBeDefined());
    unmount();
    expect(signal?.aborted).toBe(true);
  });

  it("exposes form errors, clearing and dismissing them", () => {
    const { result: hook } = renderHook(() => usePlanRun());
    act(() => hook.current.fail("Pick a date", "date"));
    expect(hook.current.state).toMatchObject({ error: "Pick a date", errorField: "date" });
    act(() => hook.current.clearField("date"));
    expect(hook.current.state.errorField).toBeNull();
    act(() => hook.current.dismiss());
    expect(hook.current.state.error).toBe("");
  });
});
