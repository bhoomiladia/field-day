"use client";

import { useRef } from "react";
import { motion, useScroll } from "motion/react";
import { site } from "@/lib/landing";
import { useScrollTransform } from "./motion";
import { SiteLink } from "./ui/site-link";

/** The site footer: a note, the site links and a giant wordmark that rises into place as the page ends. */
export function Footer() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const y = useScrollTransform(scrollYProgress, [0, 1], ["60%", "0%"], "0%");
  return (
    <footer ref={ref} className="relative mt-16 overflow-hidden border-t border-line">
      <div className="site-container flex flex-col justify-between gap-8 py-14 md:flex-row">
        <p className="max-w-[30ch] text-muted">{site.footer.note}</p>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-8 gap-y-3">
            {site.footer.links.map((l) => (
              <li key={l.href}>
                <SiteLink href={l.href} className="hover:text-a1">
                  {l.label}
                </SiteLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <motion.p
        style={{ y }}
        className="display text-gradient px-3 text-center text-[22vw] leading-[0.78] whitespace-nowrap select-none"
        aria-hidden
      >
        {site.name}
      </motion.p>
    </footer>
  );
}
