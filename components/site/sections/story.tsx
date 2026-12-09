"use client";

/**
 * A real run, manifesto, the three agents and the stats.
 * Pinned sections stay still on screen; scrolling only drives their animation.
 */
import { useRef, type ReactNode } from "react";
import { motion, useScroll, useTransform, useSpring, type MotionValue } from "motion/react";
import clsx from "clsx";
import { site } from "@/lib/landing";
import { AgentReplay } from "../agent-replay";
import { Reveal } from "../ui/primitives";
import { ParallaxShapes } from "../transitions";

export function SectionHead({ title, sub, className }: { title: ReactNode; sub?: string; className?: string }) {
  return (
    <div className={clsx("mb-14 grid gap-5 md:grid-cols-12 md:items-end", className)}>
      <Reveal className="md:col-span-7"><h2 className="display text-[clamp(2.2rem,4.6vw,4.2rem)]">{title}</h2></Reveal>
      {sub && <Reveal delay={0.1} className="md:col-span-4 md:col-start-9"><p className="text-lg leading-relaxed text-muted">{sub}</p></Reveal>}
    </div>
  );
}

/* ---------------- A real run (#run): the recorded agent room tilts flat as it scrolls into view ---------------- */
export function Showcase() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center center"] });
  const p = useSpring(scrollYProgress, { stiffness: 90, damping: 24 });
  const rotateX = useTransform(p, [0, 1], [30, 0]);
  const scale = useTransform(p, [0, 1], [0.84, 1]);
  const y = useTransform(p, [0, 1], [80, 0]);
  return (
    <section id="run" ref={ref} className="relative scroll-mt-24 px-5 pb-24 pt-10 md:px-8" style={{ perspective: 1400 }}>
      <motion.div style={{ rotateX, scale, y, transformOrigin: "50% 0%" }} className="mx-auto w-full max-w-[1080px]">
        <AgentReplay />
      </motion.div>
      <p className="mt-6 text-center text-muted">A real run: an 8-year-old&apos;s terrace birthday, 35 guests, ₹25,000.</p>
    </section>
  );
}

/* ---------------- Manifesto (pinned): text stays put, words go from grey to ink as you scroll ---------------- */
export function Manifesto() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const words = site.manifesto.split(" ");
  return (
    <section ref={ref} className="relative h-[280vh]">
      <ParallaxShapes variant={2} progress={scrollYProgress} className="sticky top-0 flex h-[100svh] items-center">
        <div className="mx-auto w-full max-w-[1240px] px-5 md:px-8">
          <p className="display max-w-[20ch] text-[clamp(2rem,4.2vw,3.8rem)] leading-[1.02]">
            {words.map((w, i) => (
              <Word key={i} p={scrollYProgress} range={[(i / words.length) * 0.85, ((i + 1) / words.length) * 0.85]}>{w}</Word>
            ))}
          </p>
        </div>
      </ParallaxShapes>
    </section>
  );
}
function Word({ children, p, range }: { children: string; p: MotionValue<number>; range: [number, number] }) {
  const opacity = useTransform(p, range, [0.16, 1]);
  return <motion.span style={{ opacity }} className="mr-[0.25em] inline-block">{children}</motion.span>;
}

/* ---------------- Features: a calm list on the paper band, each with a small landscape motif ---------------- */
export function Features() {
  return (
    <section id="how" className="scroll-mt-16 bg-bg-2">
      <ParallaxShapes variant={0} className="mx-auto max-w-[1240px] px-5 py-20 md:px-8 md:py-24">
        <SectionHead title="Three agents. One plan that holds." sub="A single AI grades its own homework. Field Day splits the job, so one agent's only work is finding what's wrong." />
        <ul className="border-t border-line">
          {site.features.map((f, i) => (
            <motion.li
              key={f.title}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "0px 0px -10% 0px" }}
              transition={{ duration: 0.8, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
              className="group grid items-center gap-4 border-b border-line py-8 md:grid-cols-12 md:gap-8"
            >
              <div className="md:col-span-2"><Motif i={i} /></div>
              <div className="transition-transform duration-500 ease-out-expo group-hover:translate-x-3 md:col-span-6">
                <p className="text-sm text-muted">{f.role}</p>
                <h3 className="display text-[clamp(2rem,4vw,3.4rem)]">{f.title}</h3>
              </div>
              <p className="max-w-[40ch] text-lg text-muted md:col-span-4">{f.body}</p>
            </motion.li>
          ))}
        </ul>
      </ParallaxShapes>
    </section>
  );
}

/* tiny scenes from the hero: sun over hills, cloud, sunrise, hills, sun and cloud */
function Motif({ i }: { i: number }) {
  const hill = <path d="M0 60 C20 30 40 28 60 44 C75 56 90 40 120 60 Z" fill="var(--a1)" />;
  const back = <path d="M0 60 C25 38 50 34 80 48 C95 54 105 44 120 50 L120 60 Z" fill="var(--a4)" />;
  const cloud = (x: number, y: number, s = 1) => (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M8 20h34a8 8 0 0 0 0-16 11 11 0 0 0-20-4 9 9 0 0 0-14 7 7 7 0 0 0 0 13z" fill="#fff" stroke="var(--line)" />
    </g>
  );
  const scenes = [
    <>{back}<circle cx="78" cy="34" r="14" fill="var(--a3)" />{hill}</>,
    <>{cloud(18, 14, 1.4)}{cloud(64, 30, 0.9)}</>,
    <><motion.circle cx="60" cy="58" r="20" fill="var(--a3)" initial={{ cy: 70 }} whileInView={{ cy: 46 }} viewport={{ once: true }} transition={{ duration: 1.4 }} />{back}{hill}</>,
    <>{back}{hill}<path d="M30 60 l6 -14 l6 14 z M44 60 l5 -11 l5 11 z" fill="var(--a5)" /></>,
    <><circle cx="40" cy="30" r="15" fill="var(--a3)" />{cloud(46, 24, 1.1)}</>,
  ];
  return (
    <svg viewBox="0 0 120 60" className="h-16 w-32 overflow-visible transition-transform duration-500 ease-out-expo group-hover:-translate-y-1" aria-hidden>
      {scenes[i % scenes.length]}
    </svg>
  );
}

/* ---------------- Stats: numbers count up as the row scrolls through the screen ---------------- */
export function Stats() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 90%", "center 45%"] });
  const p = useSpring(scrollYProgress, { stiffness: 80, damping: 22 });
  // Replace site.stats with your real demo numbers.
  return (
    <section ref={ref}>
      <ParallaxShapes variant={1} className="mx-auto w-full max-w-[1240px] px-5 py-24 md:px-8">
        <h2 className="display mb-12 max-w-[18ch] text-[clamp(2.2rem,4.6vw,4.2rem)]">From that birthday run</h2>
        <div className="grid gap-px overflow-hidden rounded-[6px] border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {site.stats.map((s, i) => (
            <div key={s.label} className="bg-bg-2 p-8">
              <ScrubNumber p={p} range={[i * 0.1, 0.6 + i * 0.1]} to={s.value} decimals={0} suffix={s.suffix} />
              <p className="mt-3 text-muted">{s.label}</p>
            </div>
          ))}
        </div>
      </ParallaxShapes>
    </section>
  );
}
function ScrubNumber({ p, range, to, decimals, suffix }: { p: MotionValue<number>; range: [number, number]; to: number; decimals: number; suffix: string }) {
  const v = useTransform(p, range, [0, to], { clamp: true });
  const text = useTransform(v, (x) => x.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + suffix);
  return (
    <>
      <span className="sr-only">{to.toLocaleString("en-IN")}{suffix}</span>
      <motion.span aria-hidden className="display block text-6xl tabular-nums md:text-7xl">{text}</motion.span>
    </>
  );
}
