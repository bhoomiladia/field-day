# Field Day: an AI event planner with a built-in skeptic

> Three AI agents plan your college fest, workshop, birthday or wedding. One plans, one builds, and one tries to break the plan. **Plans that hold, rain or shine**: the work goes back and forth until the schedule, budget split and checklist actually hold up.

<p>
  <a href="https://field-day-ochre.vercel.app/"><img alt="Live on Vercel" src="https://img.shields.io/badge/live-field--day--ochre.vercel.app-111?logo=vercel&logoColor=white"></a>
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
  <img alt="Groq gpt-oss-120b" src="https://img.shields.io/badge/Groq-gpt--oss--120b-F55036">
  <img alt="98 tests passing" src="https://img.shields.io/badge/tests-98%20passing-2ea44f?logo=vitest&logoColor=white">
  <img alt="Built at PromptWars 2026" src="https://img.shields.io/badge/PromptWars-9%20Dec%202026-6f42c1">
</p>

**🔗 Live app: [field-day-ochre.vercel.app](https://field-day-ochre.vercel.app/)** · **▶️ Planner: [/app](https://field-day-ochre.vercel.app/app)** · **💻 Code: [github.com/bhoomiladia/field-day](https://github.com/bhoomiladia/field-day)** · **📝 Prompt log:** [PROMPTS.md](PROMPTS.md) · **🤖 Agent prompts:** [`prompts/`](prompts/) · **🎬 Demo film plan:** [`docs/demo/`](docs/demo/)

![Field Day landing page: painted hills, a rising sun and clouds, with "Plans that hold, rain or shine."](docs/screenshots/landing.jpg)

---

## Contents

[For reviewers](#for-reviewers) · [The challenge](#the-challenge) · [Meet the agents](#meet-the-agents) · [Try it in 60 seconds](#try-it-in-60-seconds) · [How it works](#how-it-works) · [Requirement coverage](#requirement-coverage) · [What makes it different](#what-makes-it-different) · [A real run](#a-real-run) · [Quality and safety](#quality-safety-and-accessibility) · [How it was built](#how-it-was-built-with-ai) · [Run it locally](#run-it-locally)

## For reviewers

Where to find the evidence for each judging criterion.

| Criterion | What to look at | Where |
| --- | --- | --- |
| **Creativity & innovation** | The skeptic doesn't trust the model with maths: rule checks run in code and Examiner gets the results as facts. Named agents with a visible, traceable back-and-forth | [What makes it different](#what-makes-it-different) · [`lib/validators.ts`](lib/validators.ts) |
| **Problem-solving** | A review loop that is guaranteed to end (at most 3 reviews, shrinking scope each round), budget and checklist guards after every fix, a safety repair, model fallback and offline agents | [Why the loop converges](#why-the-loop-converges) · [`lib/orchestrator.ts`](lib/orchestrator.ts) |
| **Output quality** | Every plan adds up to the rupee, keeps a reserve of at least 5% and has no clashing slots. It exports to calendar, PDF, text or JSON | [Live app](https://field-day-ochre.vercel.app/app) · [A real run](#a-real-run) |
| **Prompt clarity** | Every build step as a structured prompt (Goal / Requirements / Done when) plus the in-app prompts with the techniques used | [PROMPTS.md](PROMPTS.md) · [`prompts/`](prompts/) |
| **Accuracy & relevance** | Each line of the brief mapped to a feature, with links to the code | [Requirement coverage](#requirement-coverage) |
| **Presentation** | Screenshots, three Mermaid diagrams, a demo film plan and a disclosure of what was built before the event | This README · [`docs/demo/`](docs/demo/) |

## The challenge

Organising an event means fixing a schedule, splitting a limited budget and tracking dozens of small tasks. Mistakes like overspending, clashing timings or forgotten bookings show up too late, usually on the day. A single AI can draft a plan in seconds, but it grades its own homework.

**The brief:** build and deploy an AI event planner. The user enters the **event type, date, budget and number of guests**. Three agents work as a team to produce a **schedule, budget split and checklist**: Mastermind breaks the task into steps and assigns them, Workhorse completes each step, and Devil's Advocate checks for mistakes and risks and sends work back to be fixed. The plan must be practical, checked and ready to use.

## Meet the agents

In Field Day the three roles have names. The app always shows the official role next to the name.

| | Agent | Official role | What it does |
| :-: | --- | --- | --- |
| 🔵 | **Chair** | Mastermind | Reads the brief, sets realistic event hours and a 5–15% contingency reserve, states its assumptions, and assigns three event-specific steps |
| 🟢 | **Analyst** | Workhorse | Builds the schedule, then the budget split, then the checklist (each step sees the earlier work), and fixes whatever comes back |
| 🔴 | **Examiner** | Devil's Advocate | Runs rule checks in code on every draft, adds an AI risk review, and sends flagged work back with exact fix instructions until it can sign off |

## Try it in 60 seconds

1. Open **[field-day-ochre.vercel.app](https://field-day-ochre.vercel.app/)** and press **Open the app** (or go straight to [/app](https://field-day-ochre.vercel.app/app)). To run it yourself, see [Run it locally](#run-it-locally).
2. Click an example such as **College tech fest**, or type your own event, then press **Plan my event**.
3. Watch the **agent room**: Chair assigns, Analyst delivers, Examiner flags problems and sends them back, Analyst fixes them.
4. When it signs off, open the **Review log** tab to see every issue, which round fixed it and the before → after change. Then press **Add to calendar**.

| Plan | Watch | Use |
| --- | --- | --- |
| ![Planner form](docs/screenshots/planner.jpg) | ![Agent room](docs/screenshots/agent-room.jpg) | ![Checked plan with exports](docs/screenshots/results.jpg) |

## How it works

### Architecture

```mermaid
flowchart TB
  subgraph browser["Browser"]
    form["Event form<br/>type · date · budget · guests"]
    room["Live agent room"]
    results["Checked plan<br/>schedule · budget · checklist · review log · risks"]
  end

  subgraph server["Next.js route handler: POST /api/plan"]
    guard["Validate input<br/>rate limit · prompt-injection guard"]
    orch["Orchestrator<br/>async generator, streams every hand-off"]
  end

  subgraph agents["The three agents"]
    chair["Chair · Mastermind"]
    analyst["Analyst · Workhorse"]
    examiner["Examiner · Devil's Advocate"]
  end

  rules["Rule checks in code<br/>budget maths · reserve · clashes · hours · dates · coverage"]
  hold["Budget + checklist guards, safety repair<br/>hard limits never break"]
  groq[("Groq<br/>gpt-oss-120b → gpt-oss-20b")]
  offline["Offline rule-based agents<br/>if the model is unavailable"]

  form -->|JSON| guard --> orch
  orch --> chair --> analyst --> examiner
  examiner --> rules
  examiner -->|send back| analyst
  orch --> hold
  chair & analyst & examiner -.-> groq
  groq -.->|unavailable| offline
  orch ==>|NDJSON event stream| room
  orch ==> results
```

### One plan, hand-off by hand-off

```mermaid
sequenceDiagram
  autonumber
  actor You
  participant C as Chair (Mastermind)
  participant A as Analyst (Workhorse)
  participant E as Examiner (Devil's Advocate)
  participant R as Rule checks (code)

  You->>C: event type, date, budget, guests, notes
  C->>A: brief: hours, reserve, assumptions + steps S1, S2, S3
  A->>A: S1 schedule → S2 budget → S3 checklist
  loop up to 3 reviews
    A->>E: draft plan
    E->>R: run every rule check
    R-->>E: rule issues + computed facts (totals, per-guest, clashes)
    E->>E: AI risk review + verdicts on earlier issues
    alt something to fix
      E->>A: send back with exact fix instructions
      A->>A: one fix pass for all flagged sections, then the budget and checklist guards
    else clean
      E-->>You: sign off
    end
  end
  Note over E,You: If hard failures remain after round 3, a deterministic safety repair fixes them before you see the plan
```

### Why the loop converges

```mermaid
stateDiagram-v2
  direction LR
  [*] --> R1
  R1 --> F1: issues
  F1 --> R2
  R2 --> F2: serious issues
  F2 --> R3
  R3 --> Repair: hard failures left
  R1 --> Done: clean
  R2 --> Done: clean
  R3 --> Done: clean
  Repair --> Done
  Done --> [*]

  R1: Review 1 · every issue goes back, minor included
  F1: Fix pass 1
  R2: Review 2 · verify fixes, at most 2 new serious issues
  F2: Fix pass 2
  R3: Review 3 · final verification
  Repair: Safety repair
  Done: Signed off
```

The first review sends everything back. Later reviews mainly verify earlier fixes, may add at most two new blocker/major issues, and code drops repeats. So the reviewer can't nit-pick forever, and every issue ends as **fixed in round N** or **noted as a risk**.

## Requirement coverage

| Requirement | How Field Day handles it | Where to see it |
| --- | --- | --- |
| User enters event type, date, budget, guests | Form with four examples, currency and optional notes. Past dates, zero guests and bad budgets are rejected on the client **and** the server | `/app` form · [`lib/input.ts`](lib/input.ts) `validateInput` |
| Mastermind breaks the task into steps and assigns them | **Chair** sets event hours (setup and cleanup included), a 5–15% reserve and up to 5 assumptions, then writes three event-specific steps | Agent room → "assigned" · [`prompts/mastermind.ts`](prompts/mastermind.ts) |
| Workhorse completes each step | **Analyst** runs S1 → S2 → S3 in order; each step sees the earlier work, so every paid budget line gets a booking task | Agent room → "delivered" · [`prompts/workhorse.ts`](prompts/workhorse.ts) |
| Devil's Advocate checks mistakes and risks | **Examiner** runs dozens of **deterministic checks in code** per review (76–104 in our test runs) plus an **AI risk review** (realistic costs, missing essentials, safety, weather, lead times) | Review log tab · [`lib/validators.ts`](lib/validators.ts) · [`prompts/devils-advocate.ts`](prompts/devils-advocate.ts) |
| …and sends work back to be fixed | Flagged sections go back with exact instructions; every fix is re-checked by code and verified by the reviewer, for up to 3 reviews | Agent room → "sent back" / "fixed" · [`lib/orchestrator.ts`](lib/orchestrator.ts) |
| Schedule, budget split, checklist | Timeline, a budget bar and table that add up to the rupee, and a checklist grouped by due date | Results tabs · [`components/Results.tsx`](components/Results.tsx) |
| Practical, checked, ready to use | No hard rule failures in a finished plan. Export to calendar (.ics), print/PDF, copy as text, download JSON, tick tasks off (saved in your browser) | Results → action buttons · [`lib/export.ts`](lib/export.ts) |
| Deployed | Next.js on Vercel, Groq key held on the server only | [field-day-ochre.vercel.app](https://field-day-ochre.vercel.app/) · [source](https://github.com/bhoomiladia/field-day) |

## What makes it different

- **The skeptic doesn't trust the model with maths.** Totals, the reserve, clashing slots, event hours and impossible dates are checked in plain code on every draft. Examiner gets those numbers as FACTS and is asked only for what code can't judge.
- **Real back-and-forth, not one big prompt.** Rule issues are re-verified by code, AI issues by the reviewer's own verdicts. You can trace every issue from "flagged" to "fixed in round N".
- **Hard limits always hold.** A fix can move money between lines but can never drop the 5% reserve or go over the total: a budget guard runs after every fix. A fix can reword or add tasks but can't quietly drop one nobody flagged: a checklist guard puts it back. A safety repair runs before anything reaches you.
- **It never leaves you with nothing.** Two Groq models with token-aware routing between them (rate limits are per model), automatic fallback, and offline rule-based agents if the model API is down. The UI always says which one ran.
- **Everything is visible.** A live log of every hand-off, the severity and source of each issue (rule check or AI review), and before → after diffs of every fix.

## A real run

**On a live deployment:** an 8-year-old's terrace birthday, 35 guests, ₹25,000.

| | Result |
| --- | --- |
| Issues caught / fixed | **5 / 5**, all fixed in round 2 |
| Rule checks run in code | **237** |
| Review rounds | **2** (signed off when every rule check and the risk review came back clean) |
| Model calls · time | **7** · **19.8 s** (Groq `gpt-oss-120b`) |
| Budget guard | The fix left ₹2,000 unallocated, so the guard put it into the reserve: lines + reserve = exactly ₹25,000 |

What Examiner caught, and what Analyst changed:

| Examiner flagged | Analyst fixed (before → after) |
| --- | --- |
| **Major** · food at ₹11,250 (45%) leaves little room beyond the reserve | Catering ₹11,250 → ₹9,000 (₹257 per guest) |
| Minor · the decorations line is below the ₹5,250 estimate for rentals | Decorations and rentals ₹5,000 → ₹5,250 |
| Minor · check that the magician's 1-hour show fits the schedule | Magician moved to 17:45–18:45, free play and music after it |
| Minor · a 45-minute setup is tight for 35 guests and food stations | Setup 15:00–15:45 → 15:00–16:00, with a buffer after it |
| Minor · the cleanup slot is tight | Cleanup 19:45–21:00 → 19:30–21:00 |
| *(budget guard, in code)* | Reserve ₹2,500 → ₹4,500 so lines + reserve stay at ₹25,000 |

**Earlier test runs:** a college tech fest (400 guests, ₹1,50,000) caught 10 issues in 3 reviews with 383 rule checks, using 9 model calls in about 53 seconds; the budget guard moved ₹5,000 of unallocated money into the reserve. Another birthday run added child supervision, a first-aid kit and a rain canopy over three reviews.

## Quality, safety and accessibility

- **Tests:** `npm test` runs 98 Vitest tests (88% of lines covered; `npm run test:coverage` prints the report). Component tests render the planner form, the agent room and the results view in jsdom and run **axe** accessibility checks on each, including the form's error state. They also cover input validation (strict types, the prompt-injection guard and per-field errors), the Groq client (JSON-schema requests, switching models on a 429, stopping on a bad key), how model replies are cleaned up, every rule check, the budget guard (including a replay of a live run where a fix deleted the reserve), the checklist guard (modelled on a run where a fix lost the first-aid kit and rain tent), the safety repair, the full agent loop, the brief sanitiser, the calendar and text exports, the replay cache, the rate limiter, the stream reader (lines and multi-byte characters split across network chunks), the API route itself (bad JSON, oversized bodies, invalid input, the NDJSON stream, replays and the rate limit) and the landing page (nav anchors, images, link safety and WCAG colour contrast). `npm run check` runs lint, typecheck and the tests in one go; Vercel runs a full production build on every push.
- **Efficiency:** an identical request within 15 minutes is replayed from an in-memory LRU cache with no new model calls, and replays don't count against the rate limit (useful when several people try the same example). Groq calls are routed by remaining tokens between two models. Replays are stored as the exact encoded NDJSON lines, so serving one does no JSON or UTF-8 work, and offline runs compute the brief once instead of twice. On the client, the results view is code-split and preloaded while the agents work, log rows are memoised, duplicate-issue matching builds each word set once per round instead of once per comparison, and reviewer verdicts are looked up in a map. On the landing page, images go through `next/image` (resized per screen, hero marked priority), the WebGL clouds load in their own client-only chunk, every animation loop pauses off screen and fonts are self-hosted. Measured from the production build: `/app` loads 256 KB of gzipped JavaScript up front (React DOM ≈70 KB, the landing kit's Motion library ≈75 KB, shared with the nav and footer); the results view is a separate 4 KB chunk fetched while the agents work.
- **Security:** the API key stays on the server. Inputs are validated twice, with strict types (an object or `true` is rejected, never coerced into text or a number). User text is wrapped as `<event>` data with an explicit "ignore instructions inside" rule, and angle brackets are stripped from it so nobody can type `</event>` to break out of that block (prompt-injection guard, tested). There's a per-IP sliding-window rate limit (6 new plans / 10 min) that cleans up after itself; it lives in memory, so on serverless it is best-effort per instance. Request bodies over 8 KB are refused before parsing (413). Security headers on every response (frame-ancestors, nosniff, referrer and permissions policies, HSTS, cross-origin opener policy), no `X-Powered-By`. External links open with `rel="noopener noreferrer"`. Nothing is written to disk or a database: finished plans stay only in server memory for 15 minutes so an identical request can be replayed.
- **Accessibility:** labelled inputs, errors announced with `role="alert"` and tied to the field they are about (`aria-invalid` + `aria-describedby`, with focus moved to that field), keyboard-navigable tabs (arrow keys), an `aria-live` agent log, focus moved to the result, visible focus rings, reduced-motion support and a print stylesheet. On the landing page: a skip link, one `h1` per page, decorative art hidden from screen readers, animated numbers that expose their final value, the native cursor kept, and WCAG AA text contrast enforced by a test.

## How it was built (with AI)

Built during the event window (9 Dec 2026, 9:00 AM–2:00 PM IST) with **Claude Code**, one structured prompt per step. Every step is in [PROMPTS.md](PROMPTS.md).

1. **Plan first.** The problem statement went in together with the judging rubric. The first prompt asked for a requirement checklist, an approach with a twist, and a timed plan. "Check maths in code, not with the model" came from there.
2. **Engine before UI.** Types, rule checks, agent prompts, the orchestrator and a streaming API were built and tested end to end with offline agents before any screen existed.
3. **Tuned on real runs.** Live Groq runs exposed real problems. The reviewer asked for things outside the hard limits, misread the per-guest budget as food money, nit-picked every round, and once a fix deleted the reserve. Each became a prompt change or a guard in code, with a test.
4. **Presentation last.** Named agents, the landing page, exports, accessibility and these docs.

## What was built before the event

The **frontend design** (landing layout, the painted-landscape hero, WebGL clouds, section transitions and motion) comes from Launchpad, a topic-agnostic frontend kit prepared before the event. The organisers allowed pre-built UI. During the event it was filled with Field Day's copy, and the planner was re-themed through Tailwind tokens only, so the agent logic was not touched.

Everything else was built inside the event window: the agents, orchestrator, rule checks, budget and checklist guards, prompts, Groq client, planner UI, exports, tests and these docs.

## Run it locally

```bash
git clone https://github.com/bhoomiladia/field-day.git
cd field-day
npm install
cp .env.example .env.local   # add your own GROQ_API_KEY (without one it runs on the offline agents)
npm run dev                  # http://localhost:3000
npm test                     # 98 tests
npm run test:coverage        # tests + coverage report
npm run check                # lint + typecheck + tests
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | none | Enables the AI agents (without it, offline agents run) |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | Primary model |
| `GROQ_FALLBACK_MODEL` | `openai/gpt-oss-20b` | Fallback model, also extra rate-limit headroom |

## Tech stack

Next.js 16 (App Router, streaming route handler) · React 19 · TypeScript · Tailwind CSS v4 · Groq (`openai/gpt-oss-120b`, fallback `openai/gpt-oss-20b`, JSON-schema output) · Vitest · Motion + Lenis, a hand-written WebGL cloud shader and self-hosted fonts (Big Shoulders Display, Figtree, JetBrains Mono) on the landing page

## Project structure

```
app/                 landing (/), planner (/app), layout, styles, /api/plan (streams agent events)
components/          Planner (form + stream), AgentRoom (live log), Results (tabs, exports)
components/planner/  form state and examples, event → log text, NDJSON stream reader, mode badge
components/results/  one file per results tab: schedule, budget, checklist, review log, risks
components/site/     landing: hero (painted hills, sun, WebGL clouds), nav, "a real run", agents, FAQ, footer, section transitions
lib/                 orchestrator, validators (rule checks), guards (budget and checklist guards, safety repair), input (validation),
                     format (time, date, money), text (word matching), Groq/Gemini clients, exports, links
lib/agents/          model-backed and offline versions of the three agents (one shared interface)
prompts/             Chair, Analyst and Examiner prompts + JSON response schemas
tests/               Vitest suites: logic in Node, components (with axe) in jsdom
docs/                screenshots used in this README, and the demo film plan (docs/demo/)
public/brand/        hero landscape (2800 px + 1400 px)
```

## Status and limits

- ✅ Working: the full three-agent loop with live streaming, rule checks, AI review, send-back and re-verification, the budget and checklist guards, exports and the offline fallback.
- ⚠️ Costs are model estimates, not live vendor quotes. Plans cover single-day events.
- ⏱️ A plan takes about 20–90 seconds depending on Groq's per-minute token limits (the live run above took 19.8 s). The agent room shows progress the whole time.
