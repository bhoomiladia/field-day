"use client";

/**
 * Kinetic headline — staggered letter reveal (React Bits "Split Text")
 * + cursor-proximity font weight (React Bits "Variable Proximity").
 * Works with any variable font that has a wght axis.
 */
import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import clsx from "clsx";

type Props = {
  lines: string[];
  className?: string;
  delay?: number;
  radius?: number;
};

export function KineticHeadline({ lines, className, delay = 0, radius = 220 }: Props) {
  const ref = useRef<HTMLHeadingElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce || !ref.current || window.matchMedia("(pointer: coarse)").matches) return;
    const root = ref.current;
    const letters = Array.from(root.querySelectorAll<HTMLSpanElement>("[data-l]"));
    // weight range comes from the theme (--kin-min / --kin-max)
    const css = getComputedStyle(document.documentElement);
    const minWeight = parseFloat(css.getPropertyValue("--kin-min")) || 400;
    const maxWeight = parseFloat(css.getPropertyValue("--kin-max")) || 800;
    let mx = -9999, my = -9999, raf = 0, visible = true;
    const onMove = (e: PointerEvent) => { mx = e.clientX; my = e.clientY; };
    const tick = () => {
      for (const el of letters) {
        const r = el.getBoundingClientRect();
        const d = Math.hypot(mx - (r.left + r.width / 2), my - (r.top + r.height / 2));
        const t = Math.max(0, 1 - d / radius);
        const eased = t * t * (3 - 2 * t);
        el.style.fontVariationSettings = `"wght" ${Math.round(minWeight + (maxWeight - minWeight) * eased)}`;
      }
      raf = visible ? requestAnimationFrame(tick) : 0;
    };
    // stop the loop while the headline is off screen
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !raf) raf = requestAnimationFrame(tick);
    });
    io.observe(root);
    window.addEventListener("pointermove", onMove);
    raf = requestAnimationFrame(tick);
    return () => { io.disconnect(); window.removeEventListener("pointermove", onMove); cancelAnimationFrame(raf); };
  }, [reduce, radius]);

  let i = 0;
  return (
    <h1 ref={ref} className={clsx("display", className)} aria-label={lines.join(" ")}>
      {lines.map((line, li) => (
        <span key={li} className="block overflow-hidden pb-[0.08em]" aria-hidden>
          {line.split(" ").map((word, wi, arr) => (
            <span key={wi} className="inline-block whitespace-nowrap">
              {word.split("").map((ch) => {
                const idx = i++;
                return (
                  <motion.span
                    key={idx}
                    data-l
                    className="inline-block will-change-transform"
                    initial={{ y: "110%", rotate: 8, opacity: 0 }}
                    animate={{ y: "0%", rotate: 0, opacity: 1 }}
                    transition={{ delay: delay + idx * 0.028, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {ch}
                  </motion.span>
                );
              })}
              {wi < arr.length - 1 && <span className="inline-block">&nbsp;</span>}
            </span>
          ))}
        </span>
      ))}
    </h1>
  );
}
