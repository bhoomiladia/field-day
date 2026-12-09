import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { INK, MUTED } from "@/components/site/palette";
import { AGENT_META } from "@/lib/agent-meta";
import { contrast, hexToRgb } from "@/lib/color";
import { site } from "@/lib/landing";
import { LIVE_URL, NEW_TAB_NOTE, REPO_URL, isExternal, linkProps } from "@/lib/links";
import { AGENT_NAMES } from "@/lib/types";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("landing content", () => {
  it("every in-page nav link points at a section that exists", () => {
    const sources = ["components/site/sections/story.tsx", "components/site/sections/closing.tsx"].map(read).join("\n");
    for (const { href } of [...site.nav, site.navSecondary]) {
      expect(href.startsWith("#")).toBe(true);
      expect(sources).toContain(`id="${href.slice(1)}"`);
    }
  });

  it("the hero images it references are in /public", () => {
    expect(existsSync(join(root, "public", site.hero.artImage))).toBe(true);
  });

  it("stats are finite, non-negative numbers so the counters can animate to them", () => {
    expect(site.stats.length).toBeGreaterThan(0);
    for (const s of site.stats) {
      expect(Number.isFinite(s.value)).toBe(true);
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.label.length).toBeGreaterThan(0);
    }
  });

  it("shows the same rule checks the validators enforce, and one feature row per agent", () => {
    expect(site.ruleChecks.length).toBe(8);
    expect(site.features.map((f) => f.agent)).toEqual([...AGENT_NAMES]);
    expect(site.features.map((f) => AGENT_META[f.agent].alias)).toEqual(["Mastermind", "Workhorse", "Devil's Advocate"]);
  });

  it("primary calls to action lead to the planner", () => {
    expect(site.hero.primaryCta.href).toBe("/app");
    expect(site.cta.button.href).toBe("/app");
  });

  it("describes data handling accurately: no database, but a short in-memory replay cache", () => {
    const answer = site.faq.find((f) => f.q === "Do you store my details?")?.a ?? "";
    expect(answer).toContain("15 minutes");
    expect(answer).not.toMatch(/stores nothing/i);
  });
});

describe("links", () => {
  it("opens external links in a new tab without leaking the opener", () => {
    expect(linkProps("https://github.com/x")).toEqual({ href: "https://github.com/x", target: "_blank", rel: "noopener noreferrer" });
    expect(isExternal("https://github.com/x")).toBe(true);
    expect(NEW_TAB_NOTE).toContain("opens in a new tab");
  });
  it("links the source code from the footer, opening safely in a new tab", () => {
    const code = site.footer.links.find((l) => l.href === REPO_URL);
    expect(code?.label).toBe("Source code");
    expect(linkProps(REPO_URL)).toMatchObject({ target: "_blank", rel: "noopener noreferrer" });
  });
  it("points the live site and the README at the same deployment", () => {
    expect(new URL(LIVE_URL).protocol).toBe("https:");
    expect(read("README.md")).toContain(LIVE_URL);
    expect(read("README.md")).toContain(REPO_URL);
  });
  it("keeps internal links in the same tab", () => {
    expect(linkProps("/app")).toEqual({ href: "/app" });
    expect(linkProps("#faq")).toEqual({ href: "#faq" });
    expect(isExternal("/app")).toBe(false);
  });
});

describe("colour helpers", () => {
  it("parses long and short hex", () => {
    expect(hexToRgb("#ffffff")).toEqual([1, 1, 1]);
    expect(hexToRgb("#000")).toEqual([0, 0, 0]);
    expect(hexToRgb(" #3e6b34 ").map((c) => Math.round(c * 255))).toEqual([62, 107, 52]);
  });
  it("returns black for bad input instead of NaN", () => {
    expect(hexToRgb("not-a-colour")).toEqual([0, 0, 0]);
    expect(hexToRgb("")).toEqual([0, 0, 0]);
  });
  it("computes WCAG contrast ratios", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#777777")).toBe(1);
  });
});

describe("theme contrast (WCAG AA, 4.5:1 for text)", () => {
  // Theme colours, read straight from the stylesheet so the test fails if someone makes text unreadable.
  const css = read("app/globals.css");
  const token = (name: string) => {
    const hex = new RegExp(`--${name}:\\s*(#[0-9a-f]{3,6})\\b`, "i").exec(css)?.[1];
    if (!hex) throw new Error(`--${name} is not a hex colour in app/globals.css`);
    return hex;
  };
  /** `top` at `alpha` over `bottom`, as the browser composites a Tailwind `/10` tint. */
  const over = (top: string, alpha: number, bottom: string) => {
    const [t, b] = [hexToRgb(top), hexToRgb(bottom)];
    const channel = (n: 0 | 1 | 2) => Math.round((t[n] * alpha + b[n] * (1 - alpha)) * 255);
    return `#${[channel(0), channel(1), channel(2)].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
  };

  const surfaces = {
    bg: token("bg"),
    "bg-2": token("bg-2"),
    "bg-3": token("bg-3"),
    "fall/10 on bg": over(token("color-fall"), 0.1, token("bg")),
  };
  const textColours = [
    "ink",
    "muted",
    "color-sky",
    "color-rise",
    "color-fall",
    "color-amber",
    "color-mastermind",
    "color-workhorse",
    "color-devil",
  ];

  for (const name of textColours) {
    it(`--${name} is readable on every surface`, () => {
      for (const [surface, colour] of Object.entries(surfaces)) {
        expect(contrast(token(name), colour), `--${name} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  it("button text meets WCAG AA on the primary button colour", () => {
    expect(contrast(token("on-a1"), token("a1"))).toBeGreaterThanOrEqual(4.5);
  });
  it("white avatar letters are readable on each agent colour", () => {
    for (const name of ["color-mastermind", "color-workhorse", "color-devil"]) {
      expect(contrast("#ffffff", token(name))).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("the input focus ring (--a1) is a visible non-text contrast (3:1) on every surface", () => {
    for (const colour of Object.values(surfaces)) expect(contrast(token("a1"), colour)).toBeGreaterThanOrEqual(3);
  });
  it("the colours JavaScript animates between match the stylesheet", () => {
    expect(INK).toBe(token("ink"));
    expect(MUTED).toBe(token("muted"));
  });
});
