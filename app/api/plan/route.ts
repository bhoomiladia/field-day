// POST /api/plan: validates the event, runs the three agents, and streams every hand-off as NDJSON.
// GET /api/plan: whether the agents run on a model (and which one) or offline.

import { connection } from "next/server";
import { createRateLimiter, TtlCache } from "@/lib/cache";
import { daysBetween, isValidDate } from "@/lib/format";
import { validateInput } from "@/lib/input";
import { runTrio } from "@/lib/orchestrator";
import { activeModel, activeProvider } from "@/lib/providers";
import { wait } from "@/lib/providers/client";
import type { AgentEvent, ApiError, EventInput, ModeResponse } from "@/lib/types";

// Up to ~13 model calls per plan (Groq is fast, but retries on rate limits add time); give the run room to finish.
export const maxDuration = 300;

/** The form sends well under 1 KB; anything bigger is rejected while it is still being read. */
export const MAX_BODY_BYTES = 8_192;

// Best-effort, per-instance limits (see lib/cache.ts). Several instances would need a shared store.
const WINDOW_MS = 10 * 60_000;
const PER_CLIENT_LIMIT = 6; // new plans per client per window…
const GLOBAL_LIMIT = 60; // …and per instance, whatever the client
const MAX_IN_FLIGHT = 8; // runs streaming at once
const REPLAY_TTL_MS = 15 * 60_000; // an identical request within 15 minutes is replayed, not re-run
const REPLAY_MAX_ENTRIES = 50;
const REPLAY_GAP_MS = 120; // keeps a replay watchable in the agent room (~2 s for a whole run)
const MODE_CACHE = "private, max-age=300";

const perClient = createRateLimiter({ limit: PER_CLIENT_LIMIT, windowMs: WINDOW_MS });
const perInstance = createRateLimiter({ limit: GLOBAL_LIMIT, windowMs: WINDOW_MS, maxKeys: 1 });
let inFlight = 0;

// Replays are stored as the exact encoded NDJSON lines, so serving one does no JSON or UTF-8 work.
const replays = new TtlCache<Uint8Array[]>(REPLAY_MAX_ENTRIES, REPLAY_TTL_MS);
const encoder = new TextEncoder();
const line = (event: AgentEvent) => encoder.encode(JSON.stringify(event) + "\n");

/** A JSON error response. */
const fail = (status: number, error: string, field?: ApiError["field"]) => Response.json({ error, field } satisfies ApiError, { status });

/** GET: the agents' mode, for the badge on the form. */
export async function GET(): Promise<Response> {
  await connection();
  const provider = activeProvider();
  const body: ModeResponse = { mode: provider ? "ai" : "offline", provider, model: activeModel() };
  return Response.json(body, { headers: { "Cache-Control": MODE_CACHE } });
}

/**
 * Refuses requests a browser form on another site could send: anything that isn't JSON (so the
 * request can't be a CORS "simple request"), and anything the browser marks as cross-site.
 */
function refuse(req: Request): Response | null {
  const type = req.headers.get("content-type")?.toLowerCase() ?? "";
  if (!type.startsWith("application/json")) return fail(415, "Send the event details as JSON.");
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return fail(403, "Cross-site requests are not allowed.");
  return null;
}

/** Reads the body, stopping as soon as it passes MAX_BODY_BYTES (chunked uploads included). */
async function readText(req: Request): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** The JSON body as an object, or the error response to send. */
async function readBody(req: Request): Promise<Record<string, unknown> | Response> {
  const text = await readText(req);
  if (text === null) return fail(413, "That request is too large.");
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // not JSON: answered below
  }
  return fail(400, "Send the event details as JSON.");
}

/**
 * The client's address for rate limiting. x-real-ip and the last x-forwarded-for entry are set by
 * the proxy in front of the app; the first x-forwarded-for entry is whatever the client sent, so it
 * is never trusted.
 */
function clientAddress(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  const forwarded = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  return real || forwarded || "unknown";
}

/** Use the browser's local date (so "today" matches the user), if it is within a day of the server's. */
function pickToday(clientToday: unknown): string {
  const server = new Date().toISOString().slice(0, 10);
  const c = typeof clientToday === "string" ? clientToday : "";
  return isValidDate(c) && Math.abs(daysBetween(server, c)) <= 1 ? c : server;
}

/** What one stream serves: a replay of a cached run, or a new run. */
interface RunPlan {
  input: EventInput;
  today: string;
  forceOffline: boolean;
  key: string;
  cached: Uint8Array[] | undefined;
}

/** Streams the run's events, caching a complete run for replay. Stops quietly when the client goes away. */
function streamRun(plan: RunPlan, clientSignal: AbortSignal): ReadableStream<Uint8Array> {
  const abort = new AbortController();
  const stop = () => abort.abort(clientSignal.reason);
  clientSignal.addEventListener("abort", stop, { once: true });
  inFlight++;

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        if (plan.cached) {
          controller.enqueue(
            line({
              type: "status",
              agent: "mastermind",
              message: "Same request as a few minutes ago: replaying the checked plan, with no new model calls.",
            }),
          );
          for (const chunk of plan.cached) {
            controller.enqueue(chunk);
            await wait(REPLAY_GAP_MS, abort.signal);
          }
          return;
        }
        const chunks: Uint8Array[] = [];
        let last: AgentEvent | undefined;
        for await (const event of runTrio(plan.input, plan.today, { forceOffline: plan.forceOffline, signal: abort.signal })) {
          const chunk = line(event);
          chunks.push(chunk);
          last = event;
          controller.enqueue(chunk);
        }
        // Only complete runs are worth replaying.
        if (last?.type === "final") replays.set(plan.key, chunks);
      } catch (err) {
        if (abort.signal.aborted) return; // the client left: nothing to report
        console.error("[field-day] run failed:", err);
        controller.enqueue(line({ type: "error", message: "Planning failed. Please try again." }));
      } finally {
        inFlight--;
        clientSignal.removeEventListener("abort", stop);
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel(reason) {
      abort.abort(reason);
    },
  });
}

/** POST: validate, rate-limit, then stream the agents' run (or a replay of an identical recent run). */
export async function POST(req: Request): Promise<Response> {
  const refused = refuse(req);
  if (refused) return refused;
  const body = await readBody(req);
  if (body instanceof Response) return body;

  const today = pickToday(body.today);
  const checked = validateInput(body, today);
  if (!checked.ok) return fail(400, checked.error, checked.field);

  const forceOffline = body.offline === true;
  const key = JSON.stringify([checked.input, today, forceOffline]);
  const cached = replays.get(key);

  // Replays cost no model calls, so only new runs count against the limits.
  if (!cached) {
    if (perClient(clientAddress(req)) || perInstance("*")) return fail(429, "Too many plans in a short time. Try again in a few minutes.");
    if (inFlight >= MAX_IN_FLIGHT) return fail(503, "The planner is busy right now. Try again in a minute.");
  }

  const stream = streamRun({ input: checked.input, today, forceOffline, key, cached }, req.signal);
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
