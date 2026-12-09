// Types shared by the planner UI: the agent-room log and the run's phase.

import type { AgentName, Deliverable } from "@/lib/types";

/** Where a planning run is. */
export type Phase = "idle" | "running" | "done" | "error";

export const LOG_KINDS = ["status", "brief", "done", "flag", "pass", "sendback", "fixed"] as const;
/** What a log line records: a status update, or one of the milestones of the run. */
export type LogKind = (typeof LOG_KINDS)[number];

/** One line in the agent-room log. */
export interface LogEntry {
  id: number;
  agent: AgentName;
  kind: LogKind;
  title: string;
  detail?: string[];
}

/** One Workhorse fix pass for one deliverable, as before → after lines. */
export interface FixRecord {
  round: number;
  deliverable: Deliverable;
  changes: string[];
}
