"use client";

// Shows whether the agents run on a model (and which) or on the offline rule-based fallback.

import { useEffect, useState } from "react";
import { PROVIDER_LABEL, PROVIDERS, type ModeResponse } from "@/lib/types";

/** True for a well-formed GET /api/plan answer: a known mode, a known provider (or none) and a model name (or none). */
function isModeResponse(v: unknown): v is ModeResponse {
  if (typeof v !== "object" || v === null) return false;
  const { mode, provider, model } = v as Record<string, unknown>;
  return (
    (mode === "ai" || mode === "offline") &&
    (provider === null || PROVIDERS.some((p) => p === provider)) &&
    (model === null || typeof model === "string")
  );
}

/** The agents' mode from GET /api/plan, or null until it arrives (or if it can't be read). */
export function useAgentMode(): ModeResponse | null {
  const [mode, setMode] = useState<ModeResponse | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/plan", { signal: ctrl.signal })
      .then((r) => r.json() as Promise<unknown>)
      .then((body) => setMode(isModeResponse(body) ? body : null))
      .catch((err: unknown) => {
        if (!ctrl.signal.aborted) console.warn("[field-day] could not read the agent mode:", err);
      });
    return () => ctrl.abort();
  }, []);
  return mode;
}

/** A chip naming the model the agents run on, or "Offline agents". */
export function ModeBadge({ mode }: { mode: ModeResponse | null }) {
  if (!mode) return null;
  if (mode.mode === "offline" || !mode.provider) {
    return (
      <span className="chip text-amber">
        Offline agents<span className="sr-only">: no model key is configured, so rule-based agents plan the event</span>
      </span>
    );
  }
  const provider = PROVIDER_LABEL[mode.provider];
  return (
    <span className="chip max-w-[60%] text-rise">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rise" aria-hidden />{" "}
      <span className="truncate">
        <span className="sr-only">Agents run on </span>
        {provider} · {mode.model}
      </span>
    </span>
  );
}
