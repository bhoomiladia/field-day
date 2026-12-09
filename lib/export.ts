// "Ready to use" exports: a calendar file and a plain-text version of the plan.
import { addDays, isValidDate, money } from "./format";
import type { FinalResult } from "./types";

/** Escapes text for an iCalendar property value (RFC 5545 §3.3.11). */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/**
 * Folds lines as RFC 5545 requires (at most 75 octets each). Folding at 73 characters leaves room
 * for the leading space on continuation lines; non-ASCII text may still run over, which calendar
 * apps accept.
 */
const fold = (line: string) => line.match(/.{1,73}/g)?.join("\r\n ") ?? line;

/** A stable 32-bit hash, for event UIDs that stay the same when the same plan is exported twice. */
function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}
/** Schedule slots become timed events on the event day; checklist tasks become all-day reminders. */
export function buildIcs(result: FinalResult, now = new Date()): string {
  const { plan, input, brief } = result;
  const day = input.date.replace(/-/g, "");
  const stamp = now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  const uid = `${day}-${Math.abs(hash(brief.title + input.eventType))}`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//FieldDay//Event Planner//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${esc(brief.title)}`,
  ];

  plan.schedule.forEach((s, i) => {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}-s${i}@field-day`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${day}T${s.start.replace(":", "")}00`,
      `DTEND:${day}T${s.end.replace(":", "")}00`,
      `SUMMARY:${esc(s.title)}`,
      `DESCRIPTION:${esc([s.owner && `Owner: ${s.owner}`, s.notes].filter(Boolean).join("\n"))}`,
      "END:VEVENT",
    );
  });
  // Tasks without a readable date are left out rather than breaking the whole file.
  plan.checklist.forEach((t, i) => {
    if (!isValidDate(t.due)) return;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}-t${i}@field-day`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${t.due.replace(/-/g, "")}`,
      `DTEND;VALUE=DATE:${addDays(t.due, 1).replace(/-/g, "")}`,
      `SUMMARY:${esc(`To do: ${t.task}`)}`,
      `DESCRIPTION:${esc(`${brief.title} · ${t.category}${t.owner ? ` · ${t.owner}` : ""}`)}`,
      "END:VEVENT",
    );
  });
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
/** A WhatsApp/notes-friendly text version of the plan. */
export function planToText(result: FinalResult): string {
  const { plan, input, brief } = result;
  const c = input.currency;
  const out = [
    `${brief.title}`,
    `${input.eventType} · ${input.date} · ${input.guests} guests · ${money(input.budget, c)}`,
    "",
    "SCHEDULE",
    ...plan.schedule.map((s) => `${s.start}–${s.end}  ${s.title}${s.owner ? ` (${s.owner})` : ""}`),
    "",
    "BUDGET",
    ...plan.budget.lines.map((l) => `${l.category}: ${money(l.amount, c)}`),
    `Reserve: ${money(plan.budget.reserve, c)}`,
    "",
    "CHECKLIST",
    ...plan.checklist.map((t) => `[ ] ${t.due}  ${t.task}${t.owner ? ` (${t.owner})` : ""}`),
  ];
  if (result.risks.length) out.push("", "RISKS", ...result.risks.map((r) => `- ${r.risk} → ${r.mitigation}`));
  return out.join("\n");
}
