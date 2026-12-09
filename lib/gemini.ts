// Minimal Gemini REST client with structured (JSON schema) output. Optional backup provider.
// Server-only: reads GEMINI_API_KEY from the environment.

import { LLMError, parseJSON, type GenerateOptions } from "./schema";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

export function geminiModel(): string {
  return process.env.GEMINI_MODEL || "gemini-2.5-flash";
}

/** Keep latency low: agents need fast, structured answers, not long hidden reasoning. */
function thinkingConfig(model: string): Record<string, unknown> | undefined {
  if (/gemini-2\.5-flash(?!-lite)/.test(model)) return { thinkingBudget: 0 };
  if (/gemini-3/.test(model)) return { thinkingLevel: "low" };
  return undefined;
}

export async function geminiJSON<T>({ system, prompt, schema, temperature = 0.4, timeoutMs = 40_000 }: GenerateOptions): Promise<T> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new LLMError("GEMINI_API_KEY is not set");
  const model = geminiModel();
  const thinking = thinkingConfig(model);

  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature,
      responseMimeType: "application/json",
      responseSchema: schema,
      ...(thinking ? { thinkingConfig: thinking } : {}),
    },
  };

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 300);
        const err = new LLMError(`Gemini ${res.status}: ${detail}`, res.status);
        // Retry only on rate limits and transient server errors.
        if (res.status === 429 || res.status >= 500) {
          lastError = err;
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
        throw err;
      }
      const data = await res.json();
      const parts: { text?: string; thought?: boolean }[] = data?.candidates?.[0]?.content?.parts ?? [];
      const text = parts.filter((p) => !p.thought && p.text).map((p) => p.text).join("");
      if (!text) throw new LLMError(`Empty response (${data?.candidates?.[0]?.finishReason ?? "no candidate"})`);
      return parseJSON<T>(text);
    } catch (err) {
      lastError = err;
      if (err instanceof LLMError && err.status && err.status < 500 && err.status !== 429) break;
    }
  }
  throw lastError instanceof Error ? lastError : new LLMError(String(lastError));
}
