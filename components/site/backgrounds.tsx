"use client";

import { Clouds } from "./clouds";

/** Hero background: soft WebGL clouds drifting across a pale sky, with a glow that keeps the headline readable. */
export function HeroBg() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <Clouds className="absolute inset-0 h-full w-full" />
      <div className="absolute inset-0 bg-[radial-gradient(34%_26%_at_50%_36%,color-mix(in_oklab,var(--bg)_55%,transparent),transparent)]" />
    </div>
  );
}
