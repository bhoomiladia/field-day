"use client";

/** The closing sections: what you get (landscape cards sliding sideways), the FAQ and the call to action. */
import { useId, useRef, useState } from "react";
import { AnimatePresence, motion, useScroll } from "motion/react";
import { Plus } from "lucide-react";
import clsx from "clsx";
import { site, type Hour } from "@/lib/landing";
import { Landscape } from "../landscape";
import { THROUGH_VIEWPORT, useScrollTransform } from "../motion";
import { CloudField, ParallaxShapes } from "../transitions";
import { Button, Reveal } from "../ui/primitives";

/* ---------------- Use cases (#product): the same landscape at different hours ---------------- */

interface Sky {
  label: string;
  gradient: string;
  sunX: string;
  sunBottom: string;
  filter: string;
}

const SKIES: Record<Hour, Sky> = {
  dawn: {
    label: "Dawn",
    gradient: "linear-gradient(to bottom, #f9d9b8, #f6e6cf)",
    sunX: "22%",
    sunBottom: "46%",
    filter: "saturate(.9) brightness(1.02)",
  },
  morning: { label: "Morning", gradient: "linear-gradient(to bottom, #b9d3e2, #eef0e6)", sunX: "38%", sunBottom: "70%", filter: "none" },
  afternoon: {
    label: "Afternoon",
    gradient: "linear-gradient(to bottom, #a8c8dc, #e6eee8)",
    sunX: "62%",
    sunBottom: "76%",
    filter: "saturate(1.1)",
  },
  dusk: {
    label: "Dusk",
    gradient: "linear-gradient(to bottom, #f2b48a, #f7d9b6)",
    sunX: "78%",
    sunBottom: "44%",
    filter: "sepia(.25) saturate(.9) brightness(.92)",
  },
};

/** One use-case card, painted at its hour of the day. */
function UseCaseCard({ hour, title, body }: { hour: Hour; title: string; body: string }) {
  const sky = SKIES[hour];
  return (
    <li className="relative h-[440px] w-[80vw] shrink-0 overflow-hidden rounded-[6px] border border-line md:w-[420px]">
      <div className="absolute inset-0" style={{ filter: sky.filter }}>
        <Landscape
          clouds={false}
          sky={sky.gradient}
          sunX={sky.sunX}
          sunBottom={sky.sunBottom}
          sunSize="26%"
          hills="58%"
          sizes="(min-width: 768px) 420px, 80vw"
        />
      </div>
      <article className="relative flex h-full flex-col justify-between p-5">
        <p className="text-sm text-ink">{sky.label}</p>
        <div className="rounded-[4px] bg-bg-2/95 p-5">
          <h3 className="display text-3xl">{title}</h3>
          <p className="mt-2 text-muted">{body}</p>
        </div>
      </article>
    </li>
  );
}

/** "What you get" (#product): the cards slide sideways as you scroll past (and wrap instead, for reduced motion). */
export function UseCases() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: THROUGH_VIEWPORT });
  const x = useScrollTransform(scrollYProgress, [0.1, 0.9], ["6%", "-30%"], "0%");
  return (
    <section id="product" ref={ref} className="scroll-mt-16 overflow-hidden py-24">
      <div className="site-container mb-12">
        <h2 className="display max-w-[16ch] section-title">{site.useCasesTitle}</h2>
      </div>
      <motion.ul
        style={{ x }}
        className="flex w-max gap-5 px-5 motion-reduce:w-auto motion-reduce:flex-wrap motion-reduce:justify-center md:px-8"
      >
        {site.useCases.map((u) => (
          <UseCaseCard key={u.title} hour={u.hour} title={u.title} body={u.body} />
        ))}
      </motion.ul>
    </section>
  );
}

/* ---------------- FAQ ---------------- */

/** One question: a heading with a disclosure button, and its answer panel. */
function FaqItem({ q, a, open, onToggle }: { q: string; a: string; open: boolean; onToggle: () => void }) {
  const id = useId();
  const buttonId = `${id}-question`;
  const panelId = `${id}-answer`;
  return (
    <div className="border-b border-line">
      <h3>
        <button
          id={buttonId}
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex w-full items-center justify-between gap-6 py-6 text-left text-xl"
        >
          {q}
          <motion.span
            animate={{ rotate: open ? 45 : 0 }}
            className={clsx(
              "grid h-9 w-9 shrink-0 place-items-center rounded-[4px] transition-colors",
              open ? "bg-a1 text-on-a1" : "bg-bg-3",
            )}
            aria-hidden
          >
            <Plus size={18} aria-hidden />
          </motion.span>
        </button>
      </h3>
      <div id={panelId}>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <p className="max-w-[60ch] pb-6 text-lg leading-relaxed text-muted">{a}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

/** The FAQ (#faq): an accordion that keeps one answer open at a time. */
export function FAQ() {
  const [open, setOpen] = useState<string | null>(site.faq[0]?.q ?? null);
  return (
    <ParallaxShapes variant={1} className="relative">
      <section id="faq" className="site-container grid gap-10 py-24 md:grid-cols-12 md:py-32">
        <h2 className="display section-title md:col-span-4">{site.faqTitle}</h2>
        <div className="md:col-span-7 md:col-start-6">
          {site.faq.map((f) => (
            <FaqItem key={f.q} q={f.q} a={f.a} open={open === f.q} onToggle={() => setOpen(open === f.q ? null : f.q)} />
          ))}
        </div>
      </section>
    </ParallaxShapes>
  );
}

/* ---------------- CTA ---------------- */

const CTA_CLOUDS = [
  { top: "10%", left: "58%", w: "clamp(90px,10vw,170px)", drift: -40 },
  { top: "34%", left: "84%", w: "clamp(70px,7vw,120px)", drift: 30, delay: 0.4, opacity: 0.9 },
  { top: "46%", left: "36%", w: "clamp(80px,8vw,140px)", drift: 35, delay: 0.2, opacity: 0.9 },
];

/** The closing call to action, on the landscape with live clouds. */
export function CTA() {
  return (
    <section className="site-container py-16">
      <div className="relative isolate overflow-hidden rounded-[6px] border border-line">
        <Landscape className="-z-10" sizes="(min-width: 1240px) 1240px, 100vw" sunX="76%" sunBottom="44%" sunSize="24%" hills="50%" />
        <CloudField className="-z-10" clouds={CTA_CLOUDS} />
        <div className="grid gap-6 p-8 pt-16 pb-[22rem] md:p-16 md:pb-[24rem]">
          <Reveal>
            <h2 className="display max-w-[12ch] text-[clamp(2.6rem,6.5vw,6rem)]">{site.cta.headline}</h2>
          </Reveal>
          <Reveal delay={0.1}>
            <p className="max-w-[40ch] text-lg">{site.cta.sub}</p>
          </Reveal>
          <Reveal delay={0.2}>
            <Button href={site.cta.button.href}>{site.cta.button.label}</Button>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
