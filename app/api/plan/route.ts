import { connection } from "next/server";
import { createRateLimiter, TtlCache } from "@/lib/cache";
import { activeModel, activeProvider, modelLabel } from "@/lib/llm";
import { runTrio } from "@/lib/orchestrator";
import type { AgentEvent } from "@/lib/types";
import { daysBetween, isValidDate } from "@/lib/format";
import { validateInput } from "@/lib/input";

// Up to ~13 model calls per plan (Groq is fast, but retries on rate limits add time); give the run room to finish.
export const maxDuration = 300;

// Best-effort, per-instance limits (see lib/cache.ts).
const RATE_LIMIT = 6; // new plans per IP...
const RATE_WINDOW_MS = 10 * 60_000; // ...per 10 minutes
const REPLAY_TTL_MS = 15 * 60_000; // an identical request within 15 minutes is replayed, not re-run
const REPLAY_MAX_ENTRIES = 50;
const REPLAY_GAP_MS = 120; // keeps a replay watchable in the agent room (~2 s for a whole run)
export const MAX_BODY_BYTES = 8_192; // the form sends well under 1 KB; anything bigger is rejected before parsing

const isRateLimited = createRateLimiter(RATE_LIMIT, RATE_WINDOW_MS);
// Replays are stored as the exact encoded NDJSON lines, so serving one does no JSON or UTF-8 work.
const replays = new TtlCache<Uint8Array[]>(REPLAY_MAX_ENTRIES, REPLAY_TTL_MS);
const encoder = new TextEncoder();
const line = (event: AgentEvent) => encoder.encode(JSON.stringify(event) + "\n");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Use the browser's local date (so "today" matches the user), if it is within a day of the server's. */
function pickToday(clientToday: unknown): string {
  const server = new Date().toISOString().slice(0, 10);
  const c = String(clientToday ?? "");
  return isValidDate(c) && Math.abs(daysBetween(server, c)) <= 1 ? c : server;
}

export async function GET() {
  await connection();
  const provider = activeProvider();
  return Response.json({ mode: provider ? "ai" : "offline", provider, model: activeModel(), models: modelLabel() });
}

/** Reads the JSON body, refusing oversized payloads before they are parsed. */
async function readBody(req: Request): Promise<{ body: Record<string, unknown> } | { status: number; error: string }> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return { status: 413, error: "That request is too large." };
  const text = await req.text();
  if (encoder.encode(text).byteLength > MAX_BODY_BYTES) return { status: 413, error: "That request is too large." };
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return { body: parsed as Record<string, unknown> };
  } catch {
    // fall through
  }
  return { status: 400, error: "Send the event details as JSON." };
}

export async function POST(req: Request) {
  const read = await readBody(req);
  if ("error" in read) return Response.json({ error: read.error }, { status: read.status });
  const { body } = read;

  const today = pickToday(body.today);
  const checked = validateInput(body, today);
  if (!checked.ok) return Response.json({ error: checked.error, field: checked.field }, { status: 400 });

  const forceOffline = body.offline === true;
  const key = JSON.stringify([checked.input, today, forceOffline]);
  const cached = replays.get(key);

  // Replays cost no model calls, so only new runs count against the rate limit.
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!cached && isRateLimited(ip)) return Response.json({ error: "Too many plans in a short time. Try again in a few minutes." }, { status: 429 });

  const stream = new ReadableStream({
    async start(controller) {
      try {
        if (cached) {
          controller.enqueue(line({ type: "status", agent: "mastermind", message: "Same request as a few minutes ago: replaying the checked plan, with no new model calls." }));
          for (const chunk of cached) {
            controller.enqueue(chunk);
            await sleep(REPLAY_GAP_MS);
          }
          return;
        }
        const chunks: Uint8Array[] = [];
        let last: AgentEvent | undefined;
        for await (const event of runTrio(checked.input, today, { forceOffline })) {
          const chunk = line(event);
          chunks.push(chunk);
          last = event;
          controller.enqueue(chunk);
        }
        // Only complete runs are worth replaying.
        if (last?.type === "final") replays.set(key, chunks);
      } catch (err) {
        console.error("[field-day] run failed:", err);
        controller.enqueue(line({ type: "error", message: "Planning failed. Please try again." }));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
