"use client";

/** Page chrome: the scroll progress bar and the floating navbar with its mobile menu. */
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring } from "motion/react";
import { Menu, X } from "lucide-react";
import clsx from "clsx";
import { site, type NavLink } from "@/lib/landing";
import { EASE_IN_OUT, EASE_OUT_EXPO } from "./motion";
import { Button } from "./ui/primitives";
import { SiteLink } from "./ui/site-link";

/* ---------------- Scroll progress bar ---------------- */

/** A thin bar along the top of the window that fills as the page scrolls. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  return (
    <motion.div
      className="fixed inset-x-0 top-0 z-[70] h-[3px] origin-left bg-gradient-to-r from-a1 via-a2 to-a3"
      style={{ scaleX }}
      aria-hidden
    />
  );
}

/* ---------------- Navbar ---------------- */

const MENU_ID = "mobile-menu";
/** Scroll depth (px) after which scrolling down tucks the navbar away. */
const HIDE_AFTER_PX = 400;

/** Tucks the bar away while scrolling down the page and brings it back on the way up. */
function useHideOnScroll(locked: boolean) {
  const { scrollY } = useScroll();
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, "change", (v) => {
    const prev = scrollY.getPrevious() ?? 0;
    setHidden(v > prev && v > HIDE_AFTER_PX && !locked);
    setScrolled(v > 30);
  });
  const reveal = useCallback(() => setHidden(false), []);
  return { hidden, scrolled, reveal };
}

/**
 * While the mobile menu is open: focus moves to its first link, the page behind it is inert,
 * and Escape closes it and returns focus to the toggle.
 */
function useMenuFocus(open: boolean, close: () => void, toggle: RefObject<HTMLButtonElement | null>): void {
  useEffect(() => {
    if (!open) return undefined;
    document.getElementById(MENU_ID)?.querySelector("a")?.focus();
    const behind = Array.from(document.querySelectorAll<HTMLElement>("#content, footer"));
    behind.forEach((el) => el.toggleAttribute("inert", true));
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      toggle.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      behind.forEach((el) => el.toggleAttribute("inert", false));
    };
  }, [open, close, toggle]);
}

/** The desktop links, with a pill that slides to the hovered one. */
function DesktopLinks({ links }: { links: NavLink[] }) {
  const [active, setActive] = useState<string | null>(null);
  return (
    <ul className="hidden items-center gap-1 md:flex" onPointerLeave={() => setActive(null)}>
      {links.map((l) => (
        <li key={l.href} className="relative">
          <a
            href={l.href}
            onPointerEnter={() => setActive(l.href)}
            className="relative z-10 block px-4 py-2 text-sm text-muted transition-colors hover:text-ink"
          >
            {l.label}
          </a>
          {active === l.href && (
            <motion.span
              layoutId="nav-pill"
              className="absolute inset-0 rounded-[4px] bg-bg-3"
              transition={{ type: "spring", stiffness: 400, damping: 32 }}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

/** The full-screen menu for small screens. */
function MobileMenu({ links, secondary, onNavigate }: { links: NavLink[]; secondary: NavLink; onNavigate: () => void }) {
  return (
    <motion.div
      id={MENU_ID}
      className="fixed inset-0 z-40 flex flex-col justify-end bg-bg/95 p-6 pb-14 backdrop-blur-xl md:hidden"
      initial={{ clipPath: "circle(0% at 92% 6%)" }}
      animate={{ clipPath: "circle(150% at 92% 6%)" }}
      exit={{ clipPath: "circle(0% at 92% 6%)" }}
      transition={{ duration: 0.7, ease: EASE_IN_OUT }}
    >
      <nav aria-label="Menu" className="flex flex-col">
        {links.map((l, n) => (
          <motion.a
            key={l.href}
            href={l.href}
            onClick={onNavigate}
            className="display border-b border-line py-4 text-4xl"
            initial={{ opacity: 0, x: -30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.25 + n * 0.06 }}
          >
            {l.label}
          </motion.a>
        ))}
        <SiteLink href={secondary.href} onClick={onNavigate} className="mt-6 text-muted">
          {secondary.label}
        </SiteLink>
      </nav>
    </motion.div>
  );
}

interface NavbarProps {
  links?: NavLink[];
  cta?: NavLink;
  secondary?: NavLink;
}

/**
 * The floating navbar. It hides while scrolling down and comes back on the way up or when keyboard focus enters it
 * (so a focused link is never covered). The planner page passes its own links and button.
 */
export function Navbar({ links = site.nav, cta = site.hero.primaryCta, secondary = site.navSecondary }: NavbarProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const { hidden, scrolled, reveal } = useHideOnScroll(open);
  useMenuFocus(open, close, toggleRef);

  return (
    <>
      <motion.header
        className="fixed inset-x-0 top-4 z-50 flex justify-center px-4"
        animate={{ y: hidden ? -110 : 0 }}
        transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
        onFocusCapture={reveal}
      >
        <nav
          className={clsx(
            "flex w-full max-w-site items-center justify-between rounded-[4px] border px-3 py-2 pl-5 transition-all duration-500",
            scrolled ? "border-line bg-bg-2/70 shadow-[0_10px_40px_-15px_rgba(0,0,0,.35)] backdrop-blur-xl" : "border-transparent",
          )}
          aria-label="Main"
        >
          <Link href="/" className="display text-2xl">
            {site.name}
          </Link>
          <DesktopLinks links={links} />
          <div className="flex items-center gap-2">
            <SiteLink href={secondary.href} className="hidden px-3 text-sm text-muted hover:text-ink sm:block">
              {secondary.label}
            </SiteLink>
            <div className="hidden sm:block">
              <Button href={cta.href} className="!h-10 !px-5 !text-sm">
                {cta.label}
              </Button>
            </div>
            <button
              ref={toggleRef}
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="grid h-10 w-10 place-items-center rounded-[4px] bg-bg-3 md:hidden"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              aria-controls={MENU_ID}
            >
              {open ? <X size={18} aria-hidden /> : <Menu size={18} aria-hidden />}
            </button>
          </div>
        </nav>
      </motion.header>

      <AnimatePresence>{open && <MobileMenu links={links} secondary={secondary} onNavigate={close} />}</AnimatePresence>
    </>
  );
}
