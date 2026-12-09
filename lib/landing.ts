// Copy for the landing page. Every section in components/site only renders these values.
// Agent names, roles and descriptions come from lib/agent-meta.ts, so the landing page and the planner agree.

import { REPO_URL } from "./links";
import { AGENT_NAMES, type AgentName } from "./types";

/** A labelled link in the navbar or footer. */
export interface NavLink {
  label: string;
  href: string;
}

/** The time of day a use-case card's landscape is painted at. */
export type Hour = "dawn" | "morning" | "afternoon" | "dusk";

/** The deterministic checks Examiner runs in code every round (lib/validators.ts), in plain words. */
export const RULE_CHECKS = [
  "Lines + reserve add up to the budget, never over",
  "At least 5% held back as a contingency reserve",
  "No negative or zero budget lines",
  "No two schedule slots overlap",
  "Every slot sits inside the event hours",
  "No task is due after the event",
  "No task is already overdue",
  "Every paid budget line has a task that books it",
];

/** Headline for each agent's row in "How it works"; the role and description come from AGENT_META. */
const FEATURE_TITLES: Record<AgentName, string> = {
  mastermind: "Chair breaks it down",
  workhorse: "Analyst does the work",
  devil: "Examiner tries to break it",
};

export const site = {
  name: "Field Day",

  nav: [
    { label: "How it works", href: "#how" },
    { label: "A real run", href: "#run" },
    { label: "What you get", href: "#product" },
  ] satisfies NavLink[],
  navSecondary: { label: "FAQ", href: "#faq" } satisfies NavLink,

  hero: {
    /** Hero landscape. Swap the file in /public to change it (a transparent sky works best). */
    artImage: "/brand/hero-hills.webp",
    artAlt: "Painted green hills in front of snowy mountains",
    kicker: "Built at PromptWars 2026",
    headline: ["Plans that hold,", "rain or shine."],
    rotatingPrefix: "Plan your",
    rotatingWords: ["college fest", "birthday", "workshop", "wedding", "meetup", "farewell"],
    sub: "Type the event, date, budget and guest count. Three AI agents build a schedule, a budget split and a checklist, and one of them checks every number before you see it.",
    primaryCta: { label: "Open the app", href: "/app" } satisfies NavLink,
    secondaryCta: { label: "How it works", href: "#how" } satisfies NavLink,
  },

  /** The two scrolling ribbons. */
  ribbons: {
    stack: ["Next.js 16", "Groq", "gpt-oss-120b", "TypeScript", "Vitest", "Motion", "WebGL"],
    deliverables: ["Schedule", "Budget split", "Checklist", "Review log", "Calendar export"],
  },

  manifesto:
    "A single AI grades its own homework. Field Day splits the job: one agent plans, one builds, and one exists only to find what's wrong. Nothing ships until the skeptic signs off.",

  /** "How it works" (#how): one row per agent. */
  features: AGENT_NAMES.map((agent) => ({ agent, title: FEATURE_TITLES[agent] })),
  featuresIntro: {
    title: "Three agents. One plan that holds.",
    sub: "A single AI grades its own homework. Field Day splits the job, so one agent's only work is finding what's wrong.",
  },

  /** The recorded run shown in "A real run" (#run), and its numbers. */
  run: {
    caption: "A real run: an 8-year-old's terrace birthday, 35 guests, ₹25,000.",
    statsTitle: "From that birthday run",
  },
  stats: [
    { value: 79, suffix: "", label: "rule checks passed on the final plan" },
    { value: 3, suffix: "", label: "issues caught by Examiner, all fixed" },
    { value: 3, suffix: "", label: "review rounds at most, so it always finishes" },
    { value: 5, suffix: "%", label: "of the budget always held back as a reserve" },
  ],

  ruleChecks: RULE_CHECKS,

  sunrise: {
    title: "Nothing ships until the skeptic signs off.",
    sub: "Examiner checks every draft and sends problems back until the plan holds.",
  },

  /** "What you get" (#product): shown on landscape cards, each painted at a different hour. */
  useCasesTitle: "A plan you can use today",
  useCases: [
    {
      hour: "dawn",
      title: "A run of show you can follow",
      body: "Times that fit your venue hours, no clashing slots, and setup and cleanup counted in.",
    },
    {
      hour: "morning",
      title: "Every rupee has a job",
      body: "Budget lines that add up exactly, with a contingency reserve held back for surprises.",
    },
    {
      hour: "afternoon",
      title: "A checklist with dates",
      body: "Grouped by due date, ticks saved in your browser, and every paid line has a task that books it.",
    },
    {
      hour: "dusk",
      title: "Take it with you",
      body: "Add every slot and task to your calendar, print a clean copy, or copy it as text or JSON.",
    },
  ] satisfies { hour: Hour; title: string; body: string }[],

  faqTitle: "Questions, answered",
  faq: [
    {
      q: "Can I see how the plan was made?",
      a: "Yes. The agent room shows every hand-off live, and the review log lists each issue, its severity, the round that fixed it and a before → after diff.",
    },
    {
      q: "What if the AI model is down?",
      a: "Field Day uses two Groq models with automatic fallback, and offline agents take over if neither answers, so you always get a checked plan.",
    },
    {
      q: "Does the budget really add up?",
      a: "Examiner doesn't trust the model with maths. Rule checks run in code: lines plus reserve equal the budget, nothing is negative and at least 5% is held back.",
    },
    {
      q: "Can I print or share the plan?",
      a: "Print a clean, ink-friendly copy or save it as a PDF, add slots and tasks to your calendar, or copy everything as text or JSON.",
    },
    {
      q: "Do you store my details?",
      a: "There's no sign-up and nothing is saved to a database. Your details go to the model only to make the plan. The server keeps an identical request in memory for 15 minutes so it can be replayed without new model calls, and checklist ticks stay in your browser.",
    },
  ],

  cta: {
    headline: "Plan your event in a minute.",
    sub: "Four details are enough. Watch three agents plan it, check it and fix it.",
    button: { label: "Open the app", href: "/app" } satisfies NavLink,
  },

  footer: {
    links: [
      { label: "Open the app", href: "/app" },
      { label: "How it works", href: "/#how" },
      { label: "A real run", href: "/#run" },
      { label: "FAQ", href: "/#faq" },
      { label: "Source code", href: REPO_URL },
    ] satisfies NavLink[],
    note: "Plans that hold, rain or shine. An AI event planner with a built-in skeptic, built at PromptWars 2026.",
  },
};
