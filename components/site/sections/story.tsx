"use client";

/**
 * The landing story: a recorded run, the manifesto, the three agents and the numbers from that run.
 * Pinned sections stay still on screen; scrolling only drives their animation.
 */
import { useRef, type ReactNode } from "react";
import { motion, useScroll, useSpring, useTransform, type MotionValue } from "motion/react";
import { AGENT_META } from "@/lib/agent-meta";
import { site } from "@/lib/landing";
import type { AgentName } from "@/lib/types";
import { AgentReplay } from "../agent-replay";
import { EASE_OUT_EXPO, useScrollTransform } from "../motion";
import { INK, MUTED } from "../palette";
import { ParallaxShapes } from "../transitions";
import { Reveal } from "../ui/primitives";

/** A section heading with a side note, both revealed on scroll. */
function SectionHead({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-14 grid gap-5 md:grid-cols-12 md:items-end">
      <Reveal className="md:col-span-7">
        <h2 className="display section-title">{title}</h2>
      </Reveal>
      <Reveal delay={0.1} className="md:col-span-4 md:col-start-9">
        <p className="text-lg leading-relaxed text-muted">{sub}</p>
      </Reveal>
    </div>
  );
}

/* ---------------- A real run (#run): the recorded agent room tilts flat as it scrolls into view ---------------- */

/** "A real run" (#run): the recorded agent room, tilting flat as it scrolls into view. */
export function Showcase() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center center"] });
  const p = useSpring(scrollYProgress, { stiffness: 90, damping: 24 });
  const rotateX = useScrollTransform(p, [0, 1], [30, 0], 0);
  const scale = useScrollTransform(p, [0, 1], [0.84, 1], 1);
  const y = useScrollTransform(p, [0, 1], [80, 0], 0);
  return (
    <section id="run" ref={ref} aria-label="A real run" className="relative scroll-mt-24 px-5 pt-10 pb-24 [perspective:1400px] md:px-8">
      <motion.div style={{ rotateX, scale, y, transformOrigin: "50% 0%" }} className="mx-auto w-full max-w-[1080px]">
        <AgentReplay />
      </motion.div>
      <p className="mt-6 text-center text-muted">{site.run.caption}</p>
    </section>
  );
}

/* ---------------- Manifesto (pinned): words go from grey to ink as you scroll ---------------- */

interface ManifestoWord {
  id: string;
  text: string;
  /** The slice of the section's scroll progress over which this word darkens. */
  range: [number, number];
}

/** The manifesto's words. The text is fixed, so a word's position is its identity. */
function manifestoWords(text: string): ManifestoWord[] {
  const words = text.split(" ");
  const share = 0.85 / words.length;
  return words.map((word, n) => ({ id: `${n}-${word}`, text: word, range: [n * share, (n + 1) * share] }));
}

const MANIFESTO = manifestoWords(site.manifesto);

/** One manifesto word; its colour (not its opacity) follows the scroll, so it is readable at every step. */
function Word({ word, progress }: { word: ManifestoWord; progress: MotionValue<number> }) {
  const color = useScrollTransform(progress, word.range, [MUTED, INK], INK);
  return (
    <motion.span style={{ color }} className="mr-[0.25em] inline-block">
      {word.text}
    </motion.span>
  );
}

/** The manifesto, pinned while its words darken one by one. */
export function Manifesto() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  return (
    <section ref={ref} className="relative h-[280vh]">
      <ParallaxShapes variant={2} progress={scrollYProgress} className="sticky top-0 flex h-[100svh] items-center">
        <div className="site-container">
          <p className="display max-w-[20ch] text-[clamp(2rem,4.2vw,3.8rem)] leading-[1.02]">
            {MANIFESTO.map((word) => (
              <Word key={word.id} word={word} progress={scrollYProgress} />
            ))}
          </p>
        </div>
      </ParallaxShapes>
    </section>
  );
}

/* ---------------- Features (#how): one row per agent ---------------- */

const HILL = <path d="M0 60 C20 30 40 28 60 44 C75 56 90 40 120 60 Z" fill="var(--a1)" />;
const BACK_HILL = <path d="M0 60 C25 38 50 34 80 48 C95 54 105 44 120 50 L120 60 Z" fill="var(--a4)" />;

/** A small cloud for the motifs. */
function MotifCloud({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M8 20h34a8 8 0 0 0 0-16 11 11 0 0 0-20-4 9 9 0 0 0-14 7 7 7 0 0 0 0 13z" fill="#fff" stroke="var(--line)" />
    </g>
  );
}

/** A tiny scene from the hero for each agent: sun over hills, clouds, and a sunrise. */
const MOTIFS: Record<AgentName, ReactNode> = {
  mastermind: (
    <>
      {BACK_HILL}
      <circle cx="78" cy="34" r="14" fill="var(--a3)" />
      {HILL}
    </>
  ),
  workhorse: (
    <>
      <MotifCloud x={18} y={14} s={1.4} />
      <MotifCloud x={64} y={30} s={0.9} />
    </>
  ),
  devil: (
    <>
      <motion.circle
        cx="60"
        cy="58"
        r="20"
        fill="var(--a3)"
        initial={{ cy: 70 }}
        whileInView={{ cy: 46 }}
        viewport={{ once: true }}
        transition={{ duration: 1.4 }}
      />
      {BACK_HILL}
      {HILL}
    </>
  ),
};

/** One agent's row: its motif, role and headline, and what it does. */
function FeatureRow({ agent, title, order }: { agent: AgentName; title: string; order: number }) {
  const meta = AGENT_META[agent];
  return (
    <motion.li
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ duration: 0.8, delay: order * 0.05, ease: EASE_OUT_EXPO }}
      className="group grid items-center gap-4 border-b border-line py-8 md:grid-cols-12 md:gap-8"
    >
      <div className="md:col-span-2">
        <svg
          viewBox="0 0 120 60"
          className="h-16 w-32 overflow-visible transition-transform duration-500 ease-out-expo group-hover:-translate-y-1"
          aria-hidden
        >
          {MOTIFS[agent]}
        </svg>
      </div>
      <div className="transition-transform duration-500 ease-out-expo group-hover:translate-x-3 md:col-span-6">
        <p className="text-sm text-muted">{meta.alias}</p>
        <h3 className="display text-[clamp(2rem,4vw,3.4rem)]">{title}</h3>
      </div>
      <p className="max-w-[40ch] text-lg text-muted md:col-span-4">{meta.body}</p>
    </motion.li>
  );
}

/** "How it works" (#how): a calm list of the three agents on the paper band. */
export function Features() {
  return (
    <section id="how" className="scroll-mt-16 bg-bg-2">
      <ParallaxShapes variant={0} className="relative site-container py-20 md:py-24">
        <SectionHead title={site.featuresIntro.title} sub={site.featuresIntro.sub} />
        <ul className="border-t border-line">
          {site.features.map((f, order) => (
            <FeatureRow key={f.agent} agent={f.agent} title={f.title} order={order} />
          ))}
        </ul>
      </ParallaxShapes>
    </section>
  );
}

/* ---------------- Stats: numbers count up as the row scrolls through the screen ---------------- */

/** A number that counts up with the scroll (shown in full for reduced motion and to screen readers). */
function ScrubNumber({
  progress,
  range,
  to,
  suffix,
}: {
  progress: MotionValue<number>;
  range: [number, number];
  to: number;
  suffix: string;
}) {
  const value = useScrollTransform(progress, range, [0, to], to);
  const text = useTransform(value, (x) => `${Math.round(x).toLocaleString("en-IN")}${suffix}`);
  return (
    <>
      <span className="sr-only">
        {to.toLocaleString("en-IN")}
        {suffix}
      </span>
      <motion.span aria-hidden className="display block text-6xl tabular-nums md:text-7xl">
        {text}
      </motion.span>
    </>
  );
}

/** The numbers from the recorded birthday run. */
export function Stats() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 90%", "center 45%"] });
  const p = useSpring(scrollYProgress, { stiffness: 80, damping: 22 });
  return (
    <section ref={ref}>
      <ParallaxShapes variant={1} className="relative site-container py-24">
        <h2 className="display mb-12 max-w-[18ch] section-title">{site.run.statsTitle}</h2>
        <div className="grid gap-px overflow-hidden rounded-[6px] border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {site.stats.map((s, order) => (
            <div key={s.label} className="bg-bg-2 p-8">
              <ScrubNumber progress={p} range={[order * 0.1, 0.6 + order * 0.1]} to={s.value} suffix={s.suffix} />
              <p className="mt-3 text-muted">{s.label}</p>
            </div>
          ))}
        </div>
      </ParallaxShapes>
    </section>
  );
}
