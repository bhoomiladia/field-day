"use client";

/** Page chrome: scroll progress, preloader and the navbar. */
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring, animate,
} from "motion/react";
import { Menu, X } from "lucide-react";
import clsx from "clsx";
import { site } from "@/lib/landing";
import { linkProps } from "@/lib/links";
import { Button } from "./ui/primitives";

/* ---------------- Scroll progress bar ---------------- */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  return <motion.div className="fixed inset-x-0 top-0 z-[70] h-[3px] origin-left bg-gradient-to-r from-a1 via-a2 to-a3" style={{ scaleX }} />;
}

/* ---------------- Preloader (counter then curtain) ---------------- */
export function Preloader() {
  const [done, setDone] = useState(!site.showPreloader);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (done) return;
    let seen = false;
    try { seen = sessionStorage.getItem("lp-loaded") === "1"; } catch {}
    if (seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDone(true);
      return;
    }
    const c = animate(0, 100, { duration: 1.6, ease: [0.65, 0, 0.35, 1], onUpdate: (v) => setN(Math.round(v)), onComplete: () => {
      try { sessionStorage.setItem("lp-loaded", "1"); } catch {}
      setTimeout(() => setDone(true), 150);
    } });
    return () => c.stop();
  }, [done]);

  return (
    <AnimatePresence>
      {!done && (
        <motion.div
          className="fixed inset-0 z-[200] flex flex-col justify-between bg-a1 p-6 text-on-a1 md:p-10"
          exit={{ clipPath: "inset(0 0 100% 0)" }}
          initial={{ clipPath: "inset(0 0 0% 0)" }}
          transition={{ duration: 0.9, ease: [0.76, 0, 0.24, 1] }}
        >
          <span className="display text-2xl">{site.name}</span>
          <div className="flex items-end justify-between">
            <span className="max-w-[14rem] text-sm opacity-80">{site.description}</span>
            <span className="display text-[22vw] leading-[0.8] tabular-nums md:text-[16vw]">{n}</span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------------- Navbar (floating pill, hides on scroll down) ---------------- */
type NavLink = { label: string; href: string };

/** Floating nav. The planner page passes its own links and button. */
export function Navbar({ links = site.nav, cta = site.hero.primaryCta, secondary = site.navSecondary }: { links?: NavLink[]; cta?: NavLink; secondary?: NavLink } = {}) {
  const { scrollY } = useScroll();
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  useMotionValueEvent(scrollY, "change", (v) => {
    const prev = scrollY.getPrevious() ?? 0;
    setHidden(v > prev && v > 400 && !open);
    setScrolled(v > 30);
  });

  return (
    <>
      <motion.header
        className="fixed inset-x-0 top-4 z-50 flex justify-center px-4"
        animate={{ y: hidden ? -110 : 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <nav
          className={clsx(
            "flex w-full max-w-[1240px] items-center justify-between rounded-[4px] border px-3 py-2 pl-5 transition-all duration-500",
            scrolled ? "border-line bg-bg-2/70 shadow-[0_10px_40px_-15px_rgba(0,0,0,.35)] backdrop-blur-xl" : "border-transparent",
          )}
          aria-label="Main"
        >
          <Link href="/" className="display text-2xl">{site.name}</Link>
          <ul className="hidden items-center gap-1 md:flex" onPointerLeave={() => setActive(null)}>
            {links.map((l) => (
              <li key={l.href} className="relative">
                <a href={l.href} onPointerEnter={() => setActive(l.href)} className="relative z-10 block px-4 py-2 text-sm text-muted transition-colors hover:text-ink">
                  {l.label}
                </a>
                {active === l.href && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-[4px] bg-bg-3" transition={{ type: "spring", stiffness: 400, damping: 32 }} />}
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2">
            <a {...linkProps(secondary.href)} className="hidden px-3 text-sm text-muted hover:text-ink sm:block">{secondary.label}</a>
            <div className="hidden sm:block"><Button href={cta.href} className="!h-10 !px-5 !text-sm">{cta.label}</Button></div>
            <button onClick={() => setOpen(!open)} className="grid h-10 w-10 place-items-center rounded-[4px] bg-bg-3 md:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open}>
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </nav>
      </motion.header>

      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-40 flex flex-col justify-end bg-bg/95 p-6 pb-14 backdrop-blur-xl md:hidden"
            initial={{ clipPath: "circle(0% at 92% 6%)" }}
            animate={{ clipPath: "circle(150% at 92% 6%)" }}
            exit={{ clipPath: "circle(0% at 92% 6%)" }}
            transition={{ duration: 0.7, ease: [0.76, 0, 0.24, 1] }}
          >
            {links.map((l, i) => (
              <motion.a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="display border-b border-line py-4 text-4xl"
                initial={{ opacity: 0, x: -30 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.25 + i * 0.06 }}
              >
                {l.label}
              </motion.a>
            ))}
            <a {...linkProps(secondary.href)} onClick={() => setOpen(false)} className="mt-6 text-muted">{secondary.label}</a>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
