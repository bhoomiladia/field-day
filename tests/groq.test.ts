import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GenerateOptions } from "@/lib/providers/client";

// The Groq client keeps per-model token buckets at module level, so every test loads a fresh copy.
async function loadGroq() {
  vi.resetModules();
  return import("@/lib/providers/groq");
}

const opts: GenerateOptions = {
  system: "You are a test.",
  prompt: "Say hi.",
  schema: { type: "OBJECT", properties: { hi: { type: "STRING" } }, required: ["hi"] },
  maxTokens: 100,
};

const ok = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }), {
    status: 200,
    headers: { "x-ratelimit-limit-tokens": "8000", "x-ratelimit-remaining-tokens": "7000" },
  });
const fail = (status: number, body = "error") => new Response(body, { status });

/** The model each fetch call asked for, and its parsed request body. */
const calls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string) as Record<string, unknown>);

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("GROQ_API_KEY", "test-key");
  vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
  vi.stubEnv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-20b");
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("groqJSON", () => {
  it("returns parsed JSON from the primary model, sending the key only in the Authorization header", async () => {
    const { groqJSON } = await loadGroq();
    fetchMock.mockResolvedValueOnce(ok('{"hi":"there"}'));
    await expect(groqJSON(opts)).resolves.toEqual({ hi: "there" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    expect(calls(fetchMock)[0]!.model).toBe("openai/gpt-oss-120b");
  });

  it("asks gpt-oss models for strict JSON-schema output with low reasoning effort", async () => {
    const { groqJSON } = await loadGroq();
    fetchMock.mockResolvedValueOnce(ok('{"hi":"x"}'));
    await groqJSON(opts);
    const body = calls(fetchMock)[0]!;
    expect((body.response_format as { type: string }).type).toBe("json_schema");
    expect(body.reasoning_effort).toBe("low");
    expect(body.max_completion_tokens).toBe(100);
  });

  it("falls back to JSON mode with the schema in the prompt for models without JSON-schema support", async () => {
    vi.stubEnv("GROQ_MODEL", "qwen/qwen3-32b");
    vi.stubEnv("GROQ_FALLBACK_MODEL", "qwen/qwen3-32b"); // same model: no fallback
    const { groqJSON, groqModels } = await loadGroq();
    expect(groqModels()).toEqual(["qwen/qwen3-32b"]);
    fetchMock.mockResolvedValueOnce(ok('{"hi":"x"}'));
    await groqJSON(opts);
    const body = calls(fetchMock)[0]!;
    expect((body.response_format as { type: string }).type).toBe("json_object");
    expect(body.reasoning_effort).toBeUndefined();
    const system = (body.messages as { role: string; content: string }[])[0]!.content;
    expect(system).toContain("JSON Schema");
  });

  it("switches to the fallback model when the primary is rate-limited (429)", async () => {
    const { groqJSON } = await loadGroq();
    fetchMock
      .mockResolvedValueOnce(fail(429, "Rate limit reached. Limit 8000, Used 7900, Requested 900. Please try again in 9s."))
      .mockResolvedValueOnce(ok('{"hi":"from fallback"}'));
    await expect(groqJSON(opts)).resolves.toEqual({ hi: "from fallback" });
    expect(calls(fetchMock).map((b) => b.model)).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  });

  it("moves on to the other model when one returns an empty reply", async () => {
    const { groqJSON } = await loadGroq();
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "length" }] }), { status: 200 }),
      )
      .mockResolvedValueOnce(ok('{"hi":"ok"}'));
    await expect(groqJSON(opts)).resolves.toEqual({ hi: "ok" });
    expect(calls(fetchMock).map((b) => b.model)).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  });

  it("stops immediately on a bad key (401) instead of retrying every model", async () => {
    const { groqJSON } = await loadGroq();
    fetchMock.mockResolvedValue(fail(401, "invalid api key"));
    await expect(groqJSON(opts)).rejects.toThrow(/401/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses to run without an API key, without calling the network", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    const { groqJSON } = await loadGroq();
    await expect(groqJSON(opts)).rejects.toThrow(/GROQ_API_KEY/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tolerates code fences around the JSON", async () => {
    const { groqJSON } = await loadGroq();
    fetchMock.mockResolvedValueOnce(ok('```json\n{"hi":"fenced"}\n```'));
    await expect(groqJSON(opts)).resolves.toEqual({ hi: "fenced" });
  });
});
