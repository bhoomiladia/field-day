import type { Brief, Deliverable, DeliverablePart, EventInput, Issue, Plan, Risk, Step } from "../types";

/** What every agent call knows: the user's event, today's date, and a signal that aborts the call. */
export interface RunContext {
  input: EventInput;
  /** YYYY-MM-DD in the user's time zone. */
  today: string;
  signal?: AbortSignal;
}

/** A run context once Mastermind has written the brief and Workhorse has (part of) a plan. */
export interface PlanContext extends RunContext {
  brief: Brief;
  plan: Plan;
}

/** What Devil's Advocate sends back to Workhorse in one round. */
export interface FixRequest {
  deliverables: Deliverable[];
  issues: Issue[];
}

/** What Devil's Advocate is given for one review round. */
export interface ReviewRequest {
  round: number;
  /** Numbers computed by the rule checks, so the model never does the maths. */
  facts: string[];
  /** Issues the rule checks already found (the model must not repeat them). */
  ruleIssues: Issue[];
  /** Open AI issues from earlier rounds, to verify. */
  previous: Issue[];
}

/** Devil's Advocate's answer: verdicts on earlier issues, new issues, and remaining real-world risks. */
export interface ReviewOutput {
  verdicts: { id: string; resolved: boolean; note: string }[];
  issues: Omit<Issue, "id" | "source">[];
  risks: Risk[];
}

/** The three agents. One implementation per backend: the model, or the offline rule-based fallback. */
export interface Agents {
  /** Mastermind: reads the event and writes the brief, with one step per deliverable. */
  mastermind(ctx: RunContext): Promise<Brief>;
  /** Workhorse: completes one assigned step. */
  work(step: Step, ctx: PlanContext): Promise<DeliverablePart>;
  /** Workhorse: fixes every deliverable that was sent back, in one pass; returns only the revised parts. */
  fix(request: FixRequest, ctx: PlanContext): Promise<Partial<Plan>>;
  /** Devil's Advocate: verifies earlier issues, raises new ones, and lists risks. */
  review(request: ReviewRequest, ctx: PlanContext): Promise<ReviewOutput>;
}
