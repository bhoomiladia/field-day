// "Ready to use" exports: calendar file, plain text, and before/after diffs.
import type { Budget, ChecklistItem, Deliverable, FinalResult, Plan, ScheduleItem } from "./types";
import { addDays, money } from "./validators";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Folds lines to 75 octets as RFC 5545 requires (approximated by characters). */
const fold = (line: string) => line.match(/.{1,73}/g)?.join("\r\n ") ?? line;

/** Schedule slots become timed events on the event day; checklist tasks become all-day reminders. */
export function buildIcs(result: FinalResult, now = new Date()): string {
  const { plan, input, brief } = result;
  const day = input.date.replace(/-/g, "");
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const uid = `${day}-${Math.abs(hash(brief.title + input.eventType))}`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FieldDay//Event Planner//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${esc(brief.title)}`];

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
  plan.checklist.forEach((t, i) => {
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

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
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

/** Human-readable list of what changed when Workhorse fixed a deliverable. */
export function diffDeliverable(d: Deliverable, before: Plan[Deliverable], after: Plan[Deliverable], currency: FinalResult["input"]["currency"]): string[] {
  const out: string[] = [];
  if (d === "budget") {
    const b = before as Budget;
    const a = after as Budget;
    const total = (x: Budget) => x.lines.reduce((s, l) => s + l.amount, 0) + x.reserve;
    for (const l of a.lines) {
      const old = b.lines.find((x) => x.category.toLowerCase() === l.category.toLowerCase());
      if (!old) out.push(`Added ${l.category}: ${money(l.amount, currency)}`);
      else if (old.amount !== l.amount) out.push(`${l.category}: ${money(old.amount, currency)} → ${money(l.amount, currency)}`);
    }
    for (const l of b.lines) if (!a.lines.some((x) => x.category.toLowerCase() === l.category.toLowerCase())) out.push(`Removed ${l.category}`);
    if (a.reserve !== b.reserve) out.push(`Reserve: ${money(b.reserve, currency)} → ${money(a.reserve, currency)}`);
    if (total(a) !== total(b)) out.push(`Total: ${money(total(b), currency)} → ${money(total(a), currency)}`);
  } else if (d === "schedule") {
    const b = before as ScheduleItem[];
    const a = after as ScheduleItem[];
    for (const s of a) {
      const old = b.find((x) => x.title === s.title);
      if (!old) out.push(`Added ${s.start}–${s.end} ${s.title}`);
      else if (old.start !== s.start || old.end !== s.end) out.push(`${s.title}: ${old.start}–${old.end} → ${s.start}–${s.end}`);
    }
    for (const s of b) if (!a.some((x) => x.title === s.title)) out.push(`Removed ${s.title}`);
  } else {
    const b = before as ChecklistItem[];
    const a = after as ChecklistItem[];
    for (const t of a) {
      const old = b.find((x) => x.task === t.task);
      if (!old) out.push(`Added "${t.task}" (due ${t.due})`);
      else if (old.due !== t.due) out.push(`"${t.task}": due ${old.due} → ${t.due}`);
    }
    for (const t of b) if (!a.some((x) => x.task === t.task)) out.push(`Removed "${t.task}"`);
  }
  return out.length ? out : ["Reworded without changing times, amounts or dates."];
}
