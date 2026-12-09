// Groq client (OpenAI-compatible chat completions) with JSON-schema output.
// Server-only: reads GROQ_API_KEY, GROQ_MODEL and GROQ_FALLBACK_MODEL from the environment.
//
// Groq limits tokens per minute per model, and counts prompt + max_completion_tokens up front.
// So each request goes to whichever model has room right now (tracked from the rate-limit headers),
// the other model takes over on failure, and we only wait as long as the bucket needs to refill.

import { LLMError, parseJSON, toJsonSchema, type GenerateOptions } from "./schema";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MAX_ATTEMPTS = 6;
const MAX_WAIT_MS = 15_000;

export function groqModels(): string[] {
  const primary = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
  const fallback = process.env.GROQ_FALLBACK_MODEL || "openai/gpt-oss-20b";
  return primary === fallback ? [primary] : [primary, fallback];
}

export function groqModel(): string {
  return groqModels()[0];
}

/** Models that honour response_format json_schema; others get JSON mode plus the schema in the prompt. */
const supportsJsonSchema = (model: string) => /gpt-oss|kimi-k2|llama-4/.test(model);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- token buckets (per model)

interface Bucket {
  limit: number; // tokens per minute
  remaining: number;
  at: number; // when remaining was observed
  blockedUntil: number; // from an explicit "try again in" hint
}
const buckets = new Map<string, Bucket>();

function note(model: string, headers: Headers, hintMs = 0, detail = "") {
  const prev = buckets.get(model);
  let limit = Number(headers.get("x-ratelimit-limit-tokens"));
  let remaining = headers.has("x-ratelimit-remaining-tokens") ? Number(headers.get("x-ratelimit-remaining-tokens")) : NaN;
  // 429 bodies say e.g. "Limit 8000, Used 3225, Requested 4907": trust those numbers over stale headers.
  const m = /Limit (\d+), Used (\d+)/.exec(detail);
  if (m) {
    limit = Number(m[1]);
    remaining = Number(m[1]) - Number(m[2]);
  }
  buckets.set(model, {
    limit: Number.isFinite(limit) && limit > 0 ? limit : (prev?.limit ?? 8000),
    remaining: Number.isFinite(remaining) ? remaining : (prev?.remaining ?? 8000),
    at: Date.now(),
    blockedUntil: hintMs ? Date.now() + hintMs : 0,
  });
}

/** How long until `model` can accept a request of `need` tokens (0 = now). Buckets refill linearly. */
function waitMs(model: string, need: number): number {
  const b = buckets.get(model);
  if (!b) return 0;
  const now = Date.now();
  const perMs = b.limit / 60_000;
  const available = Math.min(b.limit, b.remaining + (now - b.at) * perMs);
  const refill = available >= need ? 0 : (need - available) / perMs;
  return Math.max(refill, b.blockedUntil - now, 0);
}

function hintFrom(detail: string, headers: Headers): number {
  const m = /try again in ([\d.]+)(ms|s)/i.exec(detail);
  if (m) return Number(m[1]) * (m[2] === "ms" ? 1 : 1000) + 150;
  const h = Number(headers.get("retry-after"));
  return Number.isFinite(h) && h > 0 ? h * 1000 : 1500;
}

// ---------------------------------------------------------------- request

type Attempt<T> = { ok: true; data: T } | { ok: false; error: LLMError; limited?: boolean; fatal?: boolean };

function buildBody(model: string, opts: GenerateOptions) {
  const { system, prompt, schema, temperature = 0.4, maxTokens = 1500 } = opts;
  const jsonSchema = toJsonSchema(schema);
  const strict = supportsJsonSchema(model);
  const body: Record<string, unknown> = {
    model,
    temperature,
    max_completion_tokens: maxTokens,
    messages: [
      { role: "system", content: strict ? system : `${system}\n\nReturn one JSON object that matches this JSON Schema exactly:\n${JSON.stringify(jsonSchema)}` },
      { role: "user", content: prompt },
    ],
    response_format: strict ? { type: "json_schema", json_schema: { name: "agent_output", schema: jsonSchema } } : { type: "json_object" },
  };
  if (/gpt-oss/.test(model)) body.reasoning_effort = "low";
  return body;
}

async function attempt<T>(model: string, key: string, opts: GenerateOptions): Promise<Attempt<T>> {
  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(buildBody(model, opts)),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 40_000),
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 400);
      const error = new LLMError(`Groq ${model} ${res.status}: ${detail}`, res.status);
      if (res.status === 429) {
        note(model, res.headers, hintFrom(detail, res.headers), detail);
        return { ok: false, error, limited: true };
      }
      note(model, res.headers);
      return { ok: false, error, fatal: res.status === 401 || res.status === 403 }; // a bad key fails on every model
    }
    note(model, res.headers);
    const data = await res.json();
    const choice = data?.choices?.[0];
    const text: string | undefined = choice?.message?.content;
    if (!text) return { ok: false, error: new LLMError(`Groq ${model}: empty response (${choice?.finish_reason ?? "no choice"})`) };
    return { ok: true, data: parseJSON<T>(text) };
  } catch (err) {
    return { ok: false, error: err instanceof LLMError ? err : new LLMError(`Groq ${model}: ${err instanceof Error ? err.message : String(err)}`) };
  }
}

export async function groqJSON<T>(opts: GenerateOptions): Promise<T> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new LLMError("GROQ_API_KEY is not set");
  const models = groqModels();
  // Rough token estimate (≈3.5 chars per token) + the output cap Groq reserves up front.
  const need = Math.ceil((opts.system.length + opts.prompt.length) / 3.5) + (opts.maxTokens ?? 1500) + 150;
  const broken = new Set<string>(); // models that failed for a reason other than rate limits

  let lastError: LLMError | undefined;
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const ranked = models
      .map((m) => ({ m, wait: waitMs(m, need) + (broken.has(m) ? 60_000 : 0) }))
      .sort((a, b) => a.wait - b.wait);
    const { m, wait } = ranked[0];
    // Back off a little more on each retry: Groq's window does not refill perfectly linearly.
    const backoff = i === 0 ? 0 : 400 * 2 ** (i - 1);
    if (wait + backoff > 0) await sleep(Math.min(wait + backoff, MAX_WAIT_MS));
    const r = await attempt<T>(m, key, opts);
    if (r.ok) return r.data;
    lastError = r.error;
    console.warn(`[groq] ${r.error.message.slice(0, 220)}`);
    if (r.fatal) throw r.error;
    if (!r.limited) broken.add(m);
  }
  throw lastError ?? new LLMError("Groq request failed");
}
