// Copy for the landing page. Every section in components/site only renders these values.
import { REPO_URL } from "./links";
import { RULE_CHECKS } from "./site";

export const site = {
  name: "Field Day",
  description: "Three AI agents plan your event. One of them tries to break the plan.",
  /** Preloader with counter + curtain on first visit. Off: it delays the first paint of the hero. */
  showPreloader: false,

  nav: [
    { label: "How it works", href: "#how" },
    { label: "A real run", href: "#run" },
    { label: "What you get", href: "#product" },
  ],
  navSecondary: { label: "FAQ", href: "#faq" },

  hero: {
    /** Hero landscape. Swap the file in /public to change it (transparent sky works best) */
    artImage: "/brand/hero-hills.webp",
    kicker: "Built at PromptWars 2026",
    headline: ["Plans that hold,", "rain or shine."],
    rotatingPrefix: "Plan your",
    rotatingWords: ["college fest", "birthday", "workshop", "wedding", "meetup", "farewell"],
    sub: "Type the event, date, budget and guest count. Three AI agents build a schedule, a budget split and a checklist, and one of them checks every number before you see it.",
    primaryCta: { label: "Open the app", href: "/app" },
    secondaryCta: { label: "How it works", href: "#how" },
  },

  /** Shown in the first scrolling ribbon */
  marquee: ["Next.js 16", "Groq", "gpt-oss-120b", "TypeScript", "Vitest", "Motion", "WebGL"],

  manifesto:
    "A single AI grades its own homework. Field Day splits the job: one agent plans, one builds, and one exists only to find what's wrong. Nothing ships until the skeptic signs off.",

  /** "How it works" (#how): the three agents */
  features: [
    { title: "Chair breaks it down", role: "Mastermind", body: "Reads your brief, sets realistic event hours and a 5–15% reserve, states its assumptions and hands Analyst three clear steps." },
    { title: "Analyst does the work", role: "Workhorse", body: "Builds the run of show, splits the budget to the last rupee and writes a dated checklist. Then fixes whatever comes back." },
    { title: "Examiner tries to break it", role: "Devil's Advocate", body: "Runs hard rule checks in code and an AI risk review, and sends anything wrong back with exact fix instructions." },
  ],

  /** Numbers from the real run shown in "A real run" */
  stats: [
    { value: 79, suffix: "", label: "rule checks passed on the final plan" },
    { value: 3, suffix: "", label: "issues caught by Examiner, all fixed" },
    { value: 3, suffix: "", label: "review rounds at most, so it always finishes" },
    { value: 5, suffix: "%", label: "of the budget always held back as a reserve" },
  ],

  ruleChecks: RULE_CHECKS,

  /** "What you get" (#product): shown on landscape cards */
  useCases: [
    { title: "A run of show you can follow", body: "Times that fit your venue hours, no clashing slots, and setup and cleanup counted in." },
    { title: "Every rupee has a job", body: "Budget lines that add up exactly, with a contingency reserve held back for surprises." },
    { title: "A checklist with dates", body: "Grouped by due date, ticks saved in your browser, and every paid line has a task that books it." },
    { title: "Take it with you", body: "Add every slot and task to your calendar, print a clean copy, or copy it as text or JSON." },
  ],

  faq: [
    { q: "Can I see how the plan was made?", a: "Yes. The agent room shows every hand-off live, and the review log lists each issue, its severity, the round that fixed it and a before → after diff." },
    { q: "What if the AI model is down?", a: "Field Day uses two Groq models with automatic fallback, and offline agents take over if neither answers, so you always get a checked plan." },
    { q: "Does the budget really add up?", a: "Examiner doesn't trust the model with maths. Rule checks run in code: lines plus reserve equal the budget, nothing is negative and at least 5% is held back." },
    { q: "Can I print or share the plan?", a: "Print a clean, ink-friendly copy or save it as a PDF, add slots and tasks to your calendar, or copy everything as text or JSON." },
    { q: "Do you store my details?", a: "No. There's no sign-up and Field Day stores nothing on its server. Your details go to the model only to make the plan." },
  ],

  cta: {
    headline: "Plan your event in a minute.",
    sub: "Four details are enough. Watch three agents plan it, check it and fix it.",
    button: { label: "Open the app", href: "/app" },
  },

  footer: {
    links: [
      { label: "Open the app", href: "/app" },
      { label: "How it works", href: "/#how" },
      { label: "A real run", href: "/#run" },
      { label: "FAQ", href: "/#faq" },
      { label: "Source code", href: REPO_URL },
    ],
    note: "Plans that hold, rain or shine. An AI event planner with a built-in skeptic, built at PromptWars 2026.",
  },
};
