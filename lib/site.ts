// Copy shared by the landing page and the app.


export const AGENTS_COPY = [
  {
    n: "01",
    name: "Chair",
    alias: "Mastermind",
    short: "plans and assigns",
    color: "bg-mastermind",
    body: "Reads your brief, decides realistic event hours and a contingency reserve, states its assumptions, and assigns three concrete steps to Analyst.",
  },
  {
    n: "02",
    name: "Analyst",
    alias: "Workhorse",
    short: "does the work",
    color: "bg-workhorse",
    body: "Builds the run of show, splits the budget to the last rupee, and writes a dated checklist with every booking a budget line pays for.",
  },
  {
    n: "03",
    name: "Examiner",
    alias: "Devil's Advocate",
    short: "checks it and sends it back",
    color: "bg-devil",
    body: "Runs hard checks in code, then an AI review for real-world risks. Anything wrong goes back to Analyst, and the fix is checked again.",
  },
];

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
