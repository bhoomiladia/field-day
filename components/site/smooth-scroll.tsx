"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";

const easeOutQuart = (t: number) => 1 - (1 - t) ** 4;

/**
 * Smooth wheel scrolling (Lenis) for the landing page only, so the planner keeps native scrolling.
 * autoRaf runs Lenis's frame loop only while a scroll is animating, and Lenis turns itself off for reduced motion.
 */
export function SmoothScroll(): null {
  useEffect(() => {
    const lenis = new Lenis({ autoRaf: true, duration: 1.15, easing: easeOutQuart, anchors: { offset: -80 } });
    return () => lenis.destroy();
  }, []);
  return null;
}
