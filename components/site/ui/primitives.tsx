"use client";

/** Small animated building blocks: Button (with a magnetic pull), RotatingText and Reveal. */
import { useEffect, useRef, useState, type ComponentProps, type PointerEvent, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useInView, useSpring } from "motion/react";
import clsx from "clsx";
import { EASE_OUT_EXPO, usePrefersReducedMotion } from "../motion";

/* ---------------- Magnetic (leans toward the cursor) ---------------- */

const MAGNET_SPRING = { stiffness: 200, damping: 15, mass: 0.4 };
const MAGNET_STRENGTH = 0.35;

/** Lets its child lean toward a mouse pointer. Off for touch and for reduced motion. */
function Magnetic({ children }: { children: ReactNode }) {
  const reduce = usePrefersReducedMotion();
  const x = useSpring(0, MAGNET_SPRING);
  const y = useSpring(0, MAGNET_SPRING);

  function pull(e: PointerEvent<HTMLDivElement>) {
    if (reduce || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - r.left - r.width / 2) * MAGNET_STRENGTH);
    y.set((e.clientY - r.top - r.height / 2) * MAGNET_STRENGTH);
  }
  function release() {
    x.set(0);
    y.set(0);
  }

  return (
    <motion.div className="inline-block" style={{ x, y }} onPointerMove={pull} onPointerLeave={release}>
      {children}
    </motion.div>
  );
}

/* ---------------- Button ---------------- */

interface ButtonProps extends Omit<ComponentProps<typeof Link>, "href" | "className" | "children"> {
  href: string;
  variant?: "primary" | "ghost";
  children: ReactNode;
  className?: string;
}

const BUTTON_VARIANTS = {
  primary: "bg-a1 text-on-a1",
  ghost: "border border-line bg-bg-2/40 text-ink backdrop-blur hover:bg-bg-3/60",
};

const SLIDE = "transition-transform duration-500 ease-out-expo";

/** A link styled as a button: the label rolls up on hover and a shine sweeps across the primary one. */
export function Button({ href, variant = "primary", children, className, ...rest }: ButtonProps) {
  return (
    <Magnetic>
      <Link
        href={href}
        className={clsx(
          "group relative inline-flex h-13 items-center gap-2 overflow-hidden rounded-[4px] px-7 text-[15px] font-medium transition-colors",
          BUTTON_VARIANTS[variant],
          className,
        )}
        {...rest}
      >
        {variant === "primary" && (
          <span
            aria-hidden
            className="absolute inset-0 -translate-x-full bg-[linear-gradient(100deg,transparent,rgba(255,255,255,.35),transparent)] transition-transform duration-700 ease-out-expo group-hover:translate-x-full"
          />
        )}
        <span className="relative block overflow-hidden">
          <span className={clsx("block group-hover:-translate-y-full", SLIDE)}>{children}</span>
          <span className={clsx("absolute inset-0 block translate-y-full group-hover:translate-y-0", SLIDE)} aria-hidden>
            {children}
          </span>
        </span>
      </Link>
    </Magnetic>
  );
}

/* ---------------- RotatingText ---------------- */

interface RotatingTextProps {
  words: readonly string[];
  /** Milliseconds each word stays. */
  interval?: number;
  /** Hold the current word, e.g. while keyboard focus is nearby. */
  paused?: boolean;
  className?: string;
}

/**
 * Swaps through `words` in place. It holds still while `paused`, hovered or off screen, and shows only the first
 * word for reduced motion (WCAG 2.2.2). Screen readers get the whole list once instead of the changes.
 */
export function RotatingText({ words, interval = 2200, paused = false, className }: RotatingTextProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = usePrefersReducedMotion();
  const inView = useInView(ref);
  const [hovered, setHovered] = useState(false);
  const [index, setIndex] = useState(0);
  const running = !reduce && inView && !paused && !hovered && words.length > 1;

  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setIndex((i) => (i + 1) % words.length), interval);
    return () => clearInterval(id);
  }, [running, words.length, interval]);

  const word = (reduce ? words[0] : words[index]) ?? "";
  return (
    <span
      ref={ref}
      className={clsx("relative inline-flex overflow-hidden align-bottom", className)}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <span className="sr-only">{words.join(", ")}</span>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={word}
          aria-hidden
          className="inline-block"
          initial={{ y: "100%", opacity: 0 }}
          animate={{ y: "0%", opacity: 1 }}
          exit={{ y: "-100%", opacity: 0 }}
          transition={{ duration: 0.6, ease: EASE_OUT_EXPO }}
        >
          {word}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/* ---------------- Reveal ---------------- */

/** Fades and lifts its children into place the first time they scroll into view (transform and opacity only). */
export function Reveal({
  children,
  delay = 0,
  className,
  y = 28,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  y?: number;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      transition={{ duration: 0.9, delay, ease: EASE_OUT_EXPO }}
    >
      {children}
    </motion.div>
  );
}
