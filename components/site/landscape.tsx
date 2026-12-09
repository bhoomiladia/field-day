"use client";

/** The hero's world in a box: clouds (optional), a sun and the painted hills. Used by the CTA, sign-in page and cards. */
import Image from "next/image";
import clsx from "clsx";
import { site } from "@/lib/landing";
import { Clouds } from "./clouds";

type Props = {
  clouds?: boolean;
  sunX?: string; // horizontal position of the sun's centre
  sunBottom?: string; // how far above the bottom the sun's centre sits
  sunSize?: string;
  hills?: string; // height of the hills strip
  sky?: string; // CSS background when clouds are off
  sizes?: string; // how wide the box renders, so the browser picks a small enough image
  className?: string;
};

export function Landscape({ clouds = true, sunX = "72%", sunBottom = "38%", sunSize = "30%", hills = "52%", sky, sizes = "100vw", className }: Props) {
  return (
    <div className={clsx("pointer-events-none absolute inset-0 overflow-hidden", className)} aria-hidden>
      {clouds ? (
        <Clouds dprCap={1.25} className="absolute inset-0 h-full w-full" />
      ) : (
        <div className="absolute inset-0" style={{ background: sky ?? "linear-gradient(to bottom, color-mix(in oklab, var(--a2) 40%, var(--bg)), var(--bg))" }} />
      )}
      <div
        className="absolute aspect-square -translate-x-1/2 translate-y-1/2 rounded-full bg-a3"
        style={{ left: sunX, bottom: sunBottom, width: sunSize }}
      />
      <div className="absolute inset-x-0 bottom-0" style={{ height: hills }}>
        <Image src={site.hero.artImage} alt="" fill sizes={sizes} className="object-cover object-top" />
      </div>
    </div>
  );
}
