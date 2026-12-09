import { afterEach, describe, expect, it, vi } from "vitest";
import { activeModel, activeProvider, modelLabel } from "@/lib/providers";

afterEach(() => vi.unstubAllEnvs());

describe("model provider selection", () => {
  it("uses Groq when its key is set, and shows the fallback chain", () => {
    vi.stubEnv("GROQ_API_KEY", "k");
    vi.stubEnv("GEMINI_API_KEY", "g");
    vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
    vi.stubEnv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-20b");
    expect(activeProvider()).toBe("groq");
    expect(activeModel()).toBe("openai/gpt-oss-120b");
    expect(modelLabel()).toBe("openai/gpt-oss-120b → openai/gpt-oss-20b");
  });

  it("falls back to Gemini only when there is no Groq key", () => {
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "g");
    expect(activeProvider()).toBe("gemini");
  });

  it("reports offline mode (no provider, no model) when no key is set", () => {
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(activeProvider()).toBeNull();
    expect(activeModel()).toBeNull();
    expect(modelLabel()).toBeNull();
  });
});
