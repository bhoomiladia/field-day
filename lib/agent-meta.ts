// The one place the three agents' names, roles and colours are defined.
// Used by the planner (agent room, intro) and the landing page (story, replay).

import type { AgentName } from "./types";

export interface AgentMeta {
  /** The Field Day name shown in the UI. */
  name: string;
  /** The official role from the brief. */
  alias: string;
  /** Avatar letter. */
  letter: string;
  /** One line on what the agent does. */
  role: string;
  /** A few words, for compact lists. */
  short: string;
  /** A paragraph, for the landing page. */
  body: string;
  /** Tailwind text and background colour classes. */
  text: string;
  bg: string;
}

export const AGENT_META: Record<AgentName, AgentMeta> = {
  mastermind: {
    name: "Chair",
    alias: "Mastermind",
    letter: "C",
    role: "Breaks the job into steps and assigns them",
    short: "plans and assigns",
    body: "Reads your brief, decides realistic event hours and a contingency reserve, states its assumptions, and assigns three concrete steps to Analyst.",
    text: "text-mastermind",
    bg: "bg-mastermind",
  },
  workhorse: {
    name: "Analyst",
    alias: "Workhorse",
    letter: "A",
    role: "Builds the schedule, budget and checklist",
    short: "does the work",
    body: "Builds the run of show, splits the budget to the last rupee, and writes a dated checklist with every booking a budget line pays for.",
    text: "text-workhorse",
    bg: "bg-workhorse",
  },
  devil: {
    name: "Examiner",
    alias: "Devil's Advocate",
    letter: "E",
    role: "Checks for mistakes and risks, sends work back",
    short: "checks it and sends it back",
    body: "Runs hard checks in code, then an AI review for real-world risks. Anything wrong goes back to Analyst, and the fix is checked again.",
    text: "text-devil",
    bg: "bg-devil",
  },
};
