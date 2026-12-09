// Groq client (OpenAI-compatible chat completions) with JSON-schema output.
// Server-only: reads GROQ_API_KEY, GROQ_MODEL and GROQ_FALLBACK_MODEL from the environment.
//
// Groq limits tokens per minute per model, and counts prompt + max_completion_tokens up front.
// So each request goes to whichever model has room right now (tracked from the rate-limit headers),
// the other model takes over on failure, and we only wait as long as the bucket needs to refill.

import "server-only";
import { LLMError, parseJSON, requestSignal, toJsonSchema, wait, type GenerateOptions } from "./client";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_MODEL = "openai/gpt-oss-120b";
const DEFAULT_FALLBACK_MODEL = "openai/gpt-oss-20b";
const MAX_ATTEMPTS = 6;
const MAX_WAIT_MS = 15_000;
/** Groq's free tier: tokens per minute assumed for a model before its headers are seen. */
const DEFAULT_TOKENS_PER_MINUTE = 8000;
const DEFAULT_MAX_TOKENS = 1500;
/** Rough prompt-size estimate: about 3.5 characters per token, plus headroom for the chat template. */
const CHARS_PER_TOKEN = 3.5;
const TEMPLATE_TOKENS = 150;
/** A model that failed for a reason other than rate limits is tried again only after this long. */
const BROKEN_MODEL_PENALTY_MS = 60_000;
const FIRST_BACKOFF_MS = 400;
const MINUTE_MS = 60_000;
/** Wait when a 429 gives no hint, and extra margin on top of a hinted wait. */
const DEFAULT_HINT_MS = 1500;
const HINT_MARGIN_MS = 150;

/** The models to try, primary first (just one if primary and fallback are the same). */
export function groqModels(): string[] {
  const primary = process.env.GROQ_MODEL || DEFAULT_MODEL;
  const fallback = process.env.GROQ_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL;
  return primary === fallback ? [primary] : [primary, fallback];
}

/** The primary model. */
export function groqModel(): string {
  return groqModels()[0] ?? DEFAULT_MODEL;
}

/** Models that honour response_format json_schema; others get JSON mode plus the schema in the prompt. */
const supportsJsonSchema = (model: string) => /gpt-oss|kimi-k2|llama-4/.test(model);

// ---------------------------------------------------------------- token buckets (per model)

interface Bucket {
  /** Tokens per minute. */
  limit: number;
  remaining: number;
  /** When `remaining` was observed. */
  at: number;
  /** From an explicit "try again in" hint. */
  blockedUntil: number;
}
const buckets = new Map<string, Bucket>();

/** Token limit and remaining tokens, from a 429 body ("Limit 8000, Used 3225, …") or else the rate-limit headers. */
function readLimits(headers: Headers, detail: string): { limit: number; remaining: number } {
  // A 429 body's numbers are more current than the headers.
  const m = /Limit (\d+), Used (\d+)/.exec(detail);
  if (m) return { limit: Number(m[1]), remaining: Number(m[1]) - Number(m[2]) };
  const remaining = headers.get("x-ratelimit-remaining-tokens");
  return { limit: Number(headers.get("x-ratelimit-limit-tokens")), remaining: remaining === null ? NaN : Number(remaining) };
}

/** Records a model's token bucket from its rate-limit headers (or a 429 body, which is more current). */
function note(model: string, headers: Headers, hintMs = 0, detail = ""): void {
  const prev = buckets.get(model);
  const { limit, remaining } = readLimits(headers, detail);
  buckets.set(model, {
    limit: Number.isFinite(limit) && limit > 0 ? limit : (prev?.limit ?? DEFAULT_TOKENS_PER_MINUTE),
    remaining: Number.isFinite(remaining) ? remaining : (prev?.remaining ?? DEFAULT_TOKENS_PER_MINUTE),
    at: Date.now(),
    blockedUntil: hintMs ? Date.now() + hintMs : 0,
  });
}

/** How long until `model` can accept a request of `need` tokens (0 = now). Buckets refill linearly. */
function waitMs(model: string, need: number): number {
  const b = buckets.get(model);
  if (!b) return 0;
  const now = Date.now();
  const perMs = b.limit / MINUTE_MS;
  const available = Math.min(b.limit, b.remaining + (now - b.at) * perMs);
  const refill = available >= need ? 0 : (need - available) / perMs;
  return Math.max(refill, b.blockedUntil - now, 0);
}

/** How long a 429 asks us to wait: the body's "try again in" hint, else Retry-After, else 1.5 s. */
function hintFrom(detail: string, headers: Headers): number {
  const m = /try again in ([\d.]+)(ms|s)/i.exec(detail);
  if (m) return Number(m[1]) * (m[2] === "ms" ? 1 : 1000) + HINT_MARGIN_MS;
  const h = Number(headers.get("retry-after"));
  return Number.isFinite(h) && h > 0 ? h * 1000 : DEFAULT_HINT_MS;
}

// ---------------------------------------------------------------- request

/** One request's outcome. `limited` = rate-limited (retry later); `fatal` = no model will work (bad key). */
type Attempt = { ok: true; data: unknown } | { ok: false; error: LLMError; limited?: boolean; fatal?: boolean };

/** The part of an OpenAI-compatible chat completion we read. */
interface ChatCompletion {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
}

/** The chat-completions body: strict JSON-schema output where the model supports it, else JSON mode with the schema in the prompt. */
function buildBody(model: string, opts: GenerateOptions): Record<string, unknown> {
  const { system, prompt, schema, temperature = 0.4, maxTokens = DEFAULT_MAX_TOKENS } = opts;
  const jsonSchema = toJsonSchema(schema);
  const strict = supportsJsonSchema(model);
  const body: Record<string, unknown> = {
    model,
    temperature,
    max_completion_tokens: maxTokens,
    messages: [
      {
        role: "system",
        content: strict
          ? system
          : `${system}\n\nReturn one JSON object that matches this JSON Schema exactly:\n${JSON.stringify(jsonSchema)}`,
      },
      { role: "user", content: prompt },
    ],
    response_format: strict ? { type: "json_schema", json_schema: { name: "agent_output", schema: jsonSchema } } : { type: "json_object" },
  };
  if (/gpt-oss/.test(model)) body.reasoning_effort = "low";
  return body;
}

/** The outcome of an error response: rate limits are retried later, a bad key fails on every model. */
async function failure(model: string, res: Response): Promise<Attempt> {
  const detail = (await res.text()).slice(0, 400);
  const error = new LLMError(`Groq ${model} ${res.status}: ${detail}`, res.status);
  if (res.status === 429) {
    note(model, res.headers, hintFrom(detail, res.headers), detail);
    return { ok: false, error, limited: true };
  }
  note(model, res.headers);
  return { ok: false, error, fatal: res.status === 401 || res.status === 403 };
}

/** The reply text, or an LLMError for an empty reply. */
function answerText(model: string, data: ChatCompletion): string {
  const choice = data.choices?.[0];
  const text = choice?.message?.content;
  if (!text) throw new LLMError(`Groq ${model}: empty response (${choice?.finish_reason ?? "no choice"})`);
  return text;
}

/** One request to one model. Never throws, except when the caller aborts. */
async function attempt(model: string, key: string, opts: GenerateOptions): Promise<Attempt> {
  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(buildBody(model, opts)),
      signal: requestSignal(opts),
    });
    if (!res.ok) return await failure(model, res);
    note(model, res.headers);
    return { ok: true, data: parseJSON(answerText(model, (await res.json()) as ChatCompletion)) };
  } catch (err) {
    if (opts.signal?.aborted) throw opts.signal.reason; // the caller went away: stop, don't retry
    if (err instanceof LLMError) return { ok: false, error: err };
    return { ok: false, error: new LLMError(`Groq ${model}: ${err instanceof Error ? err.message : String(err)}`) };
  }
}

/** Tokens Groq reserves for a request up front: the estimated prompt plus the output cap. */
function tokensNeeded(opts: GenerateOptions): number {
  const promptTokens = Math.ceil((opts.system.length + opts.prompt.length) / CHARS_PER_TOKEN);
  return promptTokens + (opts.maxTokens ?? DEFAULT_MAX_TOKENS) + TEMPLATE_TOKENS;
}

/** The model to try next (the one that can take the request soonest) and how long to wait for it. */
function pickModel(models: string[], need: number, broken: Set<string>): { model: string; waitFor: number } {
  const ranked = models
    .map((model) => ({ model, waitFor: waitMs(model, need) + (broken.has(model) ? BROKEN_MODEL_PENALTY_MS : 0) }))
    .sort((a, b) => a.waitFor - b.waitFor);
  return ranked[0] ?? { model: DEFAULT_MODEL, waitFor: 0 };
}

/**
 * Structured JSON from Groq. Tries whichever model has token budget first, retries rate limits with
 * backoff, and gives up early on a bad key, when every model has failed outright, or when `opts.signal` aborts.
 */
export async function groqJSON(opts: GenerateOptions): Promise<unknown> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new LLMError("GROQ_API_KEY is not set");
  const models = groqModels();
  const need = tokensNeeded(opts);
  const broken = new Set<string>(); // models that failed for a reason other than rate limits

  let lastError: LLMError | undefined;
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const { model, waitFor } = pickModel(models, need, broken);
    // Back off a little more on each retry: Groq's window does not refill perfectly linearly.
    const backoff = i === 0 ? 0 : FIRST_BACKOFF_MS * 2 ** (i - 1);
    if (waitFor + backoff > 0) await wait(Math.min(waitFor + backoff, MAX_WAIT_MS), opts.signal);
    const r = await attempt(model, key, opts);
    if (r.ok) return r.data;
    lastError = r.error;
    console.warn(`[field-day] groq: ${r.error.message.slice(0, 220)}`);
    if (r.fatal) throw r.error;
    if (!r.limited) broken.add(model);
    if (broken.size === models.length) break; // every model failed outright: let the caller fall back now
  }
  throw lastError ?? new LLMError("Groq request failed");
}
