// Minimal Gemini REST client with structured (JSON schema) output. Optional backup provider.
// Server-only: reads GEMINI_API_KEY from the environment.

import "server-only";
import { LLMError, parseJSON, requestSignal, wait, type GenerateOptions } from "./client";

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_MODEL = "gemini-2.5-flash";
const MAX_ATTEMPTS = 2;
const RETRY_STEP_MS = 1200;

/** The configured Gemini model. */
export function geminiModel(): string {
  return process.env.GEMINI_MODEL || DEFAULT_MODEL;
}

/** Rate limits and server errors are worth one retry; other client errors are not. */
const isRetryable = (status: number) => status === 429 || status >= 500;

/** The part of a generateContent response we read. */
interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
}

/** Keep latency low: agents need fast, structured answers, not long hidden reasoning. */
function thinkingConfig(model: string): Record<string, unknown> | undefined {
  if (/gemini-2\.5-flash(?!-lite)/.test(model)) return { thinkingBudget: 0 };
  if (/gemini-3/.test(model)) return { thinkingLevel: "low" };
  return undefined;
}

/** The generateContent request body. */
function requestBody(model: string, { system, prompt, schema, temperature = 0.4 }: GenerateOptions): Record<string, unknown> {
  const thinking = thinkingConfig(model);
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature,
      responseMimeType: "application/json",
      responseSchema: schema,
      ...(thinking ? { thinkingConfig: thinking } : {}),
    },
  };
}

/** The answer text, without "thought" parts. */
function answerText(data: GeminiResponse): string {
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((p) => !p.thought && p.text)
    .map((p) => p.text)
    .join("");
  if (!text) throw new LLMError(`Empty response (${candidate?.finishReason ?? "no candidate"})`);
  return text;
}

/** One request. Throws an LLMError (with the HTTP status when Gemini answered) on any failure. */
async function postOnce(model: string, key: string, opts: GenerateOptions): Promise<unknown> {
  const res = await fetch(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify(requestBody(model, opts)),
    signal: requestSignal(opts),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new LLMError(`Gemini ${res.status}: ${detail}`, res.status);
  }
  return parseJSON(answerText((await res.json()) as GeminiResponse));
}

/** Structured JSON from Gemini, with one retry on rate limits, server errors and network failures. */
export async function geminiJSON(opts: GenerateOptions): Promise<unknown> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new LLMError("GEMINI_API_KEY is not set");
  const model = geminiModel();

  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) await wait(RETRY_STEP_MS * attempt, opts.signal);
    try {
      return await postOnce(model, key, opts);
    } catch (err) {
      if (opts.signal?.aborted) throw opts.signal.reason;
      lastError = err;
      if (err instanceof LLMError && err.status !== undefined && !isRetryable(err.status)) break;
    }
  }
  throw lastError instanceof Error ? lastError : new LLMError(String(lastError));
}
