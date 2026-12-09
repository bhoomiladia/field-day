import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrast, hexToRgb } from "@/lib/color";
import { site } from "@/lib/landing";
import { LIVE_URL, REPO_URL, linkProps } from "@/lib/links";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

describe("landing content", () => {
  it("every in-page nav link points at a section that exists", () => {
    const sources = ["components/site/sections/story.tsx", "components/site/sections/closing.tsx"].map(read).join("\n");
    for (const { href } of site.nav) {
      expect(href.startsWith("#")).toBe(true);
      expect(sources).toContain(`id="${href.slice(1)}"`);
    }
  });

  it("the hero images it references are in /public", () => {
    for (const src of [site.hero.artImage]) {
      expect(existsSync(join(root, "public", src))).toBe(true);
    }
  });

  it("stats are finite, non-negative numbers so the counters can animate to them", () => {
    expect(site.stats.length).toBeGreaterThan(0);
    for (const s of site.stats) {
      expect(Number.isFinite(s.value)).toBe(true);
      expect(s.value).toBeGreaterThanOrEqual(0);
      expect(s.label.length).toBeGreaterThan(0);
    }
  });

  it("shows the same rule checks the validators enforce, and names all three agents", () => {
    expect(site.ruleChecks.length).toBe(8);
    const roles = site.features.map((f) => f.role);
    expect(roles).toEqual(["Mastermind", "Workhorse", "Devil's Advocate"]);
  });

  it("primary calls to action lead to the planner", () => {
    expect(site.hero.primaryCta.href).toBe("/app");
    expect(site.cta.button.href).toBe("/app");
  });
});

describe("links", () => {
  it("opens external links in a new tab without leaking the opener", () => {
    expect(linkProps("https://github.com/x")).toEqual({ href: "https://github.com/x", target: "_blank", rel: "noopener noreferrer" });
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

  // Theme colours, read straight from the stylesheet so the test fails if someone makes text unreadable.
  const css = read("app/globals.css");
  const token = (name: string) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{3,6})`, "i"))![1];

  it("body text and muted text meet WCAG AA (4.5:1) on both page backgrounds", () => {
    for (const bg of [token("bg"), token("bg-2")]) {
      expect(contrast(token("ink"), bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(token("muted"), bg)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("button text meets WCAG AA on the primary button colour", () => {
    expect(contrast(token("on-a1"), token("a1"))).toBeGreaterThanOrEqual(4.5);
  });
});
