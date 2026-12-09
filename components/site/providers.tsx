"use client";

import type { ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { EASE_OUT_EXPO } from "./motion";

/** Global motion settings: animations respect the reduced-motion setting, and all of them share one easing curve. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ ease: EASE_OUT_EXPO }}>
      {children}
    </MotionConfig>
  );
}
