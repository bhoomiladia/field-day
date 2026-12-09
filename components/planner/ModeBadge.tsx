// Shows whether the agents run on a model (and which) or on the offline rule-based fallback.

export interface ModeInfo {
  mode: "ai" | "offline";
  provider: "groq" | "gemini" | null;
  model: string | null;
}

export function ModeBadge({ mode }: { mode: ModeInfo | null }) {
  if (!mode) return null;
  return mode.mode === "ai" ? (
    <span className="chip max-w-[60%] text-rise" title={`Agents run on ${mode.provider === "gemini" ? "Google Gemini" : "Groq"}: ${mode.model}`}>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rise" aria-hidden /> <span className="truncate">{mode.provider === "gemini" ? "Gemini" : "Groq"} · {mode.model}</span>
    </span>
  ) : (
    <span className="chip text-amber" title="No model key configured: rule-based agents are used">
      Offline agents
    </span>
  );
}
