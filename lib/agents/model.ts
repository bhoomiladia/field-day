// The three agents backed by a model (Groq or Gemini). Every reply goes through lib/normalize.ts,
// so a malformed answer can never reach the plan; gaps in Mastermind's brief are filled by the
// rule-based brief.

import "server-only";
import { DEVIL_SCHEMA, DEVIL_SYSTEM, reviewPrompt } from "@/prompts/devils-advocate";
import { MASTERMIND_SCHEMA, MASTERMIND_SYSTEM, mastermindPrompt } from "@/prompts/mastermind";
import { WORKHORSE_SCHEMAS, WORKHORSE_SYSTEM, fixPrompt, fixSchema, workPrompt } from "@/prompts/workhorse";
import { normalizeBrief, normalizeBudget, normalizeChecklist, normalizeReview, normalizeSchedule } from "../normalize";
import { withPart } from "../plan";
import { generateJSON } from "../providers";
import type { Deliverable, DeliverablePart, Plan } from "../types";
import { offlineAgents } from "./offline";
import type { Agents } from "./types";

/** Output caps per deliverable: enough for the JSON plus brief reasoning, small enough to fit per-minute limits. */
const OUTPUT_CAP: Record<Deliverable, number> = { schedule: 1400, budget: 1000, checklist: 1800 };
const MASTERMIND_CAP = 1200;
const REVIEW_CAP = 1500;
/** Extra output room for a fix pass, on top of the caps of the deliverables being fixed. */
const FIX_OVERHEAD = 400;

/** Lower temperature where precision matters more than ideas. */
const TEMPERATURE = { plan: 0.6, work: 0.4, review: 0.3, fix: 0.2 } as const;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** A deliverable from model output. Schedule and checklist arrive as lists, the budget as an object. */
function toPart(deliverable: Deliverable, raw: unknown): DeliverablePart {
  switch (deliverable) {
    case "schedule":
      return { deliverable, data: normalizeSchedule(raw) };
    case "budget":
      return { deliverable, data: normalizeBudget(raw) };
    case "checklist":
      return { deliverable, data: normalizeChecklist(raw) };
  }
}

/** The `items` list a single-step reply wraps schedule and checklist in. */
const itemsOf = (raw: unknown): unknown => (isRecord(raw) ? raw.items : undefined);

export const modelAgents: Agents = {
  async mastermind(ctx) {
    const raw = await generateJSON({
      system: MASTERMIND_SYSTEM,
      prompt: mastermindPrompt(ctx),
      schema: MASTERMIND_SCHEMA,
      temperature: TEMPERATURE.plan,
      maxTokens: MASTERMIND_CAP,
      signal: ctx.signal,
    });
    return normalizeBrief(raw, await offlineAgents.mastermind(ctx));
  },

  async work(step, ctx) {
    const raw = await generateJSON({
      system: WORKHORSE_SYSTEM,
      prompt: workPrompt(step, ctx),
      schema: WORKHORSE_SCHEMAS[step.deliverable],
      temperature: TEMPERATURE.work,
      maxTokens: OUTPUT_CAP[step.deliverable],
      signal: ctx.signal,
    });
    return toPart(step.deliverable, step.deliverable === "budget" ? raw : itemsOf(raw));
  },

  async fix(request, ctx) {
    const raw = await generateJSON({
      system: WORKHORSE_SYSTEM,
      prompt: fixPrompt(request, ctx),
      schema: fixSchema(request.deliverables),
      temperature: TEMPERATURE.fix,
      maxTokens: FIX_OVERHEAD + request.deliverables.reduce((n, d) => n + OUTPUT_CAP[d], 0),
      signal: ctx.signal,
    });
    let revised: Partial<Plan> = {};
    for (const d of request.deliverables) {
      const value = isRecord(raw) ? raw[d] : undefined;
      if (value !== undefined && value !== null) revised = withPart(revised, toPart(d, value));
    }
    return revised;
  },

  async review(request, ctx) {
    const raw = await generateJSON({
      system: DEVIL_SYSTEM,
      prompt: reviewPrompt(request, ctx),
      schema: DEVIL_SCHEMA,
      temperature: TEMPERATURE.review,
      maxTokens: REVIEW_CAP,
      signal: ctx.signal,
    });
    return normalizeReview(raw);
  },
};
