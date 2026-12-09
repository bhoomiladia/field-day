import { DEVIL_SCHEMA, DEVIL_SYSTEM, reviewPrompt } from "@/prompts/devils-advocate";
import { MASTERMIND_SCHEMA, MASTERMIND_SYSTEM, mastermindPrompt } from "@/prompts/mastermind";
import { WORKHORSE_SCHEMAS, WORKHORSE_SYSTEM, fixPrompt, fixSchema, workPrompt } from "@/prompts/workhorse";
import { generateJSON } from "../llm";
import type { Brief, Budget, ChecklistItem, Deliverable, Plan, ScheduleItem } from "../types";
import { normalizeBudget, normalizeChecklist, normalizeSchedule } from "../validators";
import type { Agents, ReviewOutput } from "./types";

/** Output caps per deliverable: enough for the JSON plus brief reasoning, small enough to fit per-minute limits. */
const OUTPUT_CAP: Record<Deliverable, number> = { schedule: 1400, budget: 1000, checklist: 1800 };

function unwrap(deliverable: Deliverable, raw: unknown): Plan[Deliverable] {
  const r = (raw ?? {}) as { items?: unknown[] };
  if (deliverable === "schedule") return normalizeSchedule((r.items ?? []) as ScheduleItem[]);
  if (deliverable === "checklist") return normalizeChecklist((r.items ?? []) as ChecklistItem[]);
  return normalizeBudget(raw as Budget);
}

export const llmAgents: Agents = {
  async mastermind(input, today) {
    return generateJSON<Brief>({
      system: MASTERMIND_SYSTEM,
      prompt: mastermindPrompt(input, today),
      schema: MASTERMIND_SCHEMA,
      temperature: 0.6,
      maxTokens: 1200,
    });
  },

  async work(step, input, brief, plan, today) {
    const raw = await generateJSON<unknown>({
      system: WORKHORSE_SYSTEM,
      prompt: workPrompt(step, input, brief, plan, today),
      schema: WORKHORSE_SCHEMAS[step.deliverable],
      temperature: 0.4,
      maxTokens: OUTPUT_CAP[step.deliverable],
    });
    return unwrap(step.deliverable, raw);
  },

  async fix(deliverables, issues, input, brief, plan, today) {
    const raw = await generateJSON<Record<string, unknown>>({
      system: WORKHORSE_SYSTEM,
      prompt: fixPrompt(deliverables, issues, input, brief, plan, today),
      schema: fixSchema(deliverables),
      temperature: 0.2,
      maxTokens: 400 + deliverables.reduce((n, d) => n + OUTPUT_CAP[d], 0),
    });
    const out: Partial<Plan> = {};
    for (const d of deliverables) {
      const part = raw?.[d];
      if (!part) continue;
      // Schedule and checklist come back as plain arrays here; unwrap() expects { items }.
      const value = d === "budget" ? unwrap(d, part) : unwrap(d, { items: part });
      Object.assign(out, { [d]: value });
    }
    return out;
  },

  async review(round, input, brief, plan, facts, ruleIssues, previous, today) {
    const raw = await generateJSON<ReviewOutput>({
      system: DEVIL_SYSTEM,
      prompt: reviewPrompt(round, input, brief, plan, facts, ruleIssues, previous, today),
      schema: DEVIL_SCHEMA,
      temperature: 0.3,
      maxTokens: 1500,
    });
    return {
      verdicts: Array.isArray(raw?.verdicts) ? raw.verdicts : [],
      issues: (Array.isArray(raw?.issues) ? raw.issues : []).slice(0, 5),
      risks: (Array.isArray(raw?.risks) ? raw.risks : []).slice(0, 4),
    };
  },
};
