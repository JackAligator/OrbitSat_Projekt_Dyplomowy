// src/app/instructions/page.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Starfield from "@/components/mct/Starfield";
import { Button } from "@/components/ui/button";
import TechButton from "@/components/mct/TechButton";
import { motion, AnimatePresence } from "framer-motion";
import FadeIn from "@/components/motion/FadeIn";
import {
  generateBlockedSequence,
  evaluateTrial,
  type TrialSpec,
  type Response,
  type EvalResult,
} from "@/lib/mct/engine";
import {
  STEP_MS as TICK_MS,
  STEP_DEG,
  DOUBLE_STEP_DEG,
  RT_WINDOW_MS as WINDOW_MS,
} from "@/lib/mct/protocol";

// ───────────────────────────────────────────────────────────────────────────────
// Parametry rozgrzewki (~60 s)
const DEMO_TOTAL_STEPS = 60;
const DEMO_BLOCKS = 1;
const DEMO_CRIT_PER_BLOCK = 8;
const DEMO_MIN_GAP = 4;

const STOPS = Math.round(360 / STEP_DEG);
const STD_STEP_STOPS = Math.round(STEP_DEG / STEP_DEG);
const DEV_STEP_STOPS = Math.round(DOUBLE_STEP_DEG / STEP_DEG);

const ORBIT_COLOR = "rgba(255,255,255,0.75)";
const ORBIT_WIDTH = 2;
const SHOW_MARKERS = false;

// Rozmiary canvasa — spójne z /test
const MAX_CANVAS = 480;
const MIN_CANVAS = 240;

// Ile pionowej przestrzeni na napisy/przyciski wokół canvasa
function reservedVerticalSpace(innerHeight: number) {
  const base = 280; // nagłówek + status + przycisk + odstępy
  const bonus = innerHeight < 760 ? 40 : 0;
  return base + bonus;
}
// ───────────────────────────────────────────────────────────────────────────────

export default function InstructionsPage() {
  const router = useRouter();

  // KROKI: 0=Objective, 1=Calibration (Warmup), 2=Launch (Final)
  const [step, setStep] = useState(0);

  // Canvas + rozmiar
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState(420);

  useEffect(() => {
    let t: any;
    const calc = () => {
      const W = window.innerWidth;
      const H = window.innerHeight;
      // Zapas miejsca na naglowek, stepper i sekcje sterowania.
      const availH = Math.max(MIN_CANVAS, Math.floor(H - 340));
      const byWidth = Math.floor(W * (W < 768 ? 0.9 : 0.6));
      const target = Math.min(MAX_CANVAS, Math.max(MIN_CANVAS, Math.min(byWidth, availH)));
      setSize(target);
    };

    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(calc, 50);
    };

    calc();
    window.addEventListener("resize", onResize, { passive: true } as any);
    window.addEventListener("orientationchange", onResize as any, { passive: true } as any);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", onResize as any);
      window.removeEventListener("orientationchange", onResize as any);
    };
  }, []);

  const [running, setRunning] = useState(false);

  // Komunikaty
  const [message, setMessage] = useState("");
  const [initError, setInitError] = useState<string | null>(null);

  // Refs do logiki (Warmup Engine)
  const seqRef = useRef<TrialSpec[]>([]);
  const startTimeRef = useRef<number>(0);
  const currentTrialRef = useRef<number>(-1);
  const angleStopRef = useRef<number>(0);
  const responsesRef = useRef<Response[]>([]);
  const resultsRef = useRef<EvalResult[]>([]);
  const tickTimerRef = useRef<NodeJS.Timeout | null>(null);

  // mikro-feedback ring
  const flashActiveRef = useRef(false);
  const [justHit, setJustHit] = useState(false);
  const [summary, setSummary] = useState<{ deviants: number; hits: number } | null>(null);

  // Rysunek statyczny
  useEffect(() => {
    // Reset pozycji przy wejściu do kroku kalibracji, jeśli nie biegnie
    if (!running && step === 1) {
      // angleStopRef.current = 0; // Opcjonalnie resetuj
    }
    draw(angleStopRef.current);
  }, [size, running, step]);

  // ENGINE LOGIC 
  function reactNow() {
    if (!running) return;

    const now = performance.now();
    const elapsed = now - startTimeRef.current;
    const currentTrial = currentTrialRef.current;
    responsesRef.current.push({ atMs: elapsed, trialIndex: currentTrial });

    flashActiveRef.current = true;
    draw(angleStopRef.current);
    setTimeout(() => {
      flashActiveRef.current = false;
      draw(angleStopRef.current);
    }, 120);

    const trial = seqRef.current[currentTrial];
    if (trial) {
      const inWindow = elapsed >= trial.tStartMs && elapsed < trial.tStartMs + WINDOW_MS;
      if (trial.isDeviant && inWindow) {
        setJustHit(true);
        setTimeout(() => setJustHit(false), 650);
      }
    }
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.code === "Space") {
        e.preventDefault();

        // 1. Jeśli test biegnie -> Reakcja
        if (running) {
          reactNow();
          return;
        }

        // 2. Jeśli jesteśmy w kroku 1 (Kalibracja) i test nie biegnie -> Start
        if (step === 1 && !summary) {
          startDemo();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [running, step, summary]);

  function isInteractive(el: Element | null): boolean {
    if (!el) return false;
    return Boolean(
      el.closest(
        'button, a, input, textarea, select, label, [role="button"], [role="link"], .interactive'
      )
    );
  }
  const handleGlobalPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!running || step !== 1 || summary) return; // Reaguj tylko w kroku 1 (Calibration)
    if (e.pointerType === "mouse" && (e as any).button !== 0) return;
    const target = e.target as Element | null;
    if (isInteractive(target)) return;
    reactNow();
  };

  function draw(angleStop: number) {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    const cx = c.width / 2;
    const cy = c.height / 2;
    const radius = Math.min(c.width, c.height) / 2 - 40;

    ctx.clearRect(0, 0, c.width, c.height);

    // Orbita
    ctx.save();
    ctx.strokeStyle = ORBIT_COLOR;
    ctx.lineWidth = ORBIT_WIDTH;
    ctx.shadowColor = "rgba(255,255,255,0.6)";
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (SHOW_MARKERS) { }

    // Satelita
    const angle = (angleStop / STOPS) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;

    // Kropka
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = "white";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Poświata
    ctx.shadowColor = "white";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // Flash ring
    if (flashActiveRef.current) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.restore();
    }
  }

  function scheduleTick() {
    if (tickTimerRef.current) clearTimeout(tickTimerRef.current);
    const nextTrial = currentTrialRef.current + 1;
    if (nextTrial >= seqRef.current.length) {
      finishDemo();
      return;
    }
    const nextSpec = seqRef.current[nextTrial];
    const elapsed = performance.now() - startTimeRef.current;
    const timeUntilNext = nextSpec.tStartMs - elapsed;

    tickTimerRef.current = setTimeout(() => {
      executeTick(nextTrial);
    }, Math.max(0, timeUntilNext));
  }

  function executeTick(trialIndex: number) {
    if (trialIndex > 0) {
      const prev = seqRef.current[trialIndex - 1];
      const trialResponses = responsesRef.current.filter((r) => r.trialIndex === trialIndex - 1);
      const result = evaluateTrial(prev, trialResponses, WINDOW_MS);
      resultsRef.current.push(result);
    }
    const trial = seqRef.current[trialIndex];
    const stepVal = trial.isDeviant ? DEV_STEP_STOPS : STD_STEP_STOPS;
    angleStopRef.current = (angleStopRef.current + stepVal) % STOPS;
    currentTrialRef.current = trialIndex;

    draw(angleStopRef.current);
    scheduleTick();
  }

  function finishDemo() {
    // Oceń ostatni
    const curIdx = currentTrialRef.current;
    if (curIdx >= 0 && curIdx < seqRef.current.length) {
      const lastTrial = seqRef.current[curIdx];
      const lastResponses = responsesRef.current.filter(r => r.trialIndex === lastTrial.trialIndex);
      const lastResult = evaluateTrial(lastTrial, lastResponses, WINDOW_MS);
      resultsRef.current.push(lastResult);
    }

    if (tickTimerRef.current) clearTimeout(tickTimerRef.current);
    setRunning(false);

    const deviants = resultsRef.current.filter((r) => r.isDeviant).length;
    const hits = resultsRef.current.filter((r) => r.isDeviant && r.responded && r.correct).length;

    setSummary({ deviants, hits });
    setMessage("Kalibracja zakończona.");
  }

  function startDemo() {
    setInitError(null);
    try {
      seqRef.current = generateBlockedSequence({
        totalTrials: DEMO_TOTAL_STEPS,
        blocks: DEMO_BLOCKS,
        criticalPerBlock: DEMO_CRIT_PER_BLOCK,
        tickMs: typeof TICK_MS === "number" && TICK_MS > 0 ? TICK_MS : 1000,
        minGap: DEMO_MIN_GAP,
      });
    } catch (error) {
      console.error(error);
      setRunning(false);
      setMessage("");
      setInitError("Błąd inicjalizacji procedury - uruchom ponownie.");
      return;
    }
    responsesRef.current = [];
    resultsRef.current = [];
    currentTrialRef.current = -1;
    angleStopRef.current = 0;
    setSummary(null);
    setMessage("Kalibracja w toku... (Spacja na podwójny skok)");
    startTimeRef.current = performance.now();
    setRunning(true);
    executeTick(0);
  }

  // RENDER
  return (
    <main
      className="relative min-h-screen overflow-hidden text-white bg-[#050a14] flex flex-col"
      onPointerDown={handleGlobalPointerDown}
    >
      <div className="absolute inset-0 z-0 bg-grid-pattern opacity-20 pointer-events-none" />
      <Starfield
        className="absolute inset-0 z-0 pointer-events-none"
        density={120}
        amplitude={0.6}
        minAlpha={0.2}
      />

      {/* TOP BAR / STEPPER */}
      <div className="relative z-20 w-full max-w-4xl mx-auto pt-8 pb-4 px-6">
        <div className="flex items-center justify-center sm:justify-between mb-2">
          <div className="text-[10px] text-cyan-500 font-mono tracking-widest uppercase hidden sm:block">
            Odprawa Misji
          </div>
          <div className="text-[10px] text-gray-500 font-mono tracking-widest uppercase">
            Krok {step + 1} / 3
          </div>
        </div>
        {/* Stepper Dots */}
        <div className="flex gap-1 h-1 bg-gray-800/50 rounded-full overflow-hidden">
          <div className={`h-full bg-cyan-400 transition-all duration-500 ease-out`} style={{ width: step === 0 ? '33%' : step === 1 ? '66%' : '100%' }} />
        </div>
      </div>

      {/* CONTENT AREA */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-4">
        <AnimatePresence mode="wait">

          {/* STEP 0: OBJECTIVE */}
          {step === 0 && (
            <motion.div
              key="step-0"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="max-w-xl w-full"
            >
              <div className="bg-[#0f1420]/80 backdrop-blur-md border border-cyan-500/20 p-8 rounded-xl shadow-2xl relative overflow-hidden group">
                {/* Decor */}
                <div className="absolute top-0 right-0 p-3 opacity-20 group-hover:opacity-40 transition-opacity">
                  <div className="w-16 h-16 border-t-2 border-r-2 border-cyan-400 rounded-tr-xl" />
                </div>

                <h2 className="text-2xl font-[family-name:var(--font-space-grotesk)] font-bold text-white mb-6">
                  1. Cel Misji
                </h2>

                <div className="space-y-4 text-gray-300 font-light leading-relaxed text-sm md:text-base">
                  <p>
                    Twoim zadaniem jest utrzymanie ciągłego poziomu czujności podczas
                    obserwacji automatycznego systemu satelitarnego.
                  </p>
                  <p>
                    Satelita porusza się po orbicie ze stałą prędkością (1 skok na sekundę).
                    Twoim celem jest wykrycie <strong className="text-cyan-300 font-normal">anomalii nawigacyjnych (skoku o podwójnej długości)</strong>.
                  </p>
                  <p>
                    Na ten moment, czeka Cię mała rozgrzewka.
                  </p>
                </div>

                <div className="mt-8 flex justify-end">
                  <TechButton
                    onClick={() => setStep(1)}
                  >
                    PRZEJDŹ DO KALIBRACJI &gt;
                  </TechButton>
                </div>
              </div>
            </motion.div>
          )}

          {/* STEP 1: CALIBRATION (WARMUP) */}
          {step === 1 && (
            <motion.div
              key="step-1"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.05 }}
              className="w-full flex flex-col items-center"
            >
              {/* Status Label */}
              <div className="mb-4 text-center min-h-6">
                {!running && !summary && <span className="text-cyan-300 text-sm font-mono tracking-widest animate-pulse">SYSTEM W GOTOWOŚCI</span>}
                {running && <span className="text-orange-400 text-sm font-mono tracking-widest">ROZGRZEWKA W TOKU...</span>}
                {summary && <span className="text-green-400 text-sm font-mono tracking-widest">ROZGRZEWKA ZAKOŃCZONA</span>}
                {initError && (
                  <p className="mt-2 text-red-300 text-xs border border-red-500/30 bg-red-950/20 rounded px-3 py-2">
                    {initError}
                  </p>
                )}
              </div>

              {/* Canvas Container */}
              <div className="relative">
                <canvas
                  ref={canvasRef}
                  width={size}
                  height={size}
                  className="bg-transparent touch-none"
                />

                {/* Start Overlay */}
                {!running && !summary && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 rounded-full backdrop-blur-[1px] gap-3">
                    <Button
                      onClick={startDemo}
                      className="h-16 px-8 rounded-full border border-cyan-500/50 bg-cyan-950/80 hover:bg-cyan-900 text-cyan-100 font-[family-name:var(--font-space-grotesk)] text-lg shadow-[0_0_20px_rgba(34,211,238,0.2)]"
                    >
                      START
                    </Button>
                    <span className="text-[10px] text-cyan-300 font-mono tracking-wider uppercase bg-black/50 px-2 py-1 rounded">
                      lub naciśnij SPACJĘ
                    </span>
                  </div>
                )}

                {/* Summary Overlay */}
                {summary && (
                  <div className="absolute inset-0 flex items-center justify-center p-6 bg-black/60 rounded-full backdrop-blur-sm">
                    <div className="text-center space-y-4">
                      <div>
                        <div className="text-xs font-mono text-gray-400 uppercase">Wykryte Anomalie</div>
                        <div className="text-3xl font-bold text-white font-[family-name:var(--font-space-grotesk)]">
                          {summary.hits} <span className="text-gray-500 text-lg">/ {summary.deviants}</span>
                        </div>
                      </div>
                      <div className="flex gap-2 justify-center">
                        <TechButton
                          variant="ghost"
                          className="h-9 px-4 text-xs text-gray-400 hover:text-white"
                          onClick={() => { setSummary(null); startDemo(); }}
                        >
                          Powtórz
                        </TechButton>
                        <TechButton variant="primary" className="h-9 px-4 text-xs" onClick={() => setStep(2)}>
                          Dalej &gt;
                        </TechButton>
                      </div>
                    </div>
                  </div>
                )}

                {/* Hit Feedback */}
                <AnimatePresence>
                  {justHit && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.5 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute inset-0 flex items-center justify-center pointer-events-none"
                    >
                      <div className="w-24 h-24 rounded-full border-2 border-cyan-400 opacity-50 animate-ping absolute" />
                      <div className="text-cyan-400 font-mono font-bold tracking-widest text-lg drop-shadow-[0_0_10px_rgba(34,211,238,0.8)]">
                        TRAFIONO!
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <div className="mt-6 text-center max-w-sm text-xs text-gray-500 h-8 flex items-center justify-center transition-all duration-300">
                {(running || summary) && (
                  <span>Naciśnij <strong className="text-gray-300">SPACJĘ</strong> (lub ekran), gdy satelita wykona podwójny skok.</span>
                )}
              </div>
            </motion.div>
          )}

          {/* STEP 2: LAUNCH */}
          {step === 2 && (
            <motion.div
              key="step-2"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="max-w-xl w-full"
            >
              <div className="bg-[#0f1420]/80 backdrop-blur-md border border-white/10 p-8 rounded-xl shadow-2xl relative">
                <h2 className="text-2xl font-[family-name:var(--font-space-grotesk)] font-bold text-white mb-6">
                  3. Procedura Startowa
                </h2>

                <ul className="space-y-4 text-sm text-gray-300 font-light mb-8">
                  <li className="flex gap-3 items-start">
                    <span className="text-cyan-500 pt-1">➤</span>
                    <span>
                      Badanie trwa <strong>12 minut</strong> bez przerw.
                    </span>
                  </li>
                  <li className="flex gap-3 items-start">
                    <span className="text-cyan-500 pt-1">➤</span>
                    <span>
                      W tym czasie nie otrzymasz informacji zwrotnej o trafieniach.
                    </span>
                  </li>
                  <li className="flex gap-3 items-start">
                    <span className="text-cyan-500 pt-1">➤</span>
                    <span>
                      Wycisz telefon, wyeliminuj rozpraszacze i wyłącz powiadomienia.
                    </span>
                  </li>
                </ul>

                <div className="flex flex-col gap-4">
                  <TechButton
                    className="w-full text-lg"
                    onClick={() => router.push("/test")}
                  >
                    ROZPOCZNIJ MISJĘ
                  </TechButton>
                  <button onClick={() => setStep(1)} className="text-xs text-gray-500 hover:text-gray-300 uppercase tracking-widest">
                    &lt; Powrót do kalibracji
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </main>
  );
}
