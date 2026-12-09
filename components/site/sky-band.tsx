"use client";

/** Planner page backdrop: a band of sky with WebGL clouds, graphic clouds and the sun, fading into the page. */
import { Clouds } from "./clouds";
import { CloudField } from "./transitions";

export function SkyBand() {
  return (
    <div className="no-print pointer-events-none absolute inset-x-0 top-0 -z-10 h-[78svh] overflow-hidden" aria-hidden>
      <Clouds dprCap={1.25} className="absolute inset-0 h-full w-full" />
      <div className="absolute -right-[6vw] top-[14%] aspect-square w-[min(34vh,30vw)] rounded-full bg-a3 opacity-90" />
      <CloudField
        clouds={[
          { top: "16%", left: "52%", w: "clamp(110px,11vw,190px)", drift: 40, depth: 0.2 },
          { top: "34%", left: "84%", w: "clamp(90px,9vw,150px)", drift: -30, depth: 0.3, delay: 0.3 },
          { top: "60%", left: "4%", w: "clamp(100px,10vw,170px)", drift: 35, depth: 0.25, delay: 0.5, opacity: 0.9 },
        ]}
      />
      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-b from-transparent to-bg" />
    </div>
  );
}
