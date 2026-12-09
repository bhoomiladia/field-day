import type { Brief, Deliverable, EventInput, Issue, Plan, Risk, Step } from "../types";

export interface ReviewOutput {
  verdicts: { id: string; resolved: boolean; note: string }[];
  issues: Omit<Issue, "id" | "source">[];
  risks: Risk[];
}

/** One implementation per backend (Groq/Gemini model, or the offline rule-based fallback). */
export interface Agents {
  mastermind(input: EventInput, today: string): Promise<Brief>;
  work(step: Step, input: EventInput, brief: Brief, plan: Plan, today: string): Promise<Plan[Deliverable]>;
  /** Fixes every flagged deliverable in one pass; returns only the revised parts. */
  fix(deliverables: Deliverable[], issues: Issue[], input: EventInput, brief: Brief, plan: Plan, today: string): Promise<Partial<Plan>>;
  review(round: number, input: EventInput, brief: Brief, plan: Plan, facts: string[], ruleIssues: Issue[], previous: Issue[], today: string): Promise<ReviewOutput>;
}
