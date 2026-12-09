"use client";

/**
 * WebGL clouds: raw WebGL1, no three.js, colours read from the CSS variables.
 * Frames are drawn only while the canvas is on screen and the tab is visible, at a reduced resolution
 * (the clouds are soft, so it doesn't show). Reduced motion, or `still`, draws a single frame instead.
 */
import { useEffect, useRef } from "react";
import { hexToRgb } from "@/lib/color";
import { usePrefersReducedMotion } from "./motion";

const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";

// Two layers of fbm puffs drifting across a pale sky, warmed near the pointer.
const FRAG = `
precision highp float;
uniform vec2 u_res; uniform float u_time; uniform vec2 u_mouse; uniform float u_scroll;
uniform vec3 u_bg; uniform vec3 u_c2; uniform vec3 u_c3;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){v+=a*noise(p);p=m*p;a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/u_res; vec2 p=(gl_FragCoord.xy-.5*u_res)/u_res.y;
  vec2 m=(u_mouse-.5*u_res)/u_res.y;
  vec3 top=mix(u_c2,vec3(.42,.62,.78),.35);
  vec3 col=mix(mix(u_bg,u_c2,.35),top,smoothstep(.25,1.,uv.y));
  for(int i=0;i<2;i++){
    float fi=float(i);
    vec2 q=p*(.85+fi*.5)+vec2(u_time*(.02+fi*.015),fi*7.3+u_scroll*.2);
    float d=fbm(q)*.75+fbm(q*2.3+u_time*.02)*.25;
    float c=smoothstep(.55-fi*.03,.585-fi*.03,d);
    float shade=smoothstep(.45,.75,fbm(q+vec2(0.,.08)));
    vec3 cc=mix(mix(vec3(1.),u_c2,.45),vec3(1.),.35+shade*.65);
    cc+=u_c3*.08*exp(-length(p-m)*2.5);
    col=mix(col,cc,c*(1.-fi*.15));
  }
  gl_FragColor=vec4(col,1.);
}`;

/** Rendering resolution relative to the (capped) device pixel ratio. */
const RENDER_SCALE = 0.6;
/** The moment the still frame shows: the clouds are well formed by then. */
const STILL_SECONDS = 12;
/** How quickly the light follows the pointer (share of the gap closed per frame). */
const POINTER_EASE = 0.06;

interface Uniforms {
  res: WebGLUniformLocation | null;
  time: WebGLUniformLocation | null;
  mouse: WebGLUniformLocation | null;
  scroll: WebGLUniformLocation | null;
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(shader));
  return shader;
}

/** Compiles the program, uploads the full-screen triangle and the theme colours; null if WebGL refuses. */
function initScene(gl: WebGLRenderingContext): Uniforms | null {
  const program = gl.createProgram();
  const vert = compile(gl, gl.VERTEX_SHADER, VERT);
  const frag = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  if (!program || !vert || !frag) return null;
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const css = getComputedStyle(document.documentElement);
  const colour = (name: string) => hexToRgb(css.getPropertyValue(name));
  gl.uniform3fv(gl.getUniformLocation(program, "u_bg"), colour("--bg"));
  gl.uniform3fv(gl.getUniformLocation(program, "u_c2"), colour("--a2"));
  gl.uniform3fv(gl.getUniformLocation(program, "u_c3"), colour("--a3"));
  const at = (name: string) => gl.getUniformLocation(program, name);
  return { res: at("u_res"), time: at("u_time"), mouse: at("u_mouse"), scroll: at("u_scroll") };
}

interface RendererOptions {
  dprCap: number;
  still: boolean;
}

/** Owns one canvas: its GL context, observers, listeners and frame loop. */
class CloudRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly options: RendererOptions;
  private readonly gl: WebGLRenderingContext | null;
  private readonly resizeObserver = new ResizeObserver(() => this.resize());
  private readonly intersection: IntersectionObserver | null;
  private readonly start = performance.now() - Math.random() * 10_000;
  private readonly pointer = { x: 0.5, y: 0.5, clientX: -1, clientY: -1 };
  private uniforms: Uniforms | null = null;
  private onScreen = true;
  private raf = 0;

  constructor(canvas: HTMLCanvasElement, options: RendererOptions) {
    this.canvas = canvas;
    this.options = options;
    this.gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false });
    this.intersection = options.still ? null : new IntersectionObserver(this.onIntersect);
    if (!this.gl) {
      canvas.style.background = "var(--bg-3)";
      return;
    }
    this.uniforms = initScene(this.gl);
    canvas.addEventListener("webglcontextlost", this.onContextLost);
    canvas.addEventListener("webglcontextrestored", this.onContextRestored);
    this.resizeObserver.observe(canvas);
    this.intersection?.observe(canvas);
    if (!options.still) {
      document.addEventListener("visibilitychange", this.schedule);
      window.addEventListener("pointermove", this.onPointer, { passive: true });
    }
    this.resize();
  }

  /** Stops the loop and releases the observers and listeners. The context is left to the GC (forcing a loss breaks a remount). */
  destroy(): void {
    cancelAnimationFrame(this.raf);
    this.resizeObserver.disconnect();
    this.intersection?.disconnect();
    this.canvas.removeEventListener("webglcontextlost", this.onContextLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onContextRestored);
    document.removeEventListener("visibilitychange", this.schedule);
    window.removeEventListener("pointermove", this.onPointer);
  }

  private resize(): void {
    if (!this.gl) return;
    const scale = Math.min(window.devicePixelRatio || 1, this.options.dprCap) * RENDER_SCALE;
    this.canvas.width = Math.max(1, Math.floor(this.canvas.clientWidth * scale));
    this.canvas.height = Math.max(1, Math.floor(this.canvas.clientHeight * scale));
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    if (this.options.still) this.draw(STILL_SECONDS);
    else this.schedule();
  }

  /** Runs the frame loop only while the canvas is on screen and the tab is visible. */
  private readonly schedule = (): void => {
    const live = this.onScreen && document.visibilityState === "visible" && this.uniforms !== null;
    if (live && !this.raf) this.raf = requestAnimationFrame(this.frame);
    if (!live && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  };

  private readonly frame = (now: number): void => {
    this.raf = 0;
    this.followPointer();
    this.draw((now - this.start) / 1000);
    this.schedule();
  };

  private followPointer(): void {
    if (this.pointer.clientX < 0) return;
    const r = this.canvas.getBoundingClientRect();
    const tx = (this.pointer.clientX - r.left) / Math.max(1, r.width);
    const ty = 1 - (this.pointer.clientY - r.top) / Math.max(1, r.height);
    this.pointer.x += (tx - this.pointer.x) * POINTER_EASE;
    this.pointer.y += (ty - this.pointer.y) * POINTER_EASE;
  }

  private draw(seconds: number): void {
    const { gl, uniforms: u } = this;
    if (!gl || !u) return;
    const { width, height } = this.canvas;
    gl.uniform2f(u.res, width, height);
    gl.uniform1f(u.time, seconds);
    gl.uniform2f(u.mouse, this.pointer.x * width, this.pointer.y * height);
    gl.uniform1f(u.scroll, this.options.still ? 0 : window.scrollY / Math.max(1, window.innerHeight));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private readonly onIntersect = (entries: IntersectionObserverEntry[]): void => {
    this.onScreen = entries.at(-1)?.isIntersecting ?? false;
    this.schedule();
  };

  private readonly onPointer = (e: PointerEvent): void => {
    this.pointer.clientX = e.clientX;
    this.pointer.clientY = e.clientY;
  };

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault(); // allows the browser to restore the context
    this.uniforms = null;
    this.schedule();
  };

  private readonly onContextRestored = (): void => {
    if (this.gl) this.uniforms = initScene(this.gl);
    this.resize();
  };
}

interface CloudsCanvasProps {
  className?: string;
  /** Upper bound on the device pixel ratio used for rendering. */
  dprCap?: number;
  /** Draw one frame and stop, for backdrops behind content people read or type into. */
  still?: boolean;
}

/** A full-bleed canvas of drifting WebGL clouds. Decorative, so it is hidden from assistive technology. */
export function CloudsCanvas({ className, dprCap = 1.5, still = false }: CloudsCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const frozen = usePrefersReducedMotion() || still;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const renderer = new CloudRenderer(canvas, { dprCap, still: frozen });
    return () => renderer.destroy();
  }, [dprCap, frozen]);

  return <canvas ref={ref} className={className} aria-hidden />;
}
