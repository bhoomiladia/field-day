"use client";

/**
 * Section transitions, built from the hero's landscape: hills, sun and clouds.
 *  <Hills />          layered hill silhouettes that slide at different speeds and pour into the next section's colour
 *  <Ribbon />         two tilted bands of text that cross and slide with scroll
 *  <SunriseScene />   a sun rises behind three hill layers while clouds drift past (scrolls normally, no pinning)
 *  <ParallaxShapes/>  suns, clouds and small hills drifting at different speeds behind a section
 */
import { useRef, type ReactNode } from "react";
import { motion, useScroll, useTransform, useSpring, type MotionValue } from "motion/react";
import clsx from "clsx";

/* ---------------- shared bits ---------------- */
export function Cloud({ className, style }: { className?: string; style?: React.ComponentProps<typeof motion.svg>["style"] }) {
  return (
    <motion.svg viewBox="0 0 200 90" className={className} style={style} aria-hidden>
      <path
        d="M30 80h140a24 24 0 0 0 2-48 34 34 0 0 0-64-14A28 28 0 0 0 62 34a24 24 0 0 0-32 46z"
        fill="#ffffff"
      />
      <path d="M30 80h140a24 24 0 0 0 10-6H22a24 24 0 0 0 8 6z" fill="var(--a2)" opacity=".35" />
    </motion.svg>
  );
}

const HILL_BACK = "M0,120 C120,40 220,40 330,95 C430,145 520,30 650,55 C760,75 820,120 1000,70 L1000,200 L0,200 Z";
const HILL_MID = "M0,150 C140,90 260,110 380,140 C500,170 600,95 740,105 C860,115 930,150 1000,130 L1000,200 L0,200 Z";
const HILL_FRONT = "M0,175 C160,140 300,150 460,172 C620,192 760,150 1000,165 L1000,200 L0,200 Z";

/* ---------------- Hills (replaces the generic wave) ---------------- */
export function Hills({ into = "bg-2" }: { into?: "bg-2" | "bg" }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const p = useSpring(scrollYProgress, { stiffness: 80, damping: 20 });
  const back = useTransform(p, [0, 1], ["-4%", "4%"]);
  const mid = useTransform(p, [0, 1], ["5%", "-5%"]);
  const rise = useTransform(p, [0, 0.6], [40, 0]);
  const fill = into === "bg-2" ? "var(--bg-2)" : "var(--bg)";
  return (
    <div ref={ref} className={clsx("relative -mb-px h-[160px] w-full overflow-hidden md:h-[240px]", into === "bg" && "bg-bg-2")} aria-hidden>
      <motion.svg style={{ x: back, y: rise }} viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute inset-x-[-6%] bottom-0 h-full w-[112%]">
        <path d={HILL_BACK} fill="var(--a4)" opacity=".55" />
      </motion.svg>
      <motion.svg style={{ x: mid }} viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute inset-x-[-6%] bottom-0 h-full w-[112%]">
        <path d={HILL_MID} fill="var(--a1)" opacity=".75" />
      </motion.svg>
      <svg viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <path d={HILL_FRONT} fill={fill} />
      </svg>
    </div>
  );
}

/* ---------------- Ribbon ---------------- */
export function Ribbon({ words, tone = "a1" }: { words: string[]; tone?: "a1" | "a2" }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const x1 = useTransform(scrollYProgress, [0, 1], ["5%", "-35%"]);
  const x2 = useTransform(scrollYProgress, [0, 1], ["-35%", "5%"]);
  const rot = useTransform(scrollYProgress, [0, 1], [-4, -1]);
  const line = [...words, ...words, ...words];
  return (
    <div ref={ref} className="relative flex h-[200px] items-center overflow-hidden md:h-[260px]" aria-hidden>
      <motion.div style={{ rotate: rot }} className="absolute inset-x-[-10%] flex flex-col gap-0">
        <Band x={x2} className={clsx("translate-y-[20%] rotate-[5deg]", tone === "a1" ? "bg-a3 text-ink" : "bg-a2 text-ink")}>{line}</Band>
        <Band x={x1} className={clsx("relative", tone === "a1" ? "bg-a1 text-on-a1" : "bg-a5 text-on-a1")}>{line}</Band>
      </motion.div>
    </div>
  );
}
function Band({ x, className, children }: { x: MotionValue<string>; className?: string; children: string[] }) {
  return (
    <div className={clsx("overflow-hidden py-2.5 md:py-3", className)}>
      <motion.div style={{ x }} className="display flex w-max items-center gap-8 whitespace-nowrap text-3xl md:text-5xl">
        {children.map((w, i) => (
          <span key={i} className="flex items-center gap-8">
            {w}
            <span className="h-[0.4em] w-[0.4em] rounded-full bg-current opacity-60" />
          </span>
        ))}
      </motion.div>
    </div>
  );
}

/* ---------------- SunriseScene (scrolls normally) ---------------- */
export function SunriseScene({ title, sub }: { title: string; sub?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const p = useSpring(scrollYProgress, { stiffness: 70, damping: 20 });
  const sunY = useTransform(p, [0.1, 0.6], ["55%", "0%"]);
  const back = useTransform(p, [0, 1], ["-6%", "6%"]);
  const mid = useTransform(p, [0, 1], ["6%", "-8%"]);
  const front = useTransform(p, [0, 1], ["-3%", "3%"]);
  const c1 = useTransform(p, [0, 1], ["-20vw", "60vw"]);
  const c2 = useTransform(p, [0, 1], ["80vw", "10vw"]);
  const textO = useTransform(p, [0.25, 0.45], [0, 1]);
  const textY = useTransform(p, [0.25, 0.45], [30, 0]);
  return (
    <section ref={ref} className="relative h-[100svh] min-h-[620px] overflow-hidden">
      <motion.div style={{ opacity: textO, y: textY }} className="relative z-10 px-5 pt-[14vh] text-center">
        <h2 className="display mx-auto max-w-[18ch] text-[clamp(2.2rem,4.6vw,4rem)]">{title}</h2>
        {sub && <p className="mx-auto mt-3 max-w-[40ch] text-lg text-muted">{sub}</p>}
      </motion.div>
      <motion.div style={{ y: sunY }} className="absolute bottom-[26%] left-1/2 aspect-square w-[min(44vh,40vw)] -translate-x-1/2 rounded-full bg-a3" />
      <Cloud style={{ x: c1 }} className="absolute left-0 top-[38%] w-[18vw] min-w-[140px]" />
      <Cloud style={{ x: c2 }} className="absolute left-0 top-[24%] w-[12vw] min-w-[100px] opacity-90" />
      <motion.svg style={{ x: back }} viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute bottom-0 left-[-8%] h-[48%] w-[116%]">
        <path d={HILL_BACK} fill="var(--a4)" />
      </motion.svg>
      <motion.svg style={{ x: mid }} viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute bottom-0 left-[-8%] h-[34%] w-[116%]">
        <path d={HILL_MID} fill="var(--a1)" />
      </motion.svg>
      <motion.svg style={{ x: front }} viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute bottom-0 left-[-8%] h-[22%] w-[116%]">
        <path d={HILL_FRONT} fill="var(--bg)" />
      </motion.svg>
    </section>
  );
}

/* ---------------- ParallaxShapes: suns, clouds, small hills ---------------- */
export function ParallaxShapes({ children, className, variant = 0, progress }: { children: ReactNode; className?: string; variant?: 0 | 1 | 2; progress?: MotionValue<number> }) {
  const ref = useRef<HTMLDivElement>(null);
  const own = useScroll({ target: ref, offset: ["start end", "end start"] });
  // pinned sections pass their own progress, because a sticky element never moves relative to the viewport
  const scrollYProgress = progress ?? own.scrollYProgress;
  const slow = useTransform(scrollYProgress, [0, 1], [120, -120]);
  const fast = useTransform(scrollYProgress, [0, 1], [280, -280]);
  const drift = useTransform(scrollYProgress, [0, 1], [-60, 120]);

  const sets: { el: ReactNode; pos: string; y: MotionValue<number>; x?: MotionValue<number> }[][] = [
    [
      { el: <span className="block h-[26vmin] w-[26vmin] rounded-full bg-a3/80" />, pos: "-left-[10vmin] top-[8%]", y: slow },
      { el: <Cloud className="w-[16vmin] min-w-[110px]" />, pos: "right-[4%] top-[18%]", y: fast, x: drift },
      { el: <HillBump className="w-[30vmin]" tone="a4" />, pos: "right-[10%] bottom-0", y: slow },
    ],
    [
      { el: <Cloud className="w-[20vmin] min-w-[130px]" />, pos: "-right-[4vmin] top-[6%]", y: slow, x: drift },
      { el: <span className="block h-[12vmin] w-[12vmin] rounded-full bg-a3" />, pos: "left-[6%] bottom-[14%]", y: fast },
    ],
    [
      { el: <span className="block h-[34vmin] w-[34vmin] rounded-full bg-a3/50" />, pos: "-right-[14vmin] bottom-[6%]", y: slow },
      { el: <Cloud className="w-[14vmin] min-w-[100px]" />, pos: "left-[3%] top-[10%]", y: fast, x: drift },
    ],
  ];
  return (
    <div ref={ref} className={clsx(!className?.includes("sticky") && "relative", "isolate", className)}>
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden>
        {sets[variant].map((l, i) => (
          <motion.div key={i} style={{ y: l.y, x: l.x }} className={clsx("absolute", l.pos)}>{l.el}</motion.div>
        ))}
      </div>
      {children}
    </div>
  );
}

function HillBump({ className, tone }: { className?: string; tone: "a1" | "a4" }) {
  return (
    <svg viewBox="0 0 200 80" className={className} aria-hidden>
      <path d="M0 80 C40 10 90 0 120 30 C140 50 160 40 200 80 Z" fill={`var(--${tone})`} opacity=".7" />
    </svg>
  );
}

/* ---------------- CloudField: graphic clouds that float, drift sideways and parallax on scroll ---------------- */
export type CloudSpec = { top: string; left: string; w: string; depth?: number; drift?: number; delay?: number; opacity?: number; desktopOnly?: boolean };

export function CloudField({ clouds, className }: { clouds: CloudSpec[]; className?: string }) {
  const { scrollY } = useScroll();
  return (
    <div className={clsx("pointer-events-none absolute inset-0 overflow-hidden", className)} aria-hidden>
      {clouds.map((c, i) => (
        <FloatingCloud key={i} c={c} scrollY={scrollY} />
      ))}
    </div>
  );
}
function FloatingCloud({ c, scrollY }: { c: CloudSpec; scrollY: MotionValue<number> }) {
  const depth = c.depth ?? 0.3;
  const y = useTransform(scrollY, [0, 800], [0, 800 * depth * 0.5]);
  return (
    <motion.div className={clsx("absolute", c.desktopOnly && "hidden md:block")} style={{ top: c.top, left: c.left, width: c.w, y, opacity: c.opacity ?? 1 }}>
      <motion.div
        initial={{ opacity: 0, x: -30 }}
        animate={{ opacity: 1, x: [0, c.drift ?? 40, 0], y: [0, -6, 0] }}
        transition={{
          opacity: { delay: (c.delay ?? 0) + 0.3, duration: 1.2 },
          x: { duration: 18 + i(c) * 4, repeat: Infinity, ease: "easeInOut", delay: c.delay ?? 0 },
          y: { duration: 6 + i(c) * 2, repeat: Infinity, ease: "easeInOut" },
        }}
      >
        <Cloud className="w-full" />
      </motion.div>
    </motion.div>
  );
}
const i = (c: CloudSpec) => (c.top.length + c.left.length) % 4;
