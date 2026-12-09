// The contract every model provider implements: one structured-output request in, parsed JSON out.
// Response schemas are written once here and translated for each provider.

/** Provider-neutral response schema (Gemini's upper-case type names; translated for Groq). */
export interface Schema {
  type: "OBJECT" | "ARRAY" | "STRING" | "NUMBER" | "INTEGER" | "BOOLEAN";
  properties?: Record<string, Schema>;
  items?: Schema;
  required?: string[];
  enum?: string[];
  description?: string;
}

/** One structured-output request to a model provider. */
export interface GenerateOptions {
  system: string;
  prompt: string;
  schema: Schema;
  temperature?: number;
  timeoutMs?: number;
  /** Output cap; keeps each call inside per-minute token limits. */
  maxTokens?: number;
  /** Cancels the request (and any retry wait) when the client goes away. */
  signal?: AbortSignal;
}

/** Default per-request timeout for model calls. */
const DEFAULT_TIMEOUT_MS = 40_000;

/** A model-provider failure. `status` is the HTTP status when the provider answered. */
export class LLMError extends Error {
  override name = "LLMError";

  constructor(
    message: string,
    public readonly status?: number,
  ) {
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

const FENCE = "```";

/** Removes a surrounding Markdown code fence (```json … ```), using plain string checks (no regex backtracking). */
function stripFence(text: string): string {
  let s = text.trim();
  if (s.startsWith(FENCE)) {
    const newline = s.indexOf("\n");
    s = newline === -1 ? s.slice(FENCE.length) : s.slice(newline + 1);
  }
  if (s.endsWith(FENCE)) s = s.slice(0, -FENCE.length);
  return s.trim();
}

/**
 * Parses model JSON, tolerating code fences or stray text around the object. The result is
 * `unknown`: callers must check its shape (see lib/normalize.ts) before using it.
 */
export function parseJSON(text: string): unknown {
  const cleaned = stripFence(text);
  try {
    return JSON.parse(cleaned) as unknown;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as unknown;
      } catch {
        // fall through to the typed error below
      }
    }
    throw new LLMError("Model did not return valid JSON");
  }
}

/** A promise that resolves after `ms`, or rejects as soon as `signal` aborts. */
export function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** The fetch signal for one attempt: the per-request timeout, plus the caller's cancellation if any. */
export function requestSignal(opts: Pick<GenerateOptions, "timeoutMs" | "signal">): AbortSignal {
  const timeout = AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  return opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
}
