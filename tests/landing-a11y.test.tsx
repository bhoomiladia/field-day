// @vitest-environment jsdom
import { createElement } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { MotionGlobalConfig } from "motion/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { Navbar } from "@/components/site/chrome";
import { RotatingText } from "@/components/site/ui/primitives";
import { NEW_TAB_NOTE } from "@/lib/links";

// next/image needs the Next runtime: this test double renders a plain img with the same src, alt and class.
vi.mock("next/image", () => ({
  default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => createElement("img", { src, alt, className }),
}));
// Load the WebGL canvas synchronously instead of through next/dynamic.
vi.mock("@/components/site/clouds", async () => ({ Clouds: (await import("@/components/site/webgl")).CloudsCanvas }));
// Lenis drives real scrolling, which jsdom doesn't have.
vi.mock("lenis", () => ({
  default: class {
    destroy() {}
  },
}));

/** Runs axe on the rendered DOM. Colour contrast needs real layout, so it is checked against the theme in tests/landing.test.ts. */
async function a11yViolations(el: Element): Promise<string[]> {
  const r = await axe.run(el, { rules: { "color-contrast": { enabled: false } } });
  return r.violations.map((v) => `${v.id}: ${v.nodes.length} node(s) · ${v.help}`);
}

/* ---------------- browser APIs jsdom lacks ---------------- */

let reducedMotion = false;
const motionListeners = new Set<() => void>();

/** Flips the reduced-motion media query and tells its listeners, like the OS setting changing. */
function setReducedMotion(on: boolean) {
  reducedMotion = on;
  motionListeners.forEach((l) => l());
}

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

/** Whether the IntersectionObserver stub reports observed elements as on screen. */
let onScreen = false;

class IntersectionObserverStub extends Observer {
  private readonly callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    super();
    this.callback = callback;
  }
  override observe(target: Element = document.body) {
    if (onScreen)
      this.callback(
        [{ target, isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      );
  }
}

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
  vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
  vi.stubGlobal("ResizeObserver", Observer);
  window.matchMedia = (query: string) =>
    ({
      get matches() {
        return query.includes("prefers-reduced-motion") ? reducedMotion : false;
      },
      media: query,
      onchange: null,
      addEventListener: (_: string, l: () => void) => motionListeners.add(l),
      removeEventListener: (_: string, l: () => void) => motionListeners.delete(l),
      addListener: (l: () => void) => motionListeners.add(l),
      removeListener: (l: () => void) => motionListeners.delete(l),
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
  HTMLCanvasElement.prototype.getContext = () => null;
  window.scrollTo = vi.fn();
});

beforeEach(() => {
  setReducedMotion(false);
  onScreen = false;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/* ---------------- the landing page ---------------- */

describe("landing page structure", () => {
  it("has exactly one h1, and heading levels never skip", () => {
    const { container } = render(<Home />);
    const levels = Array.from(container.querySelectorAll("h1, h2, h3, h4, h5, h6")).map((h) => Number(h.tagName[1]));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    levels.forEach((level, n) => {
      if (n > 0) expect(level - (levels[n - 1] ?? 1)).toBeLessThanOrEqual(1);
    });
  });

  it("gives the h1 its plain text as the accessible name", () => {
    render(<Home />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Plans that hold, rain or shine.");
  });

  it("has a main landmark and names every navigation landmark", () => {
    render(<Home />);
    expect(screen.getByRole("main").id).toBe("content");
    const navs = screen.getAllByRole("navigation");
    expect(navs.map((n) => n.getAttribute("aria-label"))).toEqual(["Main", "Footer"]);
  });

  it("hides every decorative svg and canvas from assistive technology", () => {
    const { container } = render(<Home />);
    const graphics = Array.from(container.querySelectorAll("svg, canvas"));
    expect(graphics.length).toBeGreaterThan(0);
    for (const g of graphics) {
      const titled = g.querySelector("title") !== null;
      expect(titled || g.closest('[aria-hidden="true"]') !== null).toBe(true);
    }
  });

  it("opens external links safely and says they open a new tab", () => {
    const { container } = render(<Home />);
    const external = Array.from(container.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]'));
    expect(external.length).toBeGreaterThan(0);
    for (const a of external) {
      expect(a.rel).toContain("noopener");
      expect(a.rel).toContain("noreferrer");
      expect(a.textContent).toContain(NEW_TAB_NOTE.trim());
    }
  });

  it("gives every FAQ question a heading and a disclosure button wired to its answer", () => {
    render(<Home />);
    const faq = screen.getByRole("heading", { level: 2, name: "Questions, answered" }).parentElement as HTMLElement;
    const buttons = within(faq).getAllByRole("button");
    expect(buttons.length).toBeGreaterThan(1);
    for (const b of buttons) {
      expect(b.parentElement?.tagName).toBe("H3");
      expect(document.getElementById(b.getAttribute("aria-controls") ?? "")).not.toBeNull();
    }
    expect(buttons.map((b) => b.getAttribute("aria-expanded"))).toEqual(["true", ...buttons.slice(1).map(() => "false")]);
    fireEvent.click(buttons[1]!);
    expect(buttons[0]!.getAttribute("aria-expanded")).toBe("false");
    expect(buttons[1]!.getAttribute("aria-expanded")).toBe("true");
  });

  it("has no axe violations", async () => {
    const { container } = render(<Home />);
    expect(await a11yViolations(container)).toEqual([]);
  });

  it("has no axe violations with reduced motion either", async () => {
    setReducedMotion(true);
    const { container } = render(<Home />);
    expect(await a11yViolations(container)).toEqual([]);
  });
});

/* ---------------- mobile menu ---------------- */

describe("mobile menu", () => {
  function renderPage() {
    return render(
      <>
        <Navbar />
        <main id="content">
          <a href="#x">Page link</a>
        </main>
        <footer>Footer</footer>
      </>,
    );
  }

  it("opens with focus on its first link, makes the page inert, and Escape closes it and returns focus", () => {
    renderPage();
    const toggle = screen.getByRole("button", { name: "Open menu" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.getAttribute("aria-label")).toBe("Close menu");
    const menu = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
    expect(menu).not.toBeNull();
    expect(document.activeElement).toBe(within(menu as HTMLElement).getAllByRole("link")[0]);
    expect(document.getElementById("content")?.hasAttribute("inert")).toBe(true);
    expect(document.querySelector("footer")?.hasAttribute("inert")).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(toggle);
    expect(document.getElementById("content")?.hasAttribute("inert")).toBe(false);
  });

  it("toggles closed again from the same button", () => {
    renderPage();
    const toggle = screen.getByRole("button", { name: "Open menu" });
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });
});

/* ---------------- rotating text ---------------- */

describe("RotatingText", () => {
  const words = ["fest", "party", "wedding"];
  /** The word currently on show (the animated span; exiting words are removed once their exit finishes). */
  const shown = (container: HTMLElement) => Array.from(container.querySelectorAll('[aria-hidden="true"]'), (el) => el.textContent);

  async function advance(ms: number) {
    await act(async () => {
      vi.advanceTimersByTime(ms);
    });
  }

  it("rotates while on screen", async () => {
    vi.useFakeTimers();
    onScreen = true;
    const { container } = render(<RotatingText words={words} interval={100} />);
    expect(shown(container)).toEqual(["fest"]);
    await advance(100);
    expect(shown(container)).toContain("party");
  });

  it("shows a static first word for reduced motion, even on screen", async () => {
    vi.useFakeTimers();
    onScreen = true;
    setReducedMotion(true);
    const { container } = render(<RotatingText words={words} interval={100} />);
    await advance(1000);
    expect(shown(container)).toEqual(["fest"]);
  });

  it("holds still while paused (keyboard focus nearby) or hovered", async () => {
    vi.useFakeTimers();
    onScreen = true;
    const { container, rerender } = render(<RotatingText words={words} interval={100} paused />);
    await advance(1000);
    expect(shown(container)).toEqual(["fest"]);

    rerender(<RotatingText words={words} interval={100} />);
    fireEvent.pointerEnter(container.firstElementChild as Element);
    await advance(1000);
    expect(shown(container)).toEqual(["fest"]);
  });

  it("holds still while it is off screen", async () => {
    vi.useFakeTimers();
    const { container } = render(<RotatingText words={words} interval={100} />);
    await advance(1000);
    expect(shown(container)).toEqual(["fest"]);
  });

  it("gives screen readers the whole list instead of the changing word", () => {
    const { container } = render(<RotatingText words={words} />);
    expect(container.querySelector(".sr-only")?.textContent).toBe("fest, party, wedding");
  });
});
