"use client";

import Image from "next/image";
import clsx from "clsx";
import { site } from "@/lib/landing";
import { Clouds } from "./clouds";

interface LandscapeProps {
  /** Live WebGL clouds; without them the sky is the `sky` gradient. */
  clouds?: boolean;
  /** Horizontal position of the sun's centre. */
  sunX?: string;
  /** How far above the bottom the sun's centre sits. */
  sunBottom?: string;
  sunSize?: string;
  /** Height of the hills strip. */
  hills?: string;
  /** CSS background when clouds are off. */
  sky?: string;
  /** How wide the box renders, so the browser picks a small enough image. */
  sizes?: string;
  className?: string;
}

const DEFAULT_SKY = "linear-gradient(to bottom, color-mix(in oklab, var(--a2) 40%, var(--bg)), var(--bg))";

/** The hero's world in a box: a sky (WebGL clouds or a gradient), a sun and the painted hills. Used by the CTA and the use-case cards. */
export function Landscape({
  clouds = true,
  sunX = "72%",
  sunBottom = "38%",
  sunSize = "30%",
  hills = "52%",
  sky = DEFAULT_SKY,
  sizes = "100vw",
  className,
}: LandscapeProps) {
  return (
    <div className={clsx("pointer-events-none absolute inset-0 overflow-hidden", className)} aria-hidden>
      {clouds ? (
        <Clouds dprCap={1.25} className="absolute inset-0 h-full w-full" />
      ) : (
        <div className="absolute inset-0" style={{ background: sky }} />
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
