import { describe, expect, it } from "vitest";
import { MAX_BODY_BYTES, POST } from "@/app/api/plan/route";
import type { AgentEvent } from "@/lib/types";

const TODAY = new Date().toISOString().slice(0, 10);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function post(body: unknown, headers: Record<string, string> = {}): Request {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Request("http://localhost/api/plan", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": headers.ip ?? "10.0.0.1", ...headers },
    body: text,
  });
}

async function events(res: Response): Promise<AgentEvent[]> {
  const text = await res.text();
  return text
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as AgentEvent);
}

const valid = (extra: Record<string, unknown> = {}) => ({
  eventType: "Birthday party",
  date: inDays(20),
  budget: 25000,
  guests: 35,
  currency: "INR",
  today: TODAY,
  offline: true, // offline agents: no API key or network needed
  ...extra,
});

describe("POST /api/plan", () => {
  it("rejects a body that is not JSON", async () => {
    const res = await POST(post("not json"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/JSON/);
  });

  it("rejects a JSON array or null instead of an object", async () => {
    expect((await POST(post([1, 2]))).status).toBe(400);
    expect((await POST(post("null"))).status).toBe(400);
  });

  it("refuses oversized bodies before parsing them", async () => {
    const big = JSON.stringify({ ...valid(), notes: "x".repeat(MAX_BODY_BYTES) });
    expect((await POST(post(big))).status).toBe(413);
    // a lying content-length header is caught too
    expect((await POST(post(valid(), { "content-length": String(MAX_BODY_BYTES + 1) }))).status).toBe(413);
  });

  it("returns a readable error for invalid event details", async () => {
    const res = await POST(post(valid({ budget: -5 })));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(typeof body.error).toBe("string");
    expect(body.field).toBe("budget"); // lets the form mark the right field invalid
  });

  it("streams the agent hand-offs as NDJSON and ends with a checked plan", async () => {
    const res = await POST(post(valid({ guests: 41 }), { ip: "10.0.0.2" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const ev = await events(res);
    expect(ev[0]?.type).toBe("status");
    expect(ev.some((e) => e.type === "brief")).toBe(true);
    expect(ev.some((e) => e.type === "review")).toBe(true);
    expect(ev.at(-1)?.type).toBe("final");
  });

  it("replays an identical request from the cache instead of running the agents again", async () => {
    const body = valid({ guests: 42 });
    const first = await events(await POST(post(body, { ip: "10.0.0.3" })));
    const again = await events(await POST(post(body, { ip: "10.0.0.3" })));
    expect(again[0]).toMatchObject({ type: "status" });
    expect((again[0] as { message: string }).message).toMatch(/replaying/i);
    expect(again.at(-1)).toEqual(first.at(-1));
  }, 20_000);

  it("rate-limits new plans from one address", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 8; i++) {
      const res = await POST(post(valid({ guests: 100 + i }), { ip: "10.0.0.9" }));
      statuses.push(res.status);
      await res.body?.cancel();
    }
    expect(statuses).toContain(429);
    expect(statuses.slice(0, 6).every((s) => s === 200)).toBe(true);
  });
});
