"use client";

import dynamic from "next/dynamic";

/** The WebGL clouds, loaded on the client only and in their own chunk, so the shader stays out of the first page load. */
export const Clouds = dynamic(() => import("./webgl").then((m) => m.CloudsCanvas), { ssr: false });
