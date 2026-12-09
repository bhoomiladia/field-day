// Shared types for the Field Day planner (server + client). Each closed set of values is declared once
// as a constant list, and its type is derived from that list, so schemas, checks and UI can't drift apart.

export const CURRENCIES = ["INR", "USD", "EUR", "GBP"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** The three agents, in the order they act. */
export const AGENT_NAMES = ["mastermind", "workhorse", "devil"] as const;
export type AgentName = (typeof AGENT_NAMES)[number];

/** The three deliverables, in the order Workhorse builds them (later steps see earlier work). */
export const DELIVERABLES = ["schedule", "budget", "checklist"] as const;
export type Deliverable = (typeof DELIVERABLES)[number];

/** Most to least serious. */
export const SEVERITIES = ["blocker", "major", "minor"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const LIKELIHOODS = ["low", "medium", "high"] as const;
export type Likelihood = (typeof LIKELIHOODS)[number];

export const PROVIDERS = ["groq", "gemini"] as const;
export type Provider = (typeof PROVIDERS)[number];

/** Display names for the model providers. */
export const PROVIDER_LABEL: Record<Provider, string> = { groq: "Groq", gemini: "Gemini" };

/** What the user submits. */
export interface EventInput {
  /** e.g. "College tech fest", "Birthday party". */
  eventType: string;
  /** YYYY-MM-DD. */
  date: string;
  /** Total budget in whole currency units. */
  budget: number;
  guests: number;
  currency: Currency;
  /** Optional constraints: venue, diet, theme… */
  notes?: string;
}

/** Mastermind's breakdown of the job. */
export interface Brief {
  title: string;
  /** One-paragraph read of the event. */
  understanding: string;
  /** HH:MM on the event day. */
  startTime: string;
  /** HH:MM on the event day. */
  endTime: string;
  /** Contingency share Mastermind wants held back. */
  reservePercent: number;
  assumptions: string[];
  steps: Step[];
}

/** One step of Mastermind's plan, assigned to an agent. */
export interface Step {
  /** S1, S2, S3. */
  id: string;
  /** The agent that completes this step (always Workhorse). */
  assignee: AgentName;
  deliverable: Deliverable;
  title: string;
  /** What the assignee must do for this step. */
  instructions: string;
}

export interface ScheduleItem {
  /** HH:MM. */
  start: string;
  /** HH:MM. */
  end: string;
  title: string;
  /** Who runs it: a role, not a real name. */
  owner: string;
  notes: string;
}

export interface BudgetLine {
  category: string;
  amount: number;
  notes: string;
}

export interface Budget {
  lines: BudgetLine[];
  /** Contingency held back; part of the total. */
  reserve: number;
}

export interface ChecklistItem {
  task: string;
  /** YYYY-MM-DD, on or before the event date. */
  due: string;
  /** Matches a budget category, or "Logistics" etc. */
  category: string;
  owner: string;
}

/** The three deliverables together. */
export interface Plan {
  schedule: ScheduleItem[];
  budget: Budget;
  checklist: ChecklistItem[];
}

/** A problem found in the plan, with the fix Workhorse should make. */
export interface Issue {
  id: string;
  deliverable: Deliverable;
  severity: Severity;
  /** "rule" = deterministic check in code; "ai" = Devil's Advocate model critique. */
  source: "rule" | "ai";
  /** Short name, e.g. "budget-total". */
  check: string;
  /** What is wrong. */
  message: string;
  /** What Workhorse should do. */
  fix: string;
}

/** An issue plus what happened to it across review rounds. */
export interface IssueRecord extends Issue {
  /** The round it was raised in. */
  round: number;
  status: "fixed" | "open" | "risk-noted";
  resolvedInRound?: number;
  /** The reviewer's verdict note, or "auto-corrected". */
  note?: string;
}

export interface Risk {
  risk: string;
  likelihood: Likelihood;
  mitigation: string;
}

/** "mixed" = some calls fell back to the rule-based agents. */
export type RunMode = "ai" | "offline" | "mixed";

export interface RunStats {
  rounds: number;
  modelCalls: number;
  ruleChecks: number;
  issuesRaised: number;
  issuesFixed: number;
  ms: number;
  mode: RunMode;
  provider?: Provider;
  model?: string;
}

/** Everything the user gets at the end of a run. */
export interface FinalResult {
  input: EventInput;
  brief: Brief;
  plan: Plan;
  issues: IssueRecord[];
  risks: Risk[];
  stats: RunStats;
}

/** GET /api/plan: whether the agents run on a model, and which one. */
export interface ModeResponse {
  mode: "ai" | "offline";
  provider: Provider | null;
  model: string | null;
}

/** Error body of a rejected POST /api/plan. */
export interface ApiError {
  error: string;
  field?: keyof EventInput;
}

/** One deliverable's data, typed to match `deliverable`, so a switch on it narrows `data`. */
export type DeliverablePart = { [D in Deliverable]: { deliverable: D; data: Plan[D] } }[Deliverable];

/** A before/after change to one deliverable, typed per deliverable like {@link DeliverablePart}. */
export type DeliverableChange = { [D in Deliverable]: { deliverable: D; before: Plan[D]; after: Plan[D] } }[Deliverable];

/** Events streamed from /api/plan as NDJSON, one per line. */
export type AgentEvent =
  | { type: "status"; agent: AgentName; message: string }
  | { type: "brief"; brief: Brief }
  | ({ type: "step"; stepId: string } & DeliverablePart)
  | { type: "review"; round: number; issues: Issue[]; passed: boolean; ruleChecks: number }
  | { type: "sendback"; round: number; deliverables: Deliverable[]; issueIds: string[] }
  | ({ type: "fixed"; round: number } & DeliverableChange)
  | { type: "final"; result: FinalResult }
  | { type: "error"; message: string };
