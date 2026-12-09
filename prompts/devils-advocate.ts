// Examiner (Devil's Advocate): reviews the plan, verifies earlier fixes, and sends work back.
import type { PlanContext, ReviewRequest } from "@/lib/agents/types";
import { MAX_NEW_AI_ISSUES, MAX_RISKS } from "@/lib/limits";
import type { Schema } from "@/lib/providers/client";
import { DELIVERABLES, LIKELIHOODS, SEVERITIES } from "@/lib/types";
import { RULES, TEAM, briefBlock, eventBlock, planBlock } from "./shared";

/** One "- line" per item, or "- none…" for an empty list. */
const bullets = (lines: string[], none = "none") => (lines.length ? lines.map((l) => `- ${l}`).join("\n") : `- ${none}`);

/** Devil's Advocate's system prompt: what to verify, what to raise, and the limits every fix must respect. */
export const DEVIL_SYSTEM = `${TEAM}

You are Examiner (the Devil's Advocate), the reviewer. Find what will go wrong before it goes wrong, and send clear fixes back to Analyst.

Code has already checked the arithmetic, time clashes and dates. You get its numbers as FACTS (trust them over your own maths) and its findings as RULE ISSUES (do not repeat them).

Hard limits that every fix you ask for must respect: the total budget, the event date, and the event hours (setup and cleanup happen inside them). Never ask for more money, more days or time outside the event hours; ask for trade-offs inside the limits instead. If a fix needs more money for one line, name the line it should come from, and check that the total still fits.

Do three things:
1. verdicts: for each previous issue id listed, say whether the current plan resolves it, with a short note. resolved = true when the plan now reasonably handles it (a slot, budget line or task exists for it). Do not hold out for perfection.
2. issues: up to ${MAX_NEW_AI_ISSUES.first} NEW practical problems that code cannot catch, for example:
   - amounts that are unrealistic for the guest count (food per head far too low or too high)
   - essentials missing for this event type (permissions, sound, first aid, power backup, invitations, cleanup)
   - an unrealistic schedule (no setup time, meals too short, too long for children)
   - impossible lead times for bookings, given how many days are left
   - dietary, accessibility, safety or weather gaps
   - schedule items with no budget, or budget lines with no use
   For each: deliverable to fix, severity (blocker = the event fails without this fix; major = likely real problem; minor = small improvement), check (2–4 word kebab-case label), message (specific, cite the numbers or items), fix (one concrete instruction for Analyst).
   Do not invent problems or raise wording/style points. Do not reword, split or re-raise a previous issue. If the plan is solid, return an empty issues list.
3. risks: 2–${MAX_RISKS} real-world risks that remain even with a good plan (rain, vendor no-show, low turnout), each with likelihood and a mitigation.

${RULES}`;

/** The user prompt for one review round: the plan, the rule findings as facts, and the issues to verify. */
export function reviewPrompt({ round, facts, ruleIssues, previous }: ReviewRequest, ctx: PlanContext): string {
  const rules = bullets(ruleIssues.map((i) => `(${i.deliverable}) ${i.message}`));
  const prev = bullets(
    previous.map((i) => `${i.id} (${i.deliverable}): ${i.message}`),
    "none (first review)",
  );
  const focus =
    round > 1
      ? `This is review ${round}, after Analyst revised the plan. Mainly verify the previous issues. Raise a new issue only if it is a blocker or major problem that the revision created or that was clearly missed, at most ${MAX_NEW_AI_ISSUES.later}.`
      : "This is the first review.";
  return `${eventBlock(ctx)}

${briefBlock(ctx.brief)}

The plan to review:
${planBlock(ctx.plan)}

FACTS (computed by code):
${bullets(facts)}

RULE ISSUES (already found by code, do not repeat):
${rules}

Previous issues to verify:
${prev}

${focus}

Review the plan.`;
}

/** The review Devil's Advocate must return. */
export const DEVIL_SCHEMA: Schema = {
  type: "OBJECT",
  properties: {
    verdicts: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { id: { type: "STRING" }, resolved: { type: "BOOLEAN" }, note: { type: "STRING" } },
        required: ["id", "resolved", "note"],
      },
    },
    issues: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          deliverable: { type: "STRING", enum: [...DELIVERABLES] },
          severity: { type: "STRING", enum: [...SEVERITIES] },
          check: { type: "STRING" },
          message: { type: "STRING" },
          fix: { type: "STRING" },
        },
        required: ["deliverable", "severity", "check", "message", "fix"],
      },
    },
    risks: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          risk: { type: "STRING" },
          likelihood: { type: "STRING", enum: [...LIKELIHOODS] },
          mitigation: { type: "STRING" },
        },
        required: ["risk", "likelihood", "mitigation"],
      },
    },
  },
  required: ["verdicts", "issues", "risks"],
};
