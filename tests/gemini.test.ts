import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { LLMError, type GenerateOptions } from "@/lib/providers/client";
import { geminiJSON, geminiModel } from "@/lib/providers/gemini";

const opts: GenerateOptions = {
  system: "You are a test.",
  prompt: "Say hi.",
  schema: { type: "OBJECT", properties: { hi: { type: "STRING" } }, required: ["hi"] },
  maxTokens: 100,
};

/** A generateContent reply whose first candidate has these parts. */
const reply = (parts: { text?: string; thought?: boolean }[], finishReason = "STOP") =>
  new Response(JSON.stringify({ candidates: [{ content: { parts }, finishReason }] }), { status: 200 });
const fail = (status: number, body = "error") => new Response(body, { status });

/** The parsed request body of each fetch call. */
const bodies = (fetchMock: Mock<typeof fetch>) =>
  fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string) as Record<string, Record<string, unknown>>);

let fetchMock: Mock<typeof fetch>;

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "gem-key");
  vi.stubEnv("GEMINI_MODEL", "");
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("geminiModel", () => {
  it("defaults to gemini-2.5-flash and honours GEMINI_MODEL", () => {
    expect(geminiModel()).toBe("gemini-2.5-flash");
    vi.stubEnv("GEMINI_MODEL", "gemini-3-pro");
    expect(geminiModel()).toBe("gemini-3-pro");
  });
});

describe("geminiJSON", () => {
  it("refuses to call out without a key", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(geminiJSON(opts)).rejects.toThrow("GEMINI_API_KEY is not set");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the key in a header (never the URL) and asks for schema-shaped JSON", async () => {
    fetchMock.mockResolvedValueOnce(reply([{ text: '{"hi":"there"}' }]));
    await expect(geminiJSON({ ...opts, temperature: 0.1 })).resolves.toEqual({ hi: "there" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent");
    expect(url).not.toContain("gem-key");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("gem-key");
    const body = bodies(fetchMock)[0]!;
    expect(body.systemInstruction).toEqual({ parts: [{ text: "You are a test." }] });
    expect(body.generationConfig).toMatchObject({
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: opts.schema,
      thinkingConfig: { thinkingBudget: 0 },
    });
  });

  it("sets the thinking level per model family, and none for models without one", async () => {
    const config = async (model: string) => {
      vi.stubEnv("GEMINI_MODEL", model);
      fetchMock.mockResolvedValueOnce(reply([{ text: "{}" }]));
      await geminiJSON(opts);
      return bodies(fetchMock).at(-1)!.generationConfig!;
    };
    expect((await config("gemini-3-flash")).thinkingConfig).toEqual({ thinkingLevel: "low" });
    expect((await config("gemini-2.5-flash-lite")).thinkingConfig).toBeUndefined();
    expect((await config("gemini-2.0-flash")).temperature).toBe(0.4);
  });

  it("skips thought parts and joins the answer parts", async () => {
    fetchMock.mockResolvedValueOnce(reply([{ text: "thinking…", thought: true }, { text: '{"hi":' }, { text: '"joined"}' }]));
    await expect(geminiJSON(opts)).resolves.toEqual({ hi: "joined" });
  });

  it("retries an empty reply once, then names the finish reason", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => Promise.resolve(reply([{ text: "only a thought", thought: true }], "MAX_TOKENS")));
    const result = geminiJSON(opts).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1200);
    expect(((await result) as LLMError).message).toBe("Empty response (MAX_TOKENS)");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports a reply with no candidate at all", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() => Promise.resolve(new Response("{}", { status: 200 })));
    const result = geminiJSON(opts).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1200);
    expect(((await result) as LLMError).message).toBe("Empty response (no candidate)");
  });

  it("does not retry a client error such as a bad key", async () => {
    fetchMock.mockResolvedValueOnce(fail(403, "API key not valid"));
    const err = await geminiJSON(opts).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LLMError);
    expect((err as LLMError).status).toBe(403);
    expect((err as LLMError).message).toBe("Gemini 403: API key not valid");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries once after a rate limit, then succeeds", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(fail(429)).mockResolvedValueOnce(reply([{ text: '{"hi":"again"}' }]));
    const result = geminiJSON(opts);
    await vi.advanceTimersByTimeAsync(1200);
    await expect(result).resolves.toEqual({ hi: "again" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up after two attempts on server errors, keeping the last error", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(fail(500, "first")).mockResolvedValueOnce(fail(503, "second"));
    const result = geminiJSON(opts).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1200);
    const err = (await result) as LLMError;
    expect(err.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("retries network failures and wraps a non-Error rejection", async () => {
    vi.useFakeTimers();
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed")).mockRejectedValueOnce("socket hang up");
    const result = geminiJSON(opts).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1200);
    const err = (await result) as LLMError;
    expect(err).toBeInstanceOf(LLMError);
    expect(err.message).toBe("socket hang up");
  });

  it("stops at once when the caller aborts, rethrowing the caller's reason", async () => {
    const controller = new AbortController();
    const reason = new Error("client went away");
    fetchMock.mockImplementationOnce(() => {
      controller.abort(reason);
      return Promise.reject(new DOMException("aborted", "AbortError"));
    });
    await expect(geminiJSON({ ...opts, signal: controller.signal })).rejects.toBe(reason);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("provider routing", () => {
  it("routes to Gemini only when it is the sole key, and reports its model", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    const { activeModel, generateJSON, modelLabel } = await import("@/lib/providers");
    expect(activeModel()).toBe("gemini-2.5-flash");
    expect(modelLabel()).toBe("gemini-2.5-flash");
    fetchMock.mockResolvedValueOnce(reply([{ text: '{"via":"gemini"}' }]));
    await expect(generateJSON(opts)).resolves.toEqual({ via: "gemini" });
    expect(String(fetchMock.mock.calls[0]![0])).toContain("generativelanguage.googleapis.com");
  });

  it("routes to Groq when its key is set", async () => {
    vi.stubEnv("GROQ_API_KEY", "groq-key");
    const { generateJSON } = await import("@/lib/providers");
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: '{"via":"groq"}' }, finish_reason: "stop" }] }), { status: 200 }),
    );
    await expect(generateJSON(opts)).resolves.toEqual({ via: "groq" });
    expect(String(fetchMock.mock.calls[0]![0])).toContain("api.groq.com");
  });
});
