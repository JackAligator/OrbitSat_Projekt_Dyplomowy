// src/components/mct/Starfield.tsx
"use client";

import { useEffect, useRef } from "react";

type Props = {
  className?: string;
  density?: number;
  tint?: string;
  animate?: boolean;
  amplitude?: number;
  minAlpha?: number;
  ignoreReducedMotion?: boolean;
  highDPI?: boolean;
  cover?: "viewport" | "page";
};

type Star = { x:number; y:number; r:number; base:number; phase:number; speed:number; };

export default function Starfield({
  className,
  density = 150,
  tint = "rgb(5,10,20)",
  animate = true,
  amplitude = 0.35,
  minAlpha = 0.25,
  ignoreReducedMotion = false,
  highDPI = true,
  cover = "viewport",            
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const starsRef = useRef<Star[]>([]);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    let stopped = false;
    const DPR = highDPI ? Math.max(1, Math.min(3, window.devicePixelRatio || 1)) : 1;

    const baseW = 1920, baseH = 1080, baseArea = baseW * baseH;

    const docHeight = () =>
      Math.max(
        document.body.scrollHeight,
        document.documentElement.scrollHeight,
        document.body.offsetHeight,
        document.documentElement.offsetHeight,
        document.body.clientHeight,
        document.documentElement.clientHeight
      );

    const sizeForCover = () => {
      const cssW = window.innerWidth;
      const cssH = cover === "page" ? docHeight() : window.innerHeight;
      return { cssW, cssH };
    };

    const init = () => {
      const { cssW, cssH } = sizeForCover();

      // CSS size
      c.style.width = cssW + "px";
      c.style.height = cssH + "px";

      // Pixel size
      c.width = Math.floor(cssW * DPR);
      c.height = Math.floor(cssH * DPR);

      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

      const area = cssW * cssH;
      const factor = Math.max(0.4, Math.min(2.5, area / baseArea));
      const count = Math.round(density * factor);

      const stars: Star[] = new Array(count).fill(0).map(() => ({
        x: Math.random() * cssW,
        y: Math.random() * cssH,
        r: Math.random() * 1.1 + 0.1,
        base: 0.2 + Math.random() * 0.6,
        phase: Math.random() * Math.PI * 2,
        speed: 0.10 + Math.random() * 0.25,
      }));
      starsRef.current = stars;
      drawStatic();
    };

    const drawStatic = () => {
      const stars = starsRef.current;
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, c.width, c.height);
      for (const s of stars) {
        const a = clamp(s.base, 0, 1);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.fill();
      }
    };

    const FPS = 30, FRAME = 1000 / FPS;
    let last = 0;
    const loop = (t: number) => {
      if (stopped) return;
      if (t - last < FRAME) { rafRef.current = requestAnimationFrame(loop); return; }
      last = t;

      const time = t / 1000;
      const stars = starsRef.current;

      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, c.width, c.height);

      for (const s of stars) {
        const a = clamp(s.base + Math.sin(time * s.speed + s.phase) * amplitude, minAlpha, 1);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        ctx.fill();
      }
      rafRef.current = requestAnimationFrame(loop);
    };

    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    const shouldAnimate = animate && (!prefersReduced || ignoreReducedMotion);

    // Reaguj na zmiany rozmiaru okna i… wysokości dokumentu
    const onResize = () => {
      const { cssW, cssH } = sizeForCover();
      const needResize = c.style.width !== cssW + "px" || c.style.height !== cssH + "px";
      if (!needResize) return;
      init();
      if (shouldAnimate) {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(loop);
      } else {
        drawStatic();
      }
    };

    const ro = new ResizeObserver(() => onResize());
    ro.observe(document.body);
    ro.observe(document.documentElement);

    init();
    if (shouldAnimate) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(loop);
    } else {
      drawStatic();
    }

    window.addEventListener("resize", onResize);

    return () => {
      stopped = true;
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
  }, [density, tint, animate, amplitude, minAlpha, ignoreReducedMotion, highDPI, cover]);

  return <canvas ref={canvasRef} className={className ?? ""} />;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
