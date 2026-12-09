import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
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
const calls = (fetchMock: Mock<typeof fetch>) =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string) as Record<string, unknown>);

let fetchMock: Mock<typeof fetch>;
let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubEnv("GROQ_API_KEY", "test-key");
  vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
  vi.stubEnv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-20b");
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.restoreAllMocks();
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

describe("groqJSON waits and failures", () => {
  afterEach(() => vi.useRealTimers());

  /** Starts a request and lets `ms` of fake time pass. */
  async function runFor(groqJSON: (o: GenerateOptions) => Promise<unknown>, ms: number, o: GenerateOptions = opts) {
    const result = groqJSON(o).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(ms);
    return result;
  }

  it("waits for the 429's own hint (in ms or s), plus a margin and backoff, before retrying a single model", async () => {
    vi.stubEnv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-120b");
    vi.useFakeTimers();
    for (const [hint, waitMs] of [
      // hint + 150 ms margin + 400 ms first backoff
      ["try again in 600ms", 1150],
      ["try again in 1.5s", 2050],
    ] as const) {
      const { groqJSON } = await loadGroq();
      fetchMock.mockReset();
      fetchMock.mockResolvedValueOnce(fail(429, `Rate limit reached. ${hint}.`)).mockResolvedValueOnce(ok('{"hi":"later"}'));
      const result = groqJSON(opts);
      await vi.advanceTimersByTimeAsync(waitMs - 10);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(20);
      await expect(result).resolves.toEqual({ hi: "later" });
    }
  });

  it("falls back to Retry-After, then to a default wait, when the body has no hint", async () => {
    vi.stubEnv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-120b");
    vi.useFakeTimers();
    const { groqJSON } = await loadGroq();
    fetchMock
      .mockResolvedValueOnce(new Response("slow down", { status: 429, headers: { "retry-after": "2" } }))
      .mockResolvedValueOnce(fail(429, "slow down"))
      .mockResolvedValueOnce(ok('{"hi":"finally"}'));
    await expect(runFor(groqJSON, 10_000)).resolves.toEqual({ hi: "finally" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("reads the remaining budget from a 429 body that states the limit", async () => {
    vi.useFakeTimers();
    const { groqJSON } = await loadGroq();
    fetchMock
      .mockResolvedValueOnce(fail(429, "Limit 8000, Used 7900, Requested 1800. Please try again in 50ms."))
      .mockResolvedValueOnce(ok('{"hi":"fallback"}'));
    await expect(runFor(groqJSON, 1000)).resolves.toEqual({ hi: "fallback" });
    expect(calls(fetchMock).map((b) => b.model)).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  });

  it("stops at once on a forbidden key (403)", async () => {
    const { groqJSON } = await loadGroq();
    fetchMock.mockResolvedValue(fail(403, "project blocked"));
    await expect(groqJSON(opts)).rejects.toThrow(/403/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up once every model has failed outright, keeping the last error", async () => {
    const { groqJSON } = await loadGroq();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [] }), { status: 200 })).mockRejectedValueOnce("socket hang up");
    const err = (await groqJSON(opts).catch((e: unknown) => e)) as Error;
    expect(err.message).toBe("Groq openai/gpt-oss-20b: socket hang up");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("wraps network errors with the model name", async () => {
    const { groqJSON } = await loadGroq();
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(fail(500, "oops"));
    const err = (await groqJSON(opts).catch((e: unknown) => e)) as Error;
    expect(err.message).toBe("Groq openai/gpt-oss-20b 500: oops");
    expect(warnSpy).toHaveBeenCalledWith("[field-day] groq: Groq openai/gpt-oss-120b: fetch failed");
  });

  it("rethrows the caller's abort instead of trying another model", async () => {
    const { groqJSON } = await loadGroq();
    const ctrl = new AbortController();
    const reason = new Error("client left");
    fetchMock.mockImplementationOnce(() => {
      ctrl.abort(reason);
      return Promise.reject(new DOMException("aborted", "AbortError"));
    });
    await expect(groqJSON({ ...opts, signal: ctrl.signal })).rejects.toBe(reason);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("budgets the default output size when the caller sets none", async () => {
    const { groqJSON } = await loadGroq();
    fetchMock.mockResolvedValueOnce(ok('{"hi":"x"}'));
    await groqJSON({ system: "s", prompt: "p", schema: opts.schema });
    expect(calls(fetchMock)[0]!.max_completion_tokens).toBe(1500);
    expect(calls(fetchMock)[0]!.temperature).toBe(0.4);
  });
});
