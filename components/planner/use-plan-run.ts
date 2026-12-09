"use client";

// The state of one planning run, as a pure reducer (testable on its own) and a hook that streams
// POST /api/plan into it.

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { InputField } from "@/lib/input";
import type { AgentEvent, AgentName, ApiError, Currency, FinalResult } from "@/lib/types";
import { logEntryFor, readNdjson } from "./events";
import type { PlanRequest } from "./form";
import type { FixRecord, LogEntry, Phase } from "./types";

export interface RunState {
  phase: Phase;
  log: LogEntry[];
  /** The agent working right now. */
  active: AgentName | null;
  /** Each agent's latest status line. */
  activity: Partial<Record<AgentName, string>>;
  fixes: FixRecord[];
  result: FinalResult | null;
  error: string;
  /** The field the error is about, so it can be marked invalid and focused. */
  errorField: InputField | null;
  nextId: number;
}

export type RunAction =
  | { type: "start" }
  | { type: "event"; event: AgentEvent; currency: Currency }
  | { type: "fail"; message: string; field?: InputField | null }
  | { type: "stop" }
  | { type: "clear-field"; field: InputField }
  | { type: "dismiss" };

export const INITIAL_RUN: RunState = {
  phase: "idle",
  log: [],
  active: null,
  activity: {},
  fixes: [],
  result: null,
  error: "",
  errorField: null,
  nextId: 1,
};

/** Appends a log line with the next id. */
function append(state: RunState, entry: Omit<LogEntry, "id">): RunState {
  return { ...state, log: [...state.log, { ...entry, id: state.nextId }], nextId: state.nextId + 1 };
}

/** Applies one streamed event: the log line, plus the status, fix or final result it carries. */
function applyEvent(state: RunState, event: AgentEvent, currency: Currency): RunState {
  if (event.type === "error") return { ...state, phase: "error", active: null, error: event.message };
  const entry = logEntryFor(event, currency);
  let next = state;
  if (event.type === "status") {
    next = { ...state, active: event.agent, activity: { ...state.activity, [event.agent]: event.message } };
  } else if (event.type === "fixed") {
    next = { ...state, fixes: [...state.fixes, { round: event.round, deliverable: event.deliverable, changes: entry?.detail ?? [] }] };
  } else if (event.type === "final") {
    next = { ...state, result: event.result, active: null, phase: "done" };
  }
  return entry ? append(next, entry) : next;
}

/** The run's state after one action. Pure. */
export function runReducer(state: RunState, action: RunAction): RunState {
  switch (action.type) {
    case "start":
      return { ...INITIAL_RUN, phase: "running", active: "mastermind", nextId: state.nextId };
    case "event":
      return applyEvent(state, action.event, action.currency);
    case "fail":
      return {
        ...state,
        phase: state.phase === "running" ? "error" : state.phase,
        active: null,
        error: action.message,
        errorField: action.field ?? null,
      };
    case "stop":
      return append(
        { ...state, active: null, phase: state.result ? "done" : "idle" },
        { agent: "mastermind", kind: "status", title: "Stopped by you." },
      );
    case "clear-field":
      return state.errorField === action.field ? { ...state, errorField: null } : state;
    case "dismiss":
      return { ...state, error: "", errorField: null };
  }
}

const INPUT_FIELDS: readonly InputField[] = ["eventType", "date", "budget", "guests", "currency", "notes"];
const isInputField = (v: unknown): v is InputField => INPUT_FIELDS.some((f) => f === v);

/** Reads a rejected request's error body: its message and field, when they are well-formed. */
async function apiError(res: Response): Promise<Partial<ApiError>> {
  try {
    const body: unknown = await res.json();
    if (typeof body !== "object" || body === null) return {};
    const { error, field } = body as Record<string, unknown>;
    return { error: typeof error === "string" ? error : undefined, field: isInputField(field) ? field : undefined };
  } catch {
    return {};
  }
}

/** Streams POST /api/plan into the reducer. Returns how the stream ended. */
async function streamPlan(request: PlanRequest, signal: AbortSignal, dispatch: (a: RunAction) => void): Promise<"done" | "reported"> {
  const res = await fetch("/api/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!res.ok || !res.body) {
    const body = await apiError(res);
    dispatch({ type: "fail", message: body.error ?? `The planner returned ${res.status}.`, field: body.field });
    return "reported";
  }
  let reported = false;
  const finished = await readNdjson(res.body, (event) => {
    if (event.type === "error") reported = true;
    dispatch({ type: "event", event, currency: request.currency });
  });
  if (finished || reported) return reported ? "reported" : "done";
  throw new Error("The connection closed before the plan was finished. Please try again.");
}

/** A planning run: its state, and actions to start it, stop it and report form errors. */
export function usePlanRun() {
  const [state, dispatch] = useReducer(runReducer, INITIAL_RUN);
  const abortRef = useRef<AbortController | null>(null);

  // Stop streaming if the planner unmounts mid-run.
  useEffect(() => () => abortRef.current?.abort(), []);

  const start = useCallback(async (request: PlanRequest) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    dispatch({ type: "start" });
    try {
      await streamPlan(request, ctrl.signal, dispatch);
    } catch (err) {
      if (ctrl.signal.aborted) return;
      dispatch({ type: "fail", message: err instanceof Error ? err.message : "Something went wrong. Please try again." });
    }
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    dispatch({ type: "stop" });
  }, []);

  const fail = useCallback((message: string, field?: InputField) => dispatch({ type: "fail", message, field }), []);
  const clearField = useCallback((field: InputField) => dispatch({ type: "clear-field", field }), []);
  const dismiss = useCallback(() => dispatch({ type: "dismiss" }), []);

  return { state, start, stop, fail, clearField, dismiss };
}
