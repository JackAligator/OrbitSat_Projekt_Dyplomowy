// src/app/page.tsx
"use client";

import { useEffect, useState } from "react";
import Starfield from "@/components/mct/Starfield";
import StartTestButton from "@/components/mct/StartTestButton";
import Aurora from "@/components/landing/Aurora";
import ShootingStars from "@/components/landing/ShootingStars";
import { motion } from "framer-motion";

export default function HomePage() {
  const [isMobile, setIsMobile] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    const mMobile = window.matchMedia?.("(max-width: 640px)");
    const mReduce = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const apply = () => {
      setIsMobile(Boolean(mMobile?.matches));
      setReduceMotion(Boolean(mReduce?.matches));
    };
    apply();
    mMobile?.addEventListener?.("change", apply);
    mReduce?.addEventListener?.("change", apply);
    return () => {
      mMobile?.removeEventListener?.("change", apply);
      mReduce?.removeEventListener?.("change", apply);
    };
  }, []);

  const starDensity = reduceMotion ? 0 : isMobile ? 85 : 140;
  const starAmplitude = reduceMotion ? 0 : isMobile ? 0.45 : 0.3;
  const starMinAlpha = isMobile ? 0.12 : 0.08;
  const shootingCount = reduceMotion ? 0 : isMobile ? 1 : 3;
  const showAurora = !reduceMotion;

  return (
    <main
      className="
        relative min-h-screen
        pb-[env(safe-area-inset-bottom)]
        flex flex-col items-center justify-center overflow-hidden
        text-white
        bg-[#050a14]
      "
    >
      {/* 0. Grid Pattern - Techniczna siatka w tle */}
      <div className="absolute inset-0 z-0 bg-grid-pattern pointer-events-none opacity-40" />

      {/* 1. Tło gwiazd — nad siatką, pod resztą */}
      <Starfield
        className="absolute inset-0 z-0 pointer-events-none"
        animate={!reduceMotion}
        density={starDensity}
        amplitude={starAmplitude}
        minAlpha={starMinAlpha}
        cover="page"
      />

      {/* 2. Aurora — subtelniejsza niż wcześniej */}
      {showAurora && (
        <Aurora
          className={`z-10 transition-opacity duration-700 mix-blend-screen opacity-30 ${isMobile ? "opacity-20" : "opacity-30"
            }`}
        />
      )}

      {/* 3. Spadająca gwiazda */}
      {shootingCount > 0 && <ShootingStars count={shootingCount} />}

      {/* 4. Treść — najwyżej */}
      <div className="relative z-30 text-center space-y-10 px-4 max-w-2xl">
        <div className="space-y-4">
          {/* Branding - Techniczny */}
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="flex flex-col items-center gap-2"
          >
            <h1 className="text-5xl md:text-7xl font-bold tracking-tighter font-[family-name:var(--font-space-grotesk)] text-transparent bg-clip-text bg-gradient-to-b from-white to-white/70">
              OrbitSat
            </h1>
            <div className="flex items-center gap-2 text-[10px] md:text-xs tracking-[0.2em] text-cyan-400/80 font-mono uppercase">
              <span className="w-2 h-2 rounded-full bg-cyan-500 animate-pulse" />
              <span>v1.0.4 RC [Protokół Mackwortha]</span>
            </div>
          </motion.div>

          {/* Opis - Bardziej "Briefing" niż "Marketing" */}
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1, delay: 0.3 }}
            className="text-gray-400 text-sm md:text-base leading-relaxed max-w-lg mx-auto font-light"
          >
            Test czujności inspirowany zegarem Mackwortha. 12-minutowy pomiar czujności oraz&nbsp;skłonności do błądzenia myślami.
            <br className="hidden md:block" />
            Wymagana pełna koncentracja wzrokowa.
          </motion.p>
        </div>

        {/* Sekcja Akcji */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: "easeOut", delay: 0.6 }}
          className="inline-block relative group cursor-pointer"
        >
          {/* Ozdobne linie celownika wokół przycisku */}
          <div className="absolute -inset-4 border border-white/5 rounded-lg scale-90 group-hover:scale-100 transition-transform duration-500" />
          <div className="absolute top-1/2 -left-6 w-4 h-[1px] bg-white/10" />
          <div className="absolute top-1/2 -right-6 w-4 h-[1px] bg-white/10" />

          <StartTestButton />
        </motion.div>

      </div>
    </main>
  );
}
