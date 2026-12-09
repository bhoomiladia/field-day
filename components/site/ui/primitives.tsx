"use client";

/**
 * Small animated building blocks, inspired by React Bits, Magic UI and 21st.dev:
 * Magnetic, Button, RotatingText, Reveal.
 */
import {
  useEffect, useRef, useState, type ReactNode, type ComponentProps,
} from "react";
import Link from "next/link";
import {
  AnimatePresence, motion, useSpring,
} from "motion/react";
import clsx from "clsx";

/* ---------------- Magnetic (pulls toward the cursor) ---------------- */
export function Magnetic({ children, strength = 0.35, className }: { children: ReactNode; strength?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(0, { stiffness: 200, damping: 15, mass: 0.4 });
  const y = useSpring(0, { stiffness: 200, damping: 15, mass: 0.4 });
  return (
    <motion.div
      ref={ref}
      className={clsx("inline-block", className)}
      style={{ x, y }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        x.set((e.clientX - r.left - r.width / 2) * strength);
        y.set((e.clientY - r.top - r.height / 2) * strength);
      }}
      onPointerLeave={() => { x.set(0); y.set(0); }}
    >
      {children}
    </motion.div>
  );
}

/* ---------------- Button ---------------- */
type BtnProps = { href: string; variant?: "primary" | "ghost"; children: ReactNode; className?: string } & Omit<ComponentProps<typeof Link>, "href">;
export function Button({ href, variant = "primary", children, className, ...rest }: BtnProps) {
  return (
    <Magnetic>
      <Link
        href={href}
        className={clsx(
          "group relative inline-flex h-13 items-center gap-2 overflow-hidden rounded-[4px] px-7 text-[15px] font-medium transition-colors",
          variant === "primary" ? "bg-a1 text-on-a1" : "border border-line bg-bg-2/40 text-ink backdrop-blur hover:bg-bg-3/60",
          className,
        )}
        {...rest}
      >
        {variant === "primary" && (
          <span aria-hidden className="absolute inset-0 -translate-x-full bg-[linear-gradient(100deg,transparent,rgba(255,255,255,.35),transparent)] transition-transform duration-700 ease-out-expo group-hover:translate-x-full" />
        )}
        <span className="relative block overflow-hidden">
          <span className="block transition-transform duration-500 ease-out-expo group-hover:-translate-y-full">{children}</span>
          <span className="absolute inset-0 block translate-y-full transition-transform duration-500 ease-out-expo group-hover:translate-y-0" aria-hidden>{children}</span>
        </span>
      </Link>
    </Magnetic>
  );
}

/* ---------------- RotatingText ---------------- */
export function RotatingText({ words, interval = 2200, className }: { words: string[]; interval?: number; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((v) => (v + 1) % words.length), interval);
    return () => clearInterval(id);
  }, [words.length, interval]);
  return (
    <span className={clsx("relative inline-flex overflow-hidden align-bottom", className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={words[i]}
          className="inline-block"
          initial={{ y: "100%", opacity: 0, filter: "blur(6px)" }}
          animate={{ y: "0%", opacity: 1, filter: "blur(0px)" }}
          exit={{ y: "-100%", opacity: 0, filter: "blur(6px)" }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          {words[i]}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/* ---------------- Reveal (blur-up on enter) ---------------- */
export function Reveal({ children, delay = 0, className, y = 28 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y, filter: "blur(8px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "0px 0px -12% 0px" }}
      transition={{ duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}
