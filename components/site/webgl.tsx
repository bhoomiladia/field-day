"use client";

/**
 * WebGL clouds — raw WebGL1, no three.js. Colours come from the CSS variables.
 * Renders only while on screen and freezes to a still frame for reduced motion.
 */
import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import { hexToRgb } from "@/lib/color";

const VERT = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

const COMMON = `
precision highp float;
uniform vec2 u_res; uniform float u_time; uniform vec2 u_mouse; uniform float u_scroll;
uniform vec3 u_bg; uniform vec3 u_c1; uniform vec3 u_c2; uniform vec3 u_c3; uniform vec3 u_ink;
uniform float u_hover; uniform float u_hour; uniform float u_light;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<5;i++){v+=a*noise(p);p=m*p;a*=.5;}return v;}
`;

const SHADERS = {
  // Soft cloudscape: a few large, separate puffs drifting across a pale sky, lit from the pointer side
  clouds: COMMON + `
void main(){
  vec2 uv=gl_FragCoord.xy/u_res; vec2 p=(gl_FragCoord.xy-.5*u_res)/u_res.y;
  vec2 m=(u_mouse-.5*u_res)/u_res.y;
  // clear sky blue at the top, warming into the beige page near the bottom
  vec3 top=mix(u_c2,vec3(.42,.62,.78),.35);
  vec3 sky=mix(mix(u_bg,u_c2,.35),top,smoothstep(.25,1.,uv.y));
  vec3 col=sky;
  for(int i=0;i<2;i++){
    float fi=float(i);
    vec2 q=p*(.85+fi*.5)+vec2(u_time*(.02+fi*.015),fi*7.3+u_scroll*.2);
    float d=fbm(q)*.75+fbm(q*2.3+u_time*.02)*.25;
    float c=smoothstep(.55-fi*.03,.585-fi*.03,d);
    float shade=smoothstep(.45,.75,fbm(q+vec2(0.,.08)));          // bright tops, soft grey-blue undersides
    vec3 cc=mix(mix(vec3(1.),u_c2,.45),vec3(1.),.35+shade*.65);
    cc+=u_c3*.08*exp(-length(p-m)*2.5);
    col=mix(col,cc,c*(1.-fi*.15));
  }
  gl_FragColor=vec4(col,1.);
}`,
};

export type ShaderName = keyof typeof SHADERS;


export function ShaderCanvas({
  shader, className, hour = 0, active = false, dprCap = 1.5,
}: { shader: ShaderName; className?: string; hour?: number; active?: boolean; dprCap?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduce = useReducedMotion();
  const live = useRef({ hour, active });
  useEffect(() => { live.current = { hour, active }; }, [hour, active]);

  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false, powerPreference: "high-performance" });
    if (!gl) { canvas.style.background = "var(--bg-3)"; return; }

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, SHADERS[shader]));
    gl.linkProgram(prog); gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const U = (n: string) => gl.getUniformLocation(prog, n);
    const css = getComputedStyle(document.documentElement);
    const col = (v: string) => hexToRgb(css.getPropertyValue(v));
    gl.uniform3fv(U("u_bg"), col("--bg"));
    gl.uniform3fv(U("u_c1"), col("--a1"));
    gl.uniform3fv(U("u_c2"), col("--a2"));
    gl.uniform3fv(U("u_c3"), col("--a3"));
    gl.uniform3fv(U("u_ink"), col("--ink"));
    const bg = col("--bg");
    gl.uniform1f(U("u_light"), 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2] > 0.5 ? 1 : 0);

    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    let w = 1, h = 1;
    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr)); canvas.height = Math.max(1, Math.floor(h * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(canvas);

    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      mouse.tx = (e.clientX - r.left) / r.width; mouse.ty = 1 - (e.clientY - r.top) / r.height;
    };
    window.addEventListener("pointermove", onMove);

    let visible = true, raf = 0, hover = 0;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !raf && !reduce) raf = requestAnimationFrame(draw);
    });
    io.observe(canvas);

    const start = performance.now() - Math.random() * 10000;
    function draw(now: number) {
      raf = 0;
      if (!gl) return;
      mouse.x += (mouse.tx - mouse.x) * 0.06; mouse.y += (mouse.ty - mouse.y) * 0.06;
      hover += ((live.current.active ? 1 : 0) - hover) * 0.08;
      gl.uniform2f(U("u_res"), canvas.width, canvas.height);
      gl.uniform1f(U("u_time"), reduce ? 12 : (now - start) / 1000);
      gl.uniform2f(U("u_mouse"), mouse.x * canvas.width, mouse.y * canvas.height);
      gl.uniform1f(U("u_scroll"), window.scrollY / Math.max(1, window.innerHeight));
      gl.uniform1f(U("u_hover"), hover);
      gl.uniform1f(U("u_hour"), live.current.hour);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (visible && !reduce) raf = requestAnimationFrame(draw);
    }
    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      window.removeEventListener("pointermove", onMove);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [shader, reduce, dprCap]);

  return <canvas ref={ref} className={className} aria-hidden />;
}

/** Shorthand used by ./clouds (the only shader the site uses). */
export function CloudsCanvas(props: { className?: string; dprCap?: number }) {
  return <ShaderCanvas shader="clouds" {...props} />;
}
