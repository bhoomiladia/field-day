// Response schemas are written once and translated for each model provider.

export type Schema = {
  type: "OBJECT" | "ARRAY" | "STRING" | "NUMBER" | "INTEGER" | "BOOLEAN";
  properties?: Record<string, Schema>;
  items?: Schema;
  required?: string[];
  enum?: string[];
  description?: string;
};

export interface GenerateOptions {
  system: string;
  prompt: string;
  schema: Schema;
  temperature?: number;
  timeoutMs?: number;
  maxTokens?: number; // output cap; keeps each call inside per-minute token limits
}

export class LLMError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

/** Standard JSON Schema (lowercase types) for OpenAI-compatible APIs such as Groq. */
export function toJsonSchema(s: Schema): Record<string, unknown> {
  const out: Record<string, unknown> = { type: s.type.toLowerCase() };
  if (s.description) out.description = s.description;
  if (s.enum) out.enum = s.enum;
  if (s.items) out.items = toJsonSchema(s.items);
  if (s.properties) {
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, toJsonSchema(v)]));
    out.required = s.required ?? Object.keys(s.properties);
    out.additionalProperties = false;
  }
  return out;
}

/** Parses model JSON, tolerating code fences or stray text around the object. */
export function parseJSON<T>(text: string): T {
  const cleaned = text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, "").trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1)) as T;
    throw new LLMError("Model did not return valid JSON");
  }
}
