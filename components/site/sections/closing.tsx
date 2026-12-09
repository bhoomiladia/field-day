"use client";

/** What you get (landscape cards sliding sideways), FAQ, CTA, footer. */
import { useRef, useState } from "react";
import { AnimatePresence, motion, useScroll, useTransform } from "motion/react";
import { Plus } from "lucide-react";
import clsx from "clsx";
import { site } from "@/lib/landing";
import { linkProps } from "@/lib/links";
import { Landscape } from "../landscape";
import { Button, Reveal } from "../ui/primitives";
import { CloudField, ParallaxShapes } from "../transitions";

/* ---------------- Use cases: the same landscape at different hours; the row slides sideways as you scroll past ---------------- */
const HOURS = [
  { label: "Dawn", sky: "linear-gradient(to bottom, #f9d9b8, #f6e6cf)", sunX: "22%", sunBottom: "46%", filter: "saturate(.9) brightness(1.02)" },
  { label: "Morning", sky: "linear-gradient(to bottom, #b9d3e2, #eef0e6)", sunX: "38%", sunBottom: "70%", filter: "none" },
  { label: "Afternoon", sky: "linear-gradient(to bottom, #a8c8dc, #e6eee8)", sunX: "62%", sunBottom: "76%", filter: "saturate(1.1)" },
  { label: "Dusk", sky: "linear-gradient(to bottom, #f2b48a, #f7d9b6)", sunX: "78%", sunBottom: "44%", filter: "sepia(.25) saturate(.9) brightness(.92)" },
  { label: "Night", sky: "linear-gradient(to bottom, #2c3e4f, #4f6470)", sunX: "70%", sunBottom: "72%", filter: "brightness(.55) saturate(.7) hue-rotate(10deg)" },
];

export function UseCases() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const x = useTransform(scrollYProgress, [0.1, 0.9], ["6%", "-30%"]);

  return (
    <section id="product" ref={ref} className="scroll-mt-16 overflow-hidden py-24">
      <div className="mx-auto mb-12 w-full max-w-[1240px] px-5 md:px-8">
        <h2 className="display max-w-[16ch] text-[clamp(2.2rem,4.6vw,4.2rem)]">A plan you can use today</h2>
      </div>
      <motion.div style={{ x }} className="flex w-max gap-5 pl-5 md:pl-8">
        {site.useCases.map((u, i) => {
          const h = HOURS[i % HOURS.length];
          return (
            <article key={u.title} className="relative h-[440px] w-[80vw] shrink-0 overflow-hidden rounded-[6px] border border-line md:w-[420px]">
              <div className="absolute inset-0" style={{ filter: h.filter }}>
                <Landscape clouds={false} sky={h.sky} sunX={h.sunX} sunBottom={h.sunBottom} sunSize="26%" hills="58%" sizes="(min-width: 768px) 420px, 80vw" />
              </div>
              {i === 4 && <span className="absolute left-[70%] top-[18%] h-16 w-16 -translate-x-1/2 rounded-full bg-[#f3ebdf] shadow-[18px_-8px_0_0_#2c3e4f]" aria-hidden />}
              <div className="relative flex h-full flex-col justify-between p-5">
                <span className={clsx("text-sm", i === 4 ? "text-white/90" : "text-ink/70")}>{h.label}</span>
                <div className="rounded-[4px] bg-bg-2/95 p-5">
                  <h3 className="display text-3xl">{u.title}</h3>
                  <p className="mt-2 text-muted">{u.body}</p>
                </div>
              </div>
            </article>
          );
        })}
      </motion.div>
    </section>
  );
}

/* ---------------- FAQ ---------------- */
export function FAQ() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <ParallaxShapes variant={1}><section id="faq" className="mx-auto grid max-w-[1240px] gap-10 px-5 py-24 md:grid-cols-12 md:px-8 md:py-32">
      <h2 className="display text-[clamp(2.2rem,4.6vw,4.2rem)] md:col-span-4">Questions, answered</h2>
      <div className="md:col-span-7 md:col-start-6">
        {site.faq.map((f, i) => {
          const isOpen = open === i;
          return (
            <div key={f.q} className="border-b border-line">
              <button onClick={() => setOpen(isOpen ? null : i)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-6 py-6 text-left text-xl">
                {f.q}
                <motion.span animate={{ rotate: isOpen ? 45 : 0 }} className={clsx("grid h-9 w-9 shrink-0 place-items-center rounded-[4px] transition-colors", isOpen ? "bg-a1 text-on-a1" : "bg-bg-3")}><Plus size={18} /></motion.span>
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <p className="max-w-[60ch] pb-6 text-lg leading-relaxed text-muted">{f.a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </section></ParallaxShapes>
  );
}

/* ---------------- CTA on a WebGL panel ---------------- */
export function CTA() {
  return (
    <section className="mx-auto max-w-[1240px] px-5 py-16 md:px-8">
      <div className="relative isolate overflow-hidden rounded-[6px] border border-line">
        <Landscape className="-z-10" sizes="(min-width: 1240px) 1240px, 100vw" sunX="76%" sunBottom="44%" sunSize="24%" hills="50%" />
        <CloudField className="-z-10" clouds={[
          { top: "10%", left: "58%", w: "clamp(90px,10vw,170px)", drift: -40 },
          { top: "34%", left: "84%", w: "clamp(70px,7vw,120px)", drift: 30, delay: 0.4, opacity: 0.9 },
          { top: "46%", left: "36%", w: "clamp(80px,8vw,140px)", drift: 35, delay: 0.2, opacity: 0.9 },
        ]} />
        <div className="grid gap-6 p-8 pb-[22rem] pt-16 md:p-16 md:pb-[24rem]">
          <Reveal><h2 className="display max-w-[12ch] text-[clamp(2.6rem,6.5vw,6rem)]">{site.cta.headline}</h2></Reveal>
          <Reveal delay={0.1}><p className="max-w-[40ch] text-lg">{site.cta.sub}</p></Reveal>
          <Reveal delay={0.2}><Button href={site.cta.button.href}>{site.cta.button.label}</Button></Reveal>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Footer with giant wordmark ---------------- */
export function Footer() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const y = useTransform(scrollYProgress, [0, 1], ["60%", "0%"]);
  return (
    <footer ref={ref} className="relative mt-16 overflow-hidden border-t border-line">
      <div className="mx-auto flex max-w-[1240px] flex-col justify-between gap-8 px-5 py-14 md:flex-row md:px-8">
        <p className="max-w-[30ch] text-muted">{site.footer.note}</p>
        <nav className="flex flex-wrap gap-x-8 gap-y-3" aria-label="Footer">
          {site.footer.links.map((l) => <a key={l.label} {...linkProps(l.href)} className="hover:text-a1">{l.label}</a>)}
        </nav>
      </div>
      <motion.p style={{ y }} className="display select-none whitespace-nowrap px-3 text-center text-[22vw] leading-[0.78] text-gradient" aria-hidden>
        {site.name}
      </motion.p>
    </footer>
  );
}
