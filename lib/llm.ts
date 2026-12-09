// Picks the model provider: Groq if GROQ_API_KEY is set, else Gemini if GEMINI_API_KEY is set.
// With neither, the orchestrator uses the offline rule-based agents.

import { geminiJSON, geminiModel } from "./gemini";
import { groqJSON, groqModel, groqModels } from "./groq";
import type { GenerateOptions } from "./schema";

export type Provider = "groq" | "gemini";

export function activeProvider(): Provider | null {
  if (process.env.GROQ_API_KEY) return "groq";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return null;
}

export function activeModel(): string | null {
  const p = activeProvider();
  return p === "groq" ? groqModel() : p === "gemini" ? geminiModel() : null;
}

/** e.g. "openai/gpt-oss-120b" or, with a fallback, "openai/gpt-oss-120b → openai/gpt-oss-20b". */
export function modelLabel(): string | null {
  const p = activeProvider();
  return p === "groq" ? groqModels().join(" → ") : p === "gemini" ? geminiModel() : null;
}

export function generateJSON<T>(opts: GenerateOptions): Promise<T> {
  return activeProvider() === "gemini" ? geminiJSON<T>(opts) : groqJSON<T>(opts);
}
