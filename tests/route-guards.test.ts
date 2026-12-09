import { afterEach, describe, expect, it, vi } from "vitest";
import type { RunOptions } from "@/lib/orchestrator";
import type { AgentEvent, EventInput, ModeResponse } from "@/lib/types";

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const valid = (extra: Record<string, unknown> = {}) => ({
  eventType: "Birthday party",
  date: inDays(20),
  budget: 25000,
  guests: 35,
  currency: "INR",
  offline: true,
  ...extra,
});

type Trio = (input: EventInput, today: string, opts: RunOptions) => AsyncGenerator<AgentEvent>;

/** A fresh copy of the route (its limiters and in-flight count are module state), optionally with a stand-in runTrio. */
async function load(trio?: Trio) {
  vi.resetModules();
  vi.doMock("next/server", () => ({ connection: () => Promise.resolve() }));
  if (trio) vi.doMock("@/lib/orchestrator", () => ({ runTrio: trio }));
  else vi.doUnmock("@/lib/orchestrator");
  return import("@/app/api/plan/route");
}

function post(body: unknown, headers: Record<string, string> = {}, signal?: AbortSignal): Request {
  return new Request("http://localhost/api/plan", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": "10.1.0.1", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
    signal,
  });
}

/** A run that says one thing, then waits until it is aborted. */
const hanging: Trio = async function* (_input, _today, opts) {
  yield { type: "status", agent: "mastermind", message: "Thinking" };
  await new Promise((_resolve, reject) => opts.signal?.addEventListener("abort", () => reject(opts.signal?.reason)));
};

const errorOf = async (res: Response) => ((await res.json()) as { error: string }).error;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.doUnmock("next/server");
  vi.doUnmock("@/lib/orchestrator");
});

describe("GET /api/plan", () => {
  it("reports offline mode without a key, privately cached", async () => {
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    const { GET } = await load();
    const res = await GET();
    expect((await res.json()) as ModeResponse).toEqual({ mode: "offline", provider: null, model: null });
    expect(res.headers.get("cache-control")).toBe("private, max-age=300");
  });

  it("reports the provider and model when a key is set, never the key", async () => {
    vi.stubEnv("GROQ_API_KEY", "secret-key");
    vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
    const { GET } = await load();
    const text = await (await GET()).text();
    expect(JSON.parse(text)).toEqual({ mode: "ai", provider: "groq", model: "openai/gpt-oss-120b" });
    expect(text).not.toContain("secret-key");
  });
});

describe("POST /api/plan request checks", () => {
  it("refuses anything that is not JSON (415), so no plain form can post here", async () => {
    const { POST } = await load();
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]) {
      const res = await POST(post(valid(), { "content-type": type }));
      expect(res.status).toBe(415);
    }
  });

  it("refuses requests the browser marks as cross-site (403), and allows same-origin and typed-in ones", async () => {
    const { POST } = await load();
    for (const site of ["cross-site", "same-site"]) {
      const res = await POST(post(valid(), { "sec-fetch-site": site }));
      expect(res.status).toBe(403);
      expect(await errorOf(res)).toBe("Cross-site requests are not allowed.");
    }
    for (const site of ["same-origin", "none"]) {
      const res = await POST(post(valid(), { "sec-fetch-site": site, "x-real-ip": `10.2.0.${site.length}` }));
      expect(res.status).toBe(200);
      await res.body?.cancel();
    }
  });

  it("cuts off a chunked upload once it passes the size cap, without a content-length", async () => {
    const { POST, MAX_BODY_BYTES } = await load();
    const chunk = new TextEncoder().encode(" ".repeat(1024));
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled++;
        c.enqueue(chunk);
      },
    });
    const req = new Request("http://localhost/api/plan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      duplex: "half",
    } as RequestInit);
    const res = await POST(req);
    expect(res.status).toBe(413);
    // It stopped reading just past the cap instead of buffering the whole upload.
    expect(pulled).toBeLessThan(MAX_BODY_BYTES / 1024 + 4);
  });

  it("treats an empty body as missing JSON", async () => {
    const { POST } = await load();
    const res = await POST(new Request("http://localhost/api/plan", { method: "POST", headers: { "content-type": "application/json" } }));
    expect(res.status).toBe(400);
    expect(await errorOf(res)).toBe("Send the event details as JSON.");
  });

  it("uses the server's date when the browser's is more than a day off", async () => {
    const seen: string[] = [];
    const { POST } = await load(async function* (input, today) {
      seen.push(today);
      yield { type: "status", agent: "mastermind", message: input.eventType };
    });
    const res = await POST(post(valid({ today: "2001-01-01" })));
    await res.text();
    expect(seen).toEqual([new Date().toISOString().slice(0, 10)]);
  });
});

describe("POST /api/plan limits", () => {
  it("keys the rate limit on the proxy's address, not a spoofed first x-forwarded-for entry", async () => {
    const { POST } = await load();
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      const headers = { "x-real-ip": "", "x-forwarded-for": `203.0.113.${i}, 198.51.100.7` };
      const res = await POST(post(valid({ guests: 40 + i }), headers));
      statuses.push(res.status);
      await res.body?.cancel();
    }
    expect(statuses.slice(0, 6).every((s) => s === 200)).toBe(true);
    expect(statuses[6]).toBe(429);
  });

  it("caps runs streaming at once (503), and frees a slot when a client disconnects", async () => {
    const { POST } = await load(hanging);
    const clients = Array.from({ length: 8 }, () => new AbortController());
    const open: Response[] = [];
    for (const [i, c] of clients.entries()) {
      const res = await POST(post(valid({ guests: 50 + i }), { "x-real-ip": `10.3.0.${i}` }, c.signal));
      expect(res.status).toBe(200);
      open.push(res);
    }
    const busy = await POST(post(valid({ guests: 99 }), { "x-real-ip": "10.3.1.1" }));
    expect(busy.status).toBe(503);
    expect(await errorOf(busy)).toBe("The planner is busy right now. Try again in a minute.");

    clients[0]!.abort(new Error("tab closed"));
    await open[1]!.body?.cancel("navigated away");
    await vi.waitFor(async () => {
      const res = await POST(post(valid({ guests: 98 }), { "x-real-ip": "10.3.1.2" }));
      expect(res.status).toBe(200);
      await res.body?.cancel();
    });
    for (const c of clients) c.abort();
  });

  it("reports a failed run as a final error line, and does not cache it", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let runs = 0;
    const { POST } = await load(async function* () {
      runs++;
      yield { type: "status", agent: "mastermind", message: "Starting" };
      throw new Error("boom");
    });
    for (let i = 0; i < 2; i++) {
      const lines = (await (await POST(post(valid(), { "x-real-ip": `10.4.0.${i}` }))).text()).trim().split("\n");
      expect(JSON.parse(lines.at(-1)!)).toEqual({ type: "error", message: "Planning failed. Please try again." });
    }
    expect(runs).toBe(2);
    expect(error).toHaveBeenCalledWith("[field-day] run failed:", expect.any(Error));
  });

  it("replays a cached run with a note, and stops the replay when the client leaves", async () => {
    const { POST } = await load();
    const first = await POST(post(valid()));
    await first.text();
    const ctrl = new AbortController();
    const replay = await POST(post(valid(), {}, ctrl.signal));
    const reader = replay.body!.getReader();
    const { value } = await reader.read();
    expect(new TextDecoder().decode(value)).toContain("replaying the checked plan");
    ctrl.abort();
    await reader.cancel();
  });
});
