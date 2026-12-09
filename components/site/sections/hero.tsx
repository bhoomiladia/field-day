"use client";

import { useState } from "react";
import Image from "next/image";
import { motion, useScroll, type MotionValue } from "motion/react";
import { site } from "@/lib/landing";
import { HeroBg } from "../backgrounds";
import { EASE_OUT_EXPO, useScrollTransform } from "../motion";
import { CloudField } from "../transitions";
import { KineticHeadline } from "../ui/kinetic-headline";
import { Button, RotatingText } from "../ui/primitives";

/** Seconds before the intro animation starts. */
const LOAD = 0.2;

const HERO_CLOUDS = [
  { top: "13%", left: "6%", w: "clamp(120px,13vw,210px)", depth: 0.5, drift: 50, delay: LOAD },
  { top: "22%", left: "80%", w: "clamp(100px,10vw,170px)", depth: 0.35, drift: -40, delay: LOAD + 0.2, desktopOnly: true },
  { top: "45%", left: "-2%", w: "clamp(140px,16vw,260px)", depth: 0.25, drift: 60, delay: LOAD + 0.4, opacity: 0.95, desktopOnly: true },
  { top: "40%", left: "74%", w: "clamp(90px,8vw,140px)", depth: 0.6, drift: -30, delay: LOAD + 0.5, opacity: 0.9, desktopOnly: true },
  { top: "8%", left: "56%", w: "clamp(70px,6vw,110px)", depth: 0.7, drift: 30, delay: LOAD + 0.3, opacity: 0.85 },
];

/** The headline, the rotating event type, the pitch and the two calls to action; drifts up and fades as you scroll. */
function HeroCopy({ scrollY }: { scrollY: MotionValue<number> }) {
  const y = useScrollTransform(scrollY, [0, 800], [0, 120], 0);
  const opacity = useScrollTransform(scrollY, [0, 650], [1, 0], 1);
  // The rotating word holds still while keyboard focus is on the calls to action.
  const [focused, setFocused] = useState(false);
  const { hero } = site;
  return (
    <motion.div
      style={{ y, opacity }}
      className="relative z-10 mx-auto flex w-full max-w-[1100px] flex-1 flex-col items-center justify-center px-5 pt-24 pb-[33svh] text-center md:px-8"
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: LOAD }} className="mb-5 text-muted">
        {hero.kicker}
      </motion.p>
      <KineticHeadline lines={hero.headline} delay={LOAD} className="text-[clamp(2.8rem,6.4vw,6.2rem)]" />
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: LOAD + 0.7, duration: 0.9, ease: EASE_OUT_EXPO }}
        className="mt-7 flex flex-col items-center"
      >
        <p className="mb-2 text-xl">
          {hero.rotatingPrefix} <RotatingText words={hero.rotatingWords} paused={focused} className="border-b-2 border-a1 font-semibold" />
        </p>
        <p className="max-w-[34rem] text-lg leading-relaxed text-muted">{hero.sub}</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Button href={hero.primaryCta.href}>{hero.primaryCta.label}</Button>
          <Button href={hero.secondaryCta.href} variant="ghost">
            {hero.secondaryCta.label}
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}

/** The sun and the painted hills. The sun sinks faster than the hills as you scroll. */
function HeroArt({ scrollY }: { scrollY: MotionValue<number> }) {
  const sunY = useScrollTransform(scrollY, [0, 700], [0, 260], 0);
  const artY = useScrollTransform(scrollY, [0, 800], [0, 80], 0);
  const artScale = useScrollTransform(scrollY, [0, 800], [1, 1.15], 1);
  return (
    <>
      <motion.div style={{ y: sunY }} className="pointer-events-none absolute bottom-[14svh] left-[78%] z-0 -translate-x-1/2" aria-hidden>
        <motion.div
          className="aspect-square h-[min(34svh,30vw)] rounded-full bg-a3"
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: LOAD + 0.2, duration: 1.4, ease: EASE_OUT_EXPO }}
        />
      </motion.div>
      <motion.div
        style={{ y: artY, scale: artScale }}
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-[40svh] origin-bottom"
      >
        <motion.div
          className="relative h-full w-full [mask-image:linear-gradient(to_bottom,#000_72%,transparent)]"
          initial={{ opacity: 0, y: 60 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: LOAD, duration: 1.4, ease: EASE_OUT_EXPO }}
        >
          <Image
            src={site.hero.artImage}
            alt={site.hero.artAlt}
            fill
            preload
            fetchPriority="high"
            sizes="100vw"
            className="object-cover object-top"
          />
        </motion.div>
      </motion.div>
    </>
  );
}

/** The landing hero: WebGL sky, floating clouds, the kinetic headline and the landscape. */
export function Hero() {
  const { scrollY } = useScroll();
  return (
    <section className="relative isolate flex min-h-[100svh] flex-col overflow-hidden">
      <HeroBg />
      <CloudField clouds={HERO_CLOUDS} />
      <HeroCopy scrollY={scrollY} />
      <HeroArt scrollY={scrollY} />
    </section>
  );
}
