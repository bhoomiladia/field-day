"use client";

// The planner page body: the form, then the live agent room and the checked plan.

import dynamic from "next/dynamic";
import { useEffect, useRef, type ReactNode } from "react";
import type { InputField } from "@/lib/input";
import { AgentRoom } from "./agent-room";
import type { PlanRequest } from "./form";
import { useAgentMode } from "./mode-badge";
import { PlannerForm } from "./planner-form";
import { usePlanRun } from "./use-plan-run";

// The results view (tabs, exports, calendar) is only needed once a plan finishes, so it is split
// out of the first load. Starting a run begins fetching it while the agents work.
const loadResults = () => import("@/components/results/results").then((m) => m.Results);
const Results = dynamic(loadResults);

/** "smooth", unless the user asked for reduced motion. */
function scrollBehavior(): ScrollBehavior {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

/** The planner: form, agent room and results, with focus moved to whatever changed. */
export function Planner({ intro }: { intro: ReactNode }) {
  const mode = useAgentMode();
  const { state, start, stop, fail, clearField, dismiss } = usePlanRun();
  const roomRef = useRef<HTMLElement>(null);
  const roomHeadingRef = useRef<HTMLHeadingElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const running = state.phase === "running";

  // A failed run moves focus to its error message, so it is announced and visible.
  useEffect(() => {
    if (state.phase === "error") errorRef.current?.focus();
  }, [state.phase]);

  function onSubmit(request: PlanRequest) {
    void loadResults(); // warm the results chunk; it is ready long before the plan is
    void start(request);
    // The submit button disables itself, so focus moves to the agent room the user is taken to.
    requestAnimationFrame(() => {
      roomRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
      roomHeadingRef.current?.focus({ preventScroll: true });
    });
  }

  function onInvalid(message: string, field?: InputField) {
    fail(message, field);
    if (field) requestAnimationFrame(() => document.getElementById(field)?.focus());
  }

  function onStop() {
    stop();
    // The Stop button disappears, so focus returns to the (now enabled) submit button.
    requestAnimationFrame(() => submitRef.current?.focus());
  }

  return (
    <>
      <section className="wrap grid gap-12 pt-32 pb-16 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pt-40" aria-label="Plan an event">
        <div>{intro}</div>
        <PlannerForm
          mode={mode}
          running={running}
          error={state.error}
          errorField={state.errorField}
          submitRef={submitRef}
          errorRef={errorRef}
          onSubmit={onSubmit}
          onInvalid={onInvalid}
          onEdit={clearField}
          onExample={dismiss}
          onStop={onStop}
        />
      </section>

      {state.phase !== "idle" && (
        <section ref={roomRef} className="wrap scroll-mt-20 pb-16" aria-label="Agent room and results">
          <AgentRoom log={state.log} active={state.active} activity={state.activity} phase={state.phase} headingRef={roomHeadingRef} />
          {state.result && <Results result={state.result} fixes={state.fixes} />}
        </section>
      )}
    </>
  );
}
