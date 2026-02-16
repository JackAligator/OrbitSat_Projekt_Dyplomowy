// src/components/landing/ShootingStars.tsx
"use client";
import { useEffect, useRef } from "react";

export default function ShootingStars({ count = 1 }: { count?: number }) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = containerRef.current!;
    if (!root) return;

    const star = document.createElement("div");
    star.className = "shooting-star";
    root.appendChild(star);

    let cancel = false;
    let timeoutId: number | null = null;

    const vw = () => Math.max(document.documentElement.clientWidth, window.innerWidth || 0);
    const vh = () => Math.max(document.documentElement.clientHeight, window.innerHeight || 0);
    const rand = (min: number, max: number) => min + Math.random() * (max - min);
    const rint = (min: number, max: number) => Math.floor(rand(min, max + 1));
    const rpow = (min: number, max: number, p: number) => min + (max - min) * Math.pow(Math.random(), p);

    const pick = <T,>(pairs: Array<[T, number]>) => {
      const total = pairs.reduce((s, [, w]) => s + w, 0);
      let r = Math.random() * total;
      for (const [v, w] of pairs) { if ((r -= w) <= 0) return v; }
      return pairs[pairs.length - 1][0];
    };

    const inForbiddenCorner = (x: number, y: number, W: number, H: number) => {
      const leftBottom  = x < 0.15 * W && y > 0.70 * H;
      const rightBottom = x > 0.85 * W && y > 0.70 * H;
      const rightTop    = x > 0.85 * W && y < 0.25 * H;
      return leftBottom || rightBottom || rightTop;
    };

    const chooseMode = (): "long" | "regular" | "skim" | "meteor" =>
      pick([
        ["long",    0.33],
        ["regular", 0.42],
        ["skim",    0.15],
        ["meteor",  0.10],
      ]);

    const chooseTrajectory = (W: number, H: number) => {
      const startY = Math.random() < 0.94 ? rpow(0.03 * H, 0.48 * H, 0.7) : rand(0.48 * H, 0.64 * H);
      const mode = chooseMode();

      let startX: number;
      let angleDeg: number;
      let dx: number;

      if (mode === "long") {
        startX   = rand(0.015 * W, 0.18 * W);
        angleDeg = rand(12, 20);
        dx       = 1.6 * W - startX;
      } else if (mode === "skim") {
        startX   = rand(0.02 * W, 0.22 * W);
        angleDeg = rand(10, 16);
        dx       = 1.35 * W - startX;
      } else if (mode === "meteor") {
        startX   = rand(0.03 * W, 0.28 * W);
        angleDeg = rand(16, 26);
        dx       = 1.25 * W - startX;
      } else {
        startX   = rand(0.03 * W, 0.25 * W);
        angleDeg = rand(18, 30);
        dx       = 1.30 * W - startX;
      }

      if (inForbiddenCorner(startX, startY, W, H)) {
        startX = rand(0.10 * W, 0.30 * W);
      }

      const angleRad = (angleDeg * Math.PI) / 180;
      const dyBase   = Math.tan(angleRad) * dx;
      const dyJitter = dyBase * rand(-0.06, 0.06);
      const dy       = dyBase + dyJitter;

      return { mode, startX, startY, angleRad, dx, dy };
    };

    const chooseRest = (durationMs: number) => {
      const bucket = pick<"short" | "mid" | "long" | "super">([
        ["short", 30],
        ["mid",   24],
        ["long",  28],
        ["super", 18],
      ]);

      if (bucket === "short") {
        const base = rpow(100, 430, 0.6);
        const plus = Math.min(160, durationMs * rand(0.05, 0.14));
        if (Math.random() < 0.2) return rand(60, 120);
        return base + plus + rand(0, 140);
      }
      if (bucket === "mid") {
        const base = rpow(360, 820, 1.0);
        const plus = Math.min(220, durationMs * rand(0.08, 0.18));
        return base + plus + rand(0, 180);
      }
      if (bucket === "long") {
        const base = rpow(820, 1350, 1.25);
        return base + rand(0, 240);
      }
      return rpow(1400, 2500, 1.35) + rand(0, 240);
    };

    const chooseEasing = () =>
      pick<string>([
        ["cubic-bezier(0.33,0.6,0.45,1)", 4],
        ["cubic-bezier(0.25,0.55,0.4,0.98)", 3],
        ["cubic-bezier(0.4,0.7,0.6,1)", 2],
        ["cubic-bezier(0.5,0.8,0.7,1)", 1.5],
        ["ease-in", 1],
      ]);

    const arm = () => {
      const W = vw();
      const H = vh();

      const { mode, startX, startY, angleRad, dx, dy } = chooseTrajectory(W, H);
      const pathLength = Math.hypot(dx, dy);

      const baseMin = mode === "meteor" ? 1400 : 1200;
      const baseMax = mode === "meteor" ? 1900 : 1600;
      const pxPerSec = rpow(baseMin, baseMax, Math.random());
      const durationMs = Math.max(720, Math.min(2800, (pathLength / pxPerSec) * 1000));

      const primeDelay = rpow(60, 1000, 0.85);

      const s = star.style;
      s.opacity = "0";
      s.width = `${rint(mode === "meteor" ? 90 : 78, mode === "meteor" ? 160 : 148)}px`;
      s.top = `${startY}px`;
      s.left = `${startX}px`;
      s.transform = `translate3d(0,0,0) rotate(${angleRad}rad)`;

      star.getAnimations().forEach((a) => a.cancel());
      if (timeoutId) { clearTimeout(timeoutId); timeoutId = null; }

      timeoutId = window.setTimeout(() => {
        if (cancel) return;

        star.getAnimations().forEach((a) => a.cancel());

        const appearAt = Math.random() * (0.12 - 0.06) + 0.06;
        const frames = [
          { transform: `translate3d(0,0,0) rotate(${angleRad}rad)`, opacity: 0 },
          { opacity: 1, offset: appearAt },
          {
            transform: `translate3d(${dx}px, ${dy}px, 0) rotate(${angleRad}rad)`,
            opacity: 0,
          },
        ] as Keyframe[];

        const anim = star.animate(frames, {
          duration: durationMs,
          easing: chooseEasing(),
          fill: "forwards",
        });

        anim.finished
          .catch(() => {})
          .then(() => {
            if (cancel) return;
            if (timeoutId) { clearTimeout(timeoutId); timeoutId = null; }
            const restMs = chooseRest(durationMs);
            timeoutId = window.setTimeout(arm, restMs);
          });
      }, primeDelay);
    };

    arm();

    return () => {
      cancel = true;
      if (timeoutId) clearTimeout(timeoutId);
      star.getAnimations().forEach((a) => a.cancel());
      star.remove();
    };
  }, [count]);

  return (
    <div
      ref={containerRef}
      className="pointer-events-none absolute inset-0 z-20"
      aria-hidden
    />
  );
}
