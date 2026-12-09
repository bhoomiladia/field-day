"use client";

import Image from "next/image";
import { motion, useScroll, useTransform } from "motion/react";
import { site } from "@/lib/landing";
import { HeroBg } from "../backgrounds";
import { CloudField } from "../transitions";
import { KineticHeadline } from "../ui/kinetic-headline";
import { Button, RotatingText } from "../ui/primitives";

const LOAD = site.showPreloader ? 1.9 : 0.2; // start after the preloader curtain

export function Hero() {
  const { scrollY } = useScroll();
  // parallax layers: text drifts slower than the illustration
  const textY = useTransform(scrollY, [0, 800], [0, 120]);
  const artY = useTransform(scrollY, [0, 800], [0, 80]);
  const artScale = useTransform(scrollY, [0, 800], [1, 1.15]);
  const fade = useTransform(scrollY, [0, 650], [1, 0]);
  const sunY = useTransform(scrollY, [0, 700], [0, 260]);

  return (
    <section className="relative isolate flex min-h-[100svh] flex-col overflow-hidden">
      <HeroBg />
      <CloudField
        clouds={[
          { top: "13%", left: "6%", w: "clamp(120px,13vw,210px)", depth: 0.5, drift: 50, delay: LOAD },
          { top: "22%", left: "80%", w: "clamp(100px,10vw,170px)", depth: 0.35, drift: -40, delay: LOAD + 0.2, desktopOnly: true },
          { top: "45%", left: "-2%", w: "clamp(140px,16vw,260px)", depth: 0.25, drift: 60, delay: LOAD + 0.4, opacity: 0.95, desktopOnly: true },
          { top: "40%", left: "74%", w: "clamp(90px,8vw,140px)", depth: 0.6, drift: -30, delay: LOAD + 0.5, opacity: 0.9, desktopOnly: true },
          { top: "8%", left: "56%", w: "clamp(70px,6vw,110px)", depth: 0.7, drift: 30, delay: LOAD + 0.3, opacity: 0.85 },
        ]}
      />

      <motion.div style={{ y: textY, opacity: fade }} className="relative z-10 mx-auto flex w-full max-w-[1100px] flex-1 flex-col items-center justify-center px-5 pb-[33svh] pt-24 text-center md:px-8">
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: LOAD - 0.2 }}
          className="mb-5 text-muted"
        >
          {site.hero.kicker}
        </motion.p>

        <KineticHeadline lines={site.hero.headline} delay={LOAD} className="text-[clamp(2.8rem,6.4vw,6.2rem)]" />

        <motion.div
          initial={{ opacity: 0, y: 24, filter: "blur(8px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ delay: LOAD + 0.7, duration: 0.9 }}
          className="mt-7 flex flex-col items-center"
        >
          <p className="mb-2 text-xl">
            {site.hero.rotatingPrefix}{" "}
            <RotatingText words={site.hero.rotatingWords} className="border-b-2 border-a1 font-semibold" />
          </p>
          <p className="max-w-[34rem] text-lg leading-relaxed text-muted">{site.hero.sub}</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Button href={site.hero.primaryCta.href}>{site.hero.primaryCta.label}</Button>
            <Button href={site.hero.secondaryCta.href} variant="ghost">{site.hero.secondaryCta.label}</Button>
          </div>
        </motion.div>
      </motion.div>


      {/* sun sits behind the peaks and sinks faster than the hills when you scroll */}
          <motion.div style={{ y: sunY }} className="pointer-events-none absolute bottom-[14svh] left-[78%] z-0 -translate-x-1/2">
            <motion.div
              className="aspect-square h-[min(34svh,30vw)] rounded-full bg-a3"
              initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              transition={{ delay: LOAD + 0.2, duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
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
              transition={{ delay: LOAD, duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
            >
              <Image src={site.hero.artImage} alt="Painted green hills in front of snowy mountains" fill priority sizes="100vw" className="object-cover object-top" />
            </motion.div>
          </motion.div>
    </section>
  );
}
