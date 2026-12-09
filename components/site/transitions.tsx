"use client";

/**
 * Section transitions built from the hero's landscape: hills, sun and clouds.
 *  <Hills />           layered hill silhouettes that slide at different speeds and pour into the next section's colour
 *  <Ribbon />          two tilted bands of text that cross and slide with scroll
 *  <SunriseScene />    a sun rises behind three hill layers while clouds drift past (scrolls normally, no pinning)
 *  <ParallaxShapes />  suns, clouds and small hills drifting at different speeds behind a section
 *  <CloudField />      graphic clouds that float on a CSS animation and parallax on scroll
 * Scroll-linked values go through useScrollTransform, so they hold still for reduced motion.
 */
import { useRef, type CSSProperties, type ReactNode } from "react";
import { motion, useScroll, useSpring, type MotionStyle, type MotionValue } from "motion/react";
import clsx from "clsx";
import { THROUGH_VIEWPORT, useScrollTransform } from "./motion";

/* ---------------- shared bits ---------------- */

/** A white cloud silhouette with a soft blue underside. */
function Cloud({ className, style }: { className?: string; style?: MotionStyle }) {
  return (
    <motion.svg viewBox="0 0 200 90" className={className} style={style} aria-hidden>
      <path d="M30 80h140a24 24 0 0 0 2-48 34 34 0 0 0-64-14A28 28 0 0 0 62 34a24 24 0 0 0-32 46z" fill="#ffffff" />
      <path d="M30 80h140a24 24 0 0 0 10-6H22a24 24 0 0 0 8 6z" fill="var(--a2)" opacity=".35" />
    </motion.svg>
  );
}

const HILL_PATHS = {
  back: "M0,120 C120,40 220,40 330,95 C430,145 520,30 650,55 C760,75 820,120 1000,70 L1000,200 L0,200 Z",
  mid: "M0,150 C140,90 260,110 380,140 C500,170 600,95 740,105 C860,115 930,150 1000,130 L1000,200 L0,200 Z",
  front: "M0,175 C160,140 300,150 460,172 C620,192 760,150 1000,165 L1000,200 L0,200 Z",
};

interface HillLayerProps {
  shape: keyof typeof HILL_PATHS;
  fill: string;
  className: string;
  opacity?: number;
  style?: MotionStyle;
}

/** One hill silhouette stretched across its box. */
function HillLayer({ shape, fill, className, opacity, style }: HillLayerProps) {
  return (
    <motion.svg style={style} viewBox="0 0 1000 200" preserveAspectRatio="none" className={className} aria-hidden>
      <path d={HILL_PATHS[shape]} fill={fill} opacity={opacity} />
    </motion.svg>
  );
}

/* ---------------- Hills ---------------- */

const HILL_STRIP = "absolute inset-x-[-6%] bottom-0 h-full w-[112%]";

/** Layered hills that slide apart as you scroll past, ending in the next section's background colour. */
export function Hills({ into = "bg-2" }: { into?: "bg-2" | "bg" }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: THROUGH_VIEWPORT });
  const progress = useSpring(scrollYProgress, { stiffness: 80, damping: 20 });
  const back = useScrollTransform(progress, [0, 1], ["-4%", "4%"], "0%");
  const mid = useScrollTransform(progress, [0, 1], ["5%", "-5%"], "0%");
  const rise = useScrollTransform(progress, [0, 0.6], [40, 0], 0);
  return (
    <div
      ref={ref}
      className={clsx("relative -mb-px h-[160px] w-full overflow-hidden md:h-[240px]", into === "bg" && "bg-bg-2")}
      aria-hidden
    >
      <HillLayer shape="back" fill="var(--a4)" opacity={0.55} style={{ x: back, y: rise }} className={HILL_STRIP} />
      <HillLayer shape="mid" fill="var(--a1)" opacity={0.75} style={{ x: mid }} className={HILL_STRIP} />
      <HillLayer shape="front" fill={`var(--${into})`} className="absolute inset-0 h-full w-full" />
    </div>
  );
}

/* ---------------- Ribbon ---------------- */

const RIBBON_TONES = {
  a1: { back: "bg-a3 text-ink", front: "bg-a1 text-on-a1" },
  a2: { back: "bg-a2 text-ink", front: "bg-a5 text-on-a1" },
};

/** The words repeated `times` over, each with an id that is unique across the copies. */
function repeatWords(words: readonly string[], times: number): { id: string; word: string }[] {
  const out: { id: string; word: string }[] = [];
  for (let copy = 0; copy < times; copy++) {
    for (const word of words) out.push({ id: `${copy}-${word}`, word });
  }
  return out;
}

/** Two tilted bands of words that slide in opposite directions as you scroll past. Decorative: the words are hidden from screen readers. */
export function Ribbon({ words, tone = "a1" }: { words: readonly string[]; tone?: keyof typeof RIBBON_TONES }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: THROUGH_VIEWPORT });
  const forward = useScrollTransform<string>(scrollYProgress, [0, 1], ["5%", "-35%"], "-15%");
  const backward = useScrollTransform<string>(scrollYProgress, [0, 1], ["-35%", "5%"], "-15%");
  const rotate = useScrollTransform(scrollYProgress, [0, 1], [-4, -1], -2);
  const items = repeatWords(words, 3);
  return (
    <div ref={ref} className="relative flex h-[200px] items-center overflow-hidden md:h-[260px]" aria-hidden>
      <motion.div style={{ rotate }} className="absolute inset-x-[-10%] flex flex-col">
        <Band x={backward} items={items} className={clsx("translate-y-[20%] rotate-[5deg]", RIBBON_TONES[tone].back)} />
        <Band x={forward} items={items} className={clsx("relative", RIBBON_TONES[tone].front)} />
      </motion.div>
    </div>
  );
}

/** One band of the ribbon. */
function Band({ x, items, className }: { x: MotionValue<string>; items: { id: string; word: string }[]; className: string }) {
  return (
    <div className={clsx("overflow-hidden py-2.5 md:py-3", className)}>
      <motion.div style={{ x }} className="display flex w-max items-center gap-8 text-3xl whitespace-nowrap md:text-5xl">
        {items.map((item) => (
          <span key={item.id} className="flex items-center gap-8">
            {item.word}
            <span className="h-[0.4em] w-[0.4em] rounded-full bg-current opacity-60" />
          </span>
        ))}
      </motion.div>
    </div>
  );
}

/* ---------------- SunriseScene ---------------- */

const SCENE_STRIP = "absolute bottom-0 left-[-8%] w-[116%]";

/** A sun rises behind three hill layers while clouds drift past and the title fades in. Scrolls normally (no pinning). */
export function SunriseScene({ title, sub }: { title: string; sub?: string }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: THROUGH_VIEWPORT });
  const p = useSpring(scrollYProgress, { stiffness: 70, damping: 20 });
  const sunY = useScrollTransform(p, [0.1, 0.6], ["55%", "0%"], "0%");
  const back = useScrollTransform(p, [0, 1], ["-6%", "6%"], "0%");
  const mid = useScrollTransform(p, [0, 1], ["6%", "-8%"], "0%");
  const front = useScrollTransform(p, [0, 1], ["-3%", "3%"], "0%");
  const nearCloud = useScrollTransform(p, [0, 1], ["-20vw", "60vw"], "20vw");
  const farCloud = useScrollTransform(p, [0, 1], ["80vw", "10vw"], "60vw");
  const textOpacity = useScrollTransform(p, [0.25, 0.45], [0, 1], 1);
  const textY = useScrollTransform(p, [0.25, 0.45], [30, 0], 0);
  return (
    <section ref={ref} className="relative h-[100svh] min-h-[620px] overflow-hidden">
      <motion.div style={{ opacity: textOpacity, y: textY }} className="relative z-10 px-5 pt-[14vh] text-center">
        <h2 className="display mx-auto max-w-[18ch] section-title">{title}</h2>
        {sub && <p className="mx-auto mt-3 max-w-[40ch] text-lg text-muted">{sub}</p>}
      </motion.div>
      <motion.div
        style={{ y: sunY }}
        className="absolute bottom-[26%] left-1/2 aspect-square w-[min(44vh,40vw)] -translate-x-1/2 rounded-full bg-a3"
        aria-hidden
      />
      <Cloud style={{ x: nearCloud }} className="absolute top-[38%] left-0 w-[18vw] min-w-[140px]" />
      <Cloud style={{ x: farCloud }} className="absolute top-[24%] left-0 w-[12vw] min-w-[100px] opacity-90" />
      <HillLayer shape="back" fill="var(--a4)" style={{ x: back }} className={clsx(SCENE_STRIP, "h-[48%]")} />
      <HillLayer shape="mid" fill="var(--a1)" style={{ x: mid }} className={clsx(SCENE_STRIP, "h-[34%]")} />
      <HillLayer shape="front" fill="var(--bg)" style={{ x: front }} className={clsx(SCENE_STRIP, "h-[22%]")} />
    </section>
  );
}

/* ---------------- ParallaxShapes ---------------- */

interface Shape {
  id: string;
  el: ReactNode;
  pos: string;
  speed: "slow" | "fast";
  drifts?: boolean;
}

/** A small hill, for the shape sets. */
function HillBump({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 80" className={className} aria-hidden>
      <path d="M0 80 C40 10 90 0 120 30 C140 50 160 40 200 80 Z" fill="var(--a4)" opacity=".7" />
    </svg>
  );
}

const SHAPE_SETS: Shape[][] = [
  [
    {
      id: "sun",
      el: <span className="block h-[26vmin] w-[26vmin] rounded-full bg-a3/80" />,
      pos: "-left-[10vmin] top-[8%]",
      speed: "slow",
    },
    { id: "cloud", el: <Cloud className="w-[16vmin] min-w-[110px]" />, pos: "right-[4%] top-[18%]", speed: "fast", drifts: true },
    { id: "hill", el: <HillBump className="w-[30vmin]" />, pos: "right-[10%] bottom-0", speed: "slow" },
  ],
  [
    { id: "cloud", el: <Cloud className="w-[20vmin] min-w-[130px]" />, pos: "-right-[4vmin] top-[6%]", speed: "slow", drifts: true },
    { id: "sun", el: <span className="block h-[12vmin] w-[12vmin] rounded-full bg-a3" />, pos: "left-[6%] bottom-[14%]", speed: "fast" },
  ],
  [
    {
      id: "sun",
      el: <span className="block h-[34vmin] w-[34vmin] rounded-full bg-a3/50" />,
      pos: "-right-[14vmin] bottom-[6%]",
      speed: "slow",
    },
    { id: "cloud", el: <Cloud className="w-[14vmin] min-w-[100px]" />, pos: "left-[3%] top-[10%]", speed: "fast", drifts: true },
  ],
];

interface ParallaxShapesProps {
  children: ReactNode;
  /** Layout classes, including the positioning (`relative`, or `sticky` for a pinned section). */
  className: string;
  variant?: 0 | 1 | 2;
  /** Progress to follow instead of this element's own: a pinned (sticky) element never moves relative to the viewport. */
  progress?: MotionValue<number>;
}

/** Suns, clouds and small hills drifting at different speeds behind a section's content. */
export function ParallaxShapes({ children, className, variant = 0, progress }: ParallaxShapesProps) {
  const ref = useRef<HTMLDivElement>(null);
  const own = useScroll({ target: ref, offset: THROUGH_VIEWPORT });
  const p = progress ?? own.scrollYProgress;
  const speeds = {
    slow: useScrollTransform(p, [0, 1], [120, -120], 0),
    fast: useScrollTransform(p, [0, 1], [280, -280], 0),
  };
  const drift = useScrollTransform(p, [0, 1], [-60, 120], 0);
  return (
    <div ref={ref} className={clsx("isolate", className)}>
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden>
        {SHAPE_SETS[variant]?.map((shape) => (
          <motion.div
            key={shape.id}
            style={{ y: speeds[shape.speed], x: shape.drifts ? drift : undefined }}
            className={clsx("absolute", shape.pos)}
          >
            {shape.el}
          </motion.div>
        ))}
      </div>
      {children}
    </div>
  );
}

/* ---------------- CloudField ---------------- */

interface CloudSpec {
  top: string;
  left: string;
  /** CSS width. */
  w: string;
  /** Scroll parallax strength, 0–1. */
  depth?: number;
  /** Sideways float distance in px (negative floats left). */
  drift?: number;
  /** Seconds before the cloud fades in. */
  delay?: number;
  opacity?: number;
  desktopOnly?: boolean;
}

/** Inline CSS custom properties (React's CSSProperties has no index signature for them). */
function cssVars(vars: Record<`--${string}`, string>): CSSProperties {
  return { ...vars };
}

/** One cloud: the CSS animation floats it (on the compositor), the scroll moves it with parallax. */
function FloatingCloud({ cloud, scrollY }: { cloud: CloudSpec; scrollY: MotionValue<number> }) {
  const depth = cloud.depth ?? 0.3;
  const y = useScrollTransform(scrollY, [0, 800], [0, 400 * depth], 0);
  const float = cssVars({
    "--drift": `${cloud.drift ?? 40}px`,
    "--float-delay": `${cloud.delay ?? 0}s`,
    "--float-duration": `${16 + Math.round(depth * 10)}s`,
  });
  return (
    <motion.div
      className={clsx("absolute", cloud.desktopOnly && "hidden md:block")}
      style={{ top: cloud.top, left: cloud.left, width: cloud.w, y, opacity: cloud.opacity ?? 1 }}
    >
      <div className="cloud-float" style={float}>
        <Cloud className="w-full" />
      </div>
    </motion.div>
  );
}

/** Graphic clouds that fade in, float sideways and parallax on scroll. Decorative. */
export function CloudField({ clouds, className }: { clouds: CloudSpec[]; className?: string }) {
  const { scrollY } = useScroll();
  return (
    <div className={clsx("pointer-events-none absolute inset-0 overflow-hidden", className)} aria-hidden>
      {clouds.map((cloud) => (
        <FloatingCloud key={`${cloud.top}-${cloud.left}`} cloud={cloud} scrollY={scrollY} />
      ))}
    </div>
  );
}
