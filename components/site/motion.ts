// Shared motion settings for the site: the easing curves, a scroll offset, the reduced-motion preference,
// and scroll-linked values that hold still for people who ask for reduced motion (WCAG 2.3.3).

import { useSyncExternalStore } from "react";
import { useMotionValue, useTransform, type MotionValue, type UseScrollOptions } from "motion/react";

/** The site's easing curve (ease-out-expo). MotionConfig makes it the default for every animation. */
export const EASE_OUT_EXPO = [0.22, 1, 0.36, 1] as const;

/** A heavier in-out curve for full-screen reveals such as the mobile menu. */
export const EASE_IN_OUT = [0.76, 0, 0.24, 1] as const;

/** useScroll offset: progress runs from the element entering at the bottom of the screen to leaving at the top. */
export const THROUGH_VIEWPORT: UseScrollOptions["offset"] = ["start end", "end start"];

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/**
 * The reduced-motion preference. It is false on the server and during hydration (so the markup matches),
 * then the real value, and it follows changes to the setting.
 */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(REDUCE_QUERY).matches,
    () => false,
  );
}

/**
 * useTransform for scroll-linked effects (parallax, tilts, fades). With reduced motion it returns `still`,
 * a fixed value, instead of following the scroll.
 */
export function useScrollTransform<T extends string | number>(
  progress: MotionValue<number>,
  input: number[],
  output: T[],
  still: T,
): MotionValue<T> {
  const reduce = usePrefersReducedMotion();
  const moving = useTransform(progress, input, output);
  const fixed = useMotionValue(still);
  return reduce ? fixed : moving;
}
