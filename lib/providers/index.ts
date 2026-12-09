// Picks the model provider: Groq if GROQ_API_KEY is set, else Gemini if GEMINI_API_KEY is set.
// With neither, the orchestrator uses the offline rule-based agents.

import "server-only";
import { geminiJSON, geminiModel } from "./gemini";
import { groqJSON, groqModel, groqModels } from "./groq";
import type { Provider } from "../types";
import type { GenerateOptions } from "./client";

/** The provider the server is configured for, or null when no key is set (offline agents). */
export function activeProvider(): Provider | null {
  if (process.env.GROQ_API_KEY) return "groq";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return null;
}

/** The primary model name for the active provider. */
export function activeModel(): string | null {
  switch (activeProvider()) {
    case "groq":
      return groqModel();
    case "gemini":
      return geminiModel();
    case null:
      return null;
  }
}

/** e.g. "openai/gpt-oss-120b" or, with a fallback, "openai/gpt-oss-120b → openai/gpt-oss-20b". */
export function modelLabel(): string | null {
  return activeProvider() === "groq" ? groqModels().join(" → ") : activeModel();
}

/** Structured JSON from the active provider (Groq unless only a Gemini key is set). */
export function generateJSON(opts: GenerateOptions): Promise<unknown> {
  return activeProvider() === "gemini" ? geminiJSON(opts) : groqJSON(opts);
}
