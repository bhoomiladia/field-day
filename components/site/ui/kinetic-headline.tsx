"use client";

/**
 * Kinetic headline: a staggered letter reveal, then a cursor-proximity font weight (any variable font with a
 * wght axis; the range comes from --kin-min / --kin-max). The weight effect runs only for a fine pointer without
 * reduced motion, paints only when the pointer moves, and reads every letter's position before writing any style.
 */
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { motion } from "motion/react";
import clsx from "clsx";
import { EASE_OUT_EXPO, usePrefersReducedMotion } from "../motion";

interface Letter {
  id: string;
  ch: string;
  /** Position in the whole headline, for the stagger. */
  order: number;
}
interface Word {
  id: string;
  letters: Letter[];
  /** Whether a space follows the word on its line. */
  spaced: boolean;
}
interface Line {
  id: string;
  words: Word[];
}

/** Splits the lines into words and letters. The text never reorders, so positions make stable ids. */
function splitLines(lines: readonly string[]): Line[] {
  let order = 0;
  return lines.map((line, li) => {
    const words = line.split(" ");
    return {
      id: `l${li}`,
      words: words.map((word, wi) => ({
        id: `l${li}w${wi}`,
        spaced: wi < words.length - 1,
        letters: [...word].map((ch, ci) => ({ id: `l${li}w${wi}c${ci}`, ch, order: order++ })),
      })),
    };
  });
}

interface Point {
  x: number;
  y: number;
}

/** How long letter centres stay cached: they shift while the intro animation runs. */
const CENTRES_TTL_MS = 1000;

/** The weight for a letter `distance` px from the pointer: a smoothstep falloff inside `radius`. */
function weightAt(distance: number, radius: number, range: [number, number]): number {
  const t = Math.max(0, 1 - distance / radius);
  const eased = t * t * (3 - 2 * t);
  return Math.round(range[0] + (range[1] - range[0]) * eased);
}

/** Wires the pointer, scroll, resize and visibility listeners to the letters of `root`. Returns the cleanup. */
function attachProximity(root: HTMLElement, radius: number): () => void {
  const letters = Array.from(root.querySelectorAll<HTMLElement>("[data-letter]"));
  const css = getComputedStyle(document.documentElement);
  const range: [number, number] = [
    parseFloat(css.getPropertyValue("--kin-min")) || 400,
    parseFloat(css.getPropertyValue("--kin-max")) || 800,
  ];
  const pointer: Point = { x: -9999, y: -9999 };
  const painted = letters.map(() => 0);
  let centres: Point[] | null = null;
  let measuredAt = 0;
  let raf = 0;
  let onScreen = true;

  const paint = (now: number) => {
    raf = 0;
    if (!centres || now - measuredAt > CENTRES_TTL_MS) {
      // Every read happens here, before any write below.
      centres = letters.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      measuredAt = now;
    }
    const weights = centres.map((c) => weightAt(Math.hypot(pointer.x - c.x, pointer.y - c.y), radius, range));
    letters.forEach((el, n) => {
      const w = weights[n] ?? range[0];
      if (painted[n] === w) return;
      painted[n] = w;
      el.style.fontVariationSettings = `"wght" ${w}`;
    });
  };
  const onMove = (e: PointerEvent) => {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    if (onScreen && !raf) raf = requestAnimationFrame(paint);
  };
  const invalidate = () => {
    centres = null;
  };

  const visibility = new IntersectionObserver((entries) => {
    onScreen = entries.at(-1)?.isIntersecting ?? false;
  });

  visibility.observe(root);
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("scroll", invalidate, { passive: true });
  window.addEventListener("resize", invalidate);
  return () => {
    cancelAnimationFrame(raf);
    visibility.disconnect();
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("scroll", invalidate);
    window.removeEventListener("resize", invalidate);
  };
}

/** Runs the proximity weight on `ref`'s letters, unless motion is reduced or the pointer is coarse. */
function useProximityWeight(ref: RefObject<HTMLElement | null>, radius: number): void {
  const reduce = usePrefersReducedMotion();
  useEffect(() => {
    const root = ref.current;
    if (reduce || !root || window.matchMedia("(pointer: coarse)").matches) return undefined;
    return attachProximity(root, radius);
  }, [ref, reduce, radius]);
}

interface KineticHeadlineProps {
  lines: readonly string[];
  className?: string;
  /** Seconds before the first letter rises. */
  delay?: number;
  /** Pointer distance (px) at which the weight effect fades out. */
  radius?: number;
}

/** The page's h1. Screen readers get the plain text; the animated letters are hidden from them. */
export function KineticHeadline({ lines, className, delay = 0, radius = 220 }: KineticHeadlineProps) {
  const ref = useRef<HTMLHeadingElement>(null);
  const split = useMemo(() => splitLines(lines), [lines]);
  useProximityWeight(ref, radius);

  return (
    <h1 ref={ref} className={clsx("display", className)}>
      <span className="sr-only">{lines.join(" ")}</span>
      {split.map((line) => (
        <span key={line.id} className="block overflow-hidden pb-[0.08em]" aria-hidden>
          {line.words.map((word) => (
            <span key={word.id} className="inline-block whitespace-nowrap">
              {word.letters.map((letter) => (
                <motion.span
                  key={letter.id}
                  data-letter
                  className="inline-block"
                  initial={{ y: "110%", rotate: 8, opacity: 0 }}
                  animate={{ y: "0%", rotate: 0, opacity: 1 }}
                  transition={{ delay: delay + letter.order * 0.028, duration: 0.9, ease: EASE_OUT_EXPO }}
                >
                  {letter.ch}
                </motion.span>
              ))}
              {word.spaced && <span className="inline-block">&nbsp;</span>}
            </span>
          ))}
        </span>
      ))}
    </h1>
  );
}
