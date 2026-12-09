"use client";

/** The WebGL clouds, loaded on the client only, in their own chunk, so the shader code stays out of the first page load. */
import dynamic from "next/dynamic";

export const Clouds = dynamic(() => import("./webgl").then((m) => m.CloudsCanvas), { ssr: false });
