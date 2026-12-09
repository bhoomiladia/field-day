"use client";

// The event form: four details, an optional note, and one-click examples. Validates in the browser
// with the same rules the server uses, then hands a ready request to the planner.

import { useState, useSyncExternalStore, type ReactNode, type Ref, type SubmitEvent } from "react";
import { money } from "@/lib/format";
import { INPUT_LIMITS, validateInput, type InputField } from "@/lib/input";
import { CURRENCIES, type Currency, type ModeResponse } from "@/lib/types";
import { EMPTY_FORM, EXAMPLES, exampleForm, localToday, toRequest, type ExampleEvent, type FormState, type PlanRequest } from "./form";
import { ModeBadge } from "./mode-badge";

/** The id of the error message, which invalid fields point to. */
const FORM_ERROR_ID = "form-error";

// "today" comes from the browser clock; the server renders without it.
const noSubscribe = () => () => {};

interface PlannerFormProps {
  mode: ModeResponse | null;
  running: boolean;
  error: string;
  errorField: InputField | null;
  submitRef: Ref<HTMLButtonElement>;
  errorRef: Ref<HTMLParagraphElement>;
  onSubmit: (request: PlanRequest) => void;
  onInvalid: (message: string, field?: InputField) => void;
  onEdit: (field: InputField) => void;
  onExample: () => void;
  onStop: () => void;
}

/** A labelled form field. */
function Field({ id, label, className, children }: { id: string; label: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children}
    </div>
  );
}

/** One-click example events. */
function Examples({ onPick }: { onPick: (ex: ExampleEvent) => void }) {
  return (
    <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Example events">
      {EXAMPLES.map((ex) => (
        <button
          key={ex.label}
          type="button"
          onClick={() => onPick(ex)}
          className="rounded-full border border-line px-3 py-1 text-xs text-ash transition hover:border-ash hover:text-paper"
        >
          {ex.label}
        </button>
      ))}
    </div>
  );
}

/** The error message (if any) and the submit and stop buttons. */
function Actions({
  error,
  running,
  submitRef,
  errorRef,
  onStop,
}: Pick<PlannerFormProps, "error" | "running" | "submitRef" | "errorRef" | "onStop">) {
  return (
    <>
      {error && (
        <p
          id={FORM_ERROR_ID}
          ref={errorRef}
          tabIndex={-1}
          role="alert"
          className="mt-4 rounded-lg border border-fall/40 bg-fall/10 px-3 py-2 text-sm text-fall outline-none"
        >
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        <button ref={submitRef} type="submit" className="btn btn-primary flex-1" disabled={running}>
          {running ? "Agents at work…" : "Plan my event"}
        </button>
        {running && (
          <button type="button" className="btn btn-ghost" onClick={onStop}>
            Stop
          </button>
        )}
      </div>
    </>
  );
}

/** What the detail fields need from the form: its values, a setter, and the invalid-field attributes. */
interface DetailProps {
  form: FormState;
  today: string;
  set: <K extends keyof FormState>(field: K, value: FormState[K]) => void;
  invalid: (field: InputField) => Record<string, unknown>;
}

/** The total budget with its currency, and the spend per guest once both numbers are in. */
function BudgetField({ form, set, invalid }: Omit<DetailProps, "today">) {
  const budget = Number(form.budget);
  const guests = Number(form.guests);
  return (
    <Field id="budget" label="Total budget" className="mt-4">
      <div className="flex gap-2">
        <select
          id="currency"
          aria-label="Currency"
          className="field w-24! shrink-0 px-3!"
          value={form.currency}
          onChange={(e) => set("currency", e.target.value as Currency)}
          {...invalid("currency")}
        >
          {CURRENCIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input
          id="budget"
          type="number"
          inputMode="numeric"
          min={1}
          max={INPUT_LIMITS.budgetMax}
          className="field num"
          placeholder="50000"
          value={form.budget}
          onChange={(e) => set("budget", e.target.value)}
          required
          {...invalid("budget")}
        />
      </div>
      {budget > 0 && guests > 0 && <p className="mt-1.5 text-xs text-ash">{money(budget / guests, form.currency)} per guest</p>}
    </Field>
  );
}

/** Date, guests, budget with currency, and notes. */
function DetailFields({ form, today, set, invalid }: DetailProps) {
  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Field id="date" label="Date">
          <input
            id="date"
            type="date"
            className="field"
            min={today || undefined}
            value={form.date}
            onChange={(e) => set("date", e.target.value)}
            required
            {...invalid("date")}
          />
        </Field>
        <Field id="guests" label="Guests">
          <input
            id="guests"
            type="number"
            inputMode="numeric"
            min={1}
            max={INPUT_LIMITS.guestsMax}
            className="field num"
            placeholder="120"
            value={form.guests}
            onChange={(e) => set("guests", e.target.value)}
            required
            {...invalid("guests")}
          />
        </Field>
      </div>

      <BudgetField form={form} set={set} invalid={invalid} />

      <Field
        id="notes"
        className="mt-4"
        label={
          <>
            Anything the agents should know? <span className="text-ash">(optional)</span>
          </>
        }
      >
        <textarea
          id="notes"
          rows={2}
          maxLength={INPUT_LIMITS.notesMax}
          className="field h-auto! py-3 leading-snug"
          placeholder="Venue, food preferences, theme, must-haves…"
          value={form.notes}
          onChange={(e) => set("notes", e.target.value)}
          {...invalid("notes")}
        />
      </Field>
    </>
  );
}

/** The planner form. */
export function PlannerForm(props: PlannerFormProps) {
  const { mode, errorField } = props;
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const today = useSyncExternalStore(noSubscribe, localToday, () => "");

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [field]: value }));
    props.onEdit(field);
  };

  /** aria-invalid and aria-describedby for a field, so screen readers tie the error to it. */
  const invalid = (field: InputField) =>
    errorField === field ? ({ "aria-invalid": true, "aria-describedby": FORM_ERROR_ID } as const) : {};

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const now = localToday();
    const request = toRequest(form, now);
    const check = validateInput(request, now);
    if (check.ok) props.onSubmit(request);
    else props.onInvalid(check.error, check.field);
  }

  return (
    <form
      id="planner"
      onSubmit={submit}
      className="card rise-in no-print p-5 shadow-2xl shadow-black/40 [animation-delay:200ms] sm:p-7"
      noValidate
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-medium">Your event</h2>
        <ModeBadge mode={mode} />
      </div>

      <Field id="eventType" label="Event type" className="mt-5">
        <input
          id="eventType"
          className="field"
          placeholder="e.g. College tech fest"
          value={form.eventType}
          onChange={(e) => set("eventType", e.target.value)}
          maxLength={INPUT_LIMITS.eventTypeMax}
          required
          autoComplete="off"
          {...invalid("eventType")}
        />
        <Examples
          onPick={(ex) => {
            setForm(exampleForm(ex, today || localToday()));
            props.onExample();
          }}
        />
      </Field>

      <DetailFields form={form} today={today} set={set} invalid={invalid} />
      <Actions error={props.error} running={props.running} submitRef={props.submitRef} errorRef={props.errorRef} onStop={props.onStop} />
    </form>
  );
}
