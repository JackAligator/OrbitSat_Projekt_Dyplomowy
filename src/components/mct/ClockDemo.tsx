// src/components/mct/ClockDemo.tsx
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { STEP_MS, STEP_DEG } from "@/lib/mct/protocol";

type FlashPreset = "soft" | "medium" | "strong";

type Props = {
  stepMs?: number;
  singleStepDeg?: number;
  radius?: number;
  loop?: boolean;
  // Intensywność rozbłysku (flash) na bodźcu krytycznym 
  flash?: FlashPreset;
};

export default function ClockDemo({
  stepMs = STEP_MS,
  singleStepDeg = STEP_DEG,
  radius = 120,
  loop = true,
  flash = "medium",
}: Props) {
  const satR = 6;
  const strokeW = 2;
  const pad = useMemo(() => Math.ceil(satR + strokeW + 2), [satR, strokeW]);
  const stepRad = useMemo(() => (singleStepDeg * Math.PI) / 180, [singleStepDeg]);

  const [angle, setAngle] = useState(0);
  const [isCritical, setIsCritical] = useState(false);
  const timerRef = useRef<number | null>(null);
  const seqRef = useRef(0);

  // Sekwencja: 1 = zwykły, 2 = krytyczny (podwójny skok)
  const sequence = useMemo(() => [1, 1, 1, 2, 1, 1, 2, 1] as const, []);

  useEffect(() => {
    function tick() {
      const stepMul = sequence[seqRef.current % sequence.length];

      setAngle((prev) => (prev + stepMul * stepRad) % (Math.PI * 2));
      setIsCritical(stepMul === 2);
      if (stepMul === 2) window.setTimeout(() => setIsCritical(false), 250);

      seqRef.current += 1;
      if (!loop && seqRef.current >= sequence.length) {
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = null;
        return;
      }
      timerRef.current = window.setTimeout(tick, stepMs);
    }

    timerRef.current = window.setTimeout(tick, stepMs);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [loop, sequence, stepMs, stepRad]);

  // Presety intensywności
  const preset = useMemo(() => {
    switch (flash) {
      case "soft":
        return {
          bump: 2,                 // powiększenie promienia
          growDur: 0.16,           // animacja powiększenia satelity
          shadowIdle: "drop-shadow(0 0 3px rgba(255,255,255,0.25))",
          shadowFlash: "drop-shadow(0 0 10px rgba(255,255,255,0.9)) brightness(1.4)",
          haloStroke: "rgba(255,255,255,0.25)",
          haloFromExtra: 2,
          haloToExtra: 10,
          haloWidth: 2,
          haloDur: 0.18,
        };
      case "strong":
        return {
          bump: 6,
          growDur: 0.22,
          shadowIdle: "drop-shadow(0 0 5px rgba(255,255,255,0.35))",
          shadowFlash: "drop-shadow(0 0 20px rgba(255,255,255,0.95)) brightness(2.1)",
          haloStroke: "rgba(255,255,255,0.5)",
          haloFromExtra: 4,
          haloToExtra: 18,
          haloWidth: 4,
          haloDur: 0.28,
        };
      case "medium":
      default:
        return {
          bump: 4,
          growDur: 0.18,
          shadowIdle: "drop-shadow(0 0 4px rgba(255,255,255,0.3))",
          shadowFlash: "drop-shadow(0 0 14px rgba(255,255,255,0.95)) brightness(1.8)",
          haloStroke: "rgba(255,255,255,0.35)",
          haloFromExtra: 2,
          haloToExtra: 14,
          haloWidth: 3,
          haloDur: 0.22,
        };
    }
  }, [flash]);

  const width = radius * 2 + pad * 2;
  const height = width;
  const cx = pad + radius;
  const cy = pad + radius;

  const x = cx + radius * Math.cos(angle - Math.PI / 2);
  const y = cy + radius * Math.sin(angle - Math.PI / 2);

  return (
    <div className="relative inline-block" style={{ width, height }}>
      <svg width={width} height={height} className="drop-shadow-[0_0_20px_rgba(0,0,0,0.35)]">
        {/* orbita */}
        <circle cx={cx} cy={cy} r={radius} strokeWidth={strokeW} className="stroke-white/60" fill="none" />

        {/* markery co 24° */}
        {Array.from({ length: 15 }).map((_, i) => {
          const a = -Math.PI / 2 + i * stepRad;
          const mx = cx + (radius - satR - 4) * Math.cos(a);
          const my = cy + (radius - satR - 4) * Math.sin(a);
          return <circle key={i} cx={mx} cy={my} r="2" className="fill-white/40" />;
        })}

        {/* satelita z presetem flasza */}
        <motion.circle
          cx={x}
          cy={y}
          r={satR}
          className="fill-white"
          animate={isCritical ? { r: satR + preset.bump } : { r: satR }}
          transition={{ type: "tween", duration: preset.growDur, ease: "easeOut" }}
          style={{ filter: isCritical ? preset.shadowFlash : preset.shadowIdle }}
        />

        {/* „halo” podczas bodźca krytycznego */}
        {isCritical && (
          <motion.circle
            cx={x}
            cy={y}
            r={satR + preset.haloFromExtra}
            fill="none"
            stroke={preset.haloStroke}
            strokeWidth={preset.haloWidth}
            initial={{ opacity: 0, r: satR + preset.haloFromExtra }}
            animate={{ opacity: [0.6, 0], r: satR + preset.haloToExtra }}
            transition={{ duration: preset.haloDur, ease: "easeOut" }}
          />
        )}
      </svg>
    </div>
  );
}
