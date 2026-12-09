// Shared types for the Field Day planner (server + client).

export type Currency = "INR" | "USD" | "EUR" | "GBP";

export interface EventInput {
  eventType: string; // e.g. "College tech fest", "Birthday party"
  date: string; // YYYY-MM-DD
  budget: number; // total budget, whole currency units
  guests: number;
  currency: Currency;
  notes?: string; // optional constraints: venue, diet, theme...
}

export type AgentName = "mastermind" | "workhorse" | "devil";
export type Deliverable = "schedule" | "budget" | "checklist";

/** Mastermind's breakdown of the job. */
export interface Brief {
  title: string;
  understanding: string; // one-paragraph read of the event
  startTime: string; // HH:MM on the event day
  endTime: string; // HH:MM on the event day
  reservePercent: number; // contingency share Mastermind wants held back
  assumptions: string[];
  steps: Step[];
}

export interface Step {
  id: string; // S1, S2, S3
  deliverable: Deliverable;
  title: string;
  instructions: string; // what Workhorse must do for this step
}

export interface ScheduleItem {
  start: string; // HH:MM
  end: string; // HH:MM
  title: string;
  owner: string; // who runs it (role, not a real name)
  notes: string;
}

export interface BudgetLine {
  category: string;
  amount: number;
  notes: string;
}

export interface Budget {
  lines: BudgetLine[];
  reserve: number; // contingency held back, part of the total
}

export interface ChecklistItem {
  task: string;
  due: string; // YYYY-MM-DD, on or before the event date
  category: string; // matches a budget category or "Logistics" etc.
  owner: string;
}

export interface Plan {
  schedule: ScheduleItem[];
  budget: Budget;
  checklist: ChecklistItem[];
}

export type Severity = "blocker" | "major" | "minor";

export interface Issue {
  id: string;
  deliverable: Deliverable;
  severity: Severity;
  source: "rule" | "ai"; // rule = deterministic check in code, ai = Devil's Advocate model critique
  check: string; // short name, e.g. "budget-total"
  message: string; // what is wrong
  fix: string; // what Workhorse should do
}

/** An issue plus what happened to it across review rounds. */
export interface IssueRecord extends Issue {
  round: number; // round it was raised in
  status: "fixed" | "open" | "risk-noted";
  resolvedInRound?: number;
  note?: string; // reviewer's verdict note, or "auto-corrected"
}

export interface Risk {
  risk: string;
  likelihood: "low" | "medium" | "high";
  mitigation: string;
}

export interface RunStats {
  rounds: number;
  modelCalls: number;
  ruleChecks: number;
  issuesRaised: number;
  issuesFixed: number;
  ms: number;
  mode: "ai" | "offline" | "mixed"; // mixed = some calls fell back to the rule-based agents
  provider?: "groq" | "gemini";
  model?: string;
}

export interface FinalResult {
  input: EventInput;
  brief: Brief;
  plan: Plan;
  issues: IssueRecord[];
  risks: Risk[];
  stats: RunStats;
}

/** Events streamed from /api/plan as NDJSON, one per line. */
export type AgentEvent =
  | { type: "status"; agent: AgentName; message: string }
  | { type: "brief"; brief: Brief }
  | { type: "step"; stepId: string; deliverable: Deliverable; data: Plan[Deliverable] }
  | { type: "review"; round: number; issues: Issue[]; passed: boolean; ruleChecks: number }
  | { type: "sendback"; round: number; deliverables: Deliverable[]; issueIds: string[] }
  | { type: "fixed"; round: number; deliverable: Deliverable; before: Plan[Deliverable]; after: Plan[Deliverable] }
  | { type: "final"; result: FinalResult }
  | { type: "error"; message: string };
