"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Starfield from "@/components/mct/Starfield";
import { Button } from "@/components/ui/button";
import TechButton from "@/components/mct/TechButton";
import {
  generateBlockedSequence,
  evaluateTrial,
  type TrialSpec,
  type Response,
  type EvalResult,
} from "@/lib/mct/engine";
import { getParticipant, setParticipant } from "@/lib/participant";
import {
  STEP_MS as TICK_MS,
  STEP_DEG,
  DOUBLE_STEP_DEG,
  TOTAL_STEPS as TOTAL_TRIALS,
  BLOCKS,
  STEPS_PER_BLOCK as TRIALS_PER_BLOCK,
  DEVIANTS_PER_BLOCK as CRIT_PER_BLOCK,
  RT_WINDOW_MS as WINDOW_MS,
} from "@/lib/mct/protocol";
import useScreenAwake from "@/hooks/useScreenAwake";
import { motion, AnimatePresence } from "framer-motion";

// ───────────────────────────────────────────────────────────────────────────────
// Typ rekordu zapisywanego do /api/mct/trials
export type TrialRow = {
  trialIndex: number;
  blockNumber: number;
  isDeviant: boolean;
  responded: boolean;
  reactionMs?: number | null;
  correct?: boolean | null;
  responseCount?: number | null;
  timestamp?: number | string | Date;
};

// Lokalny hook buforujący próby + autosave
function useTrialBuffer(sessionId: string | null) {
  const bufferRef = useRef<TrialRow[]>([]);
  const sendingRef = useRef(false);

  const push = (row: TrialRow) => {
    bufferRef.current.push(row);
    if (bufferRef.current.length >= 10) void flush("threshold");
  };

  const pushMany = (rows: TrialRow[]) => {
    if (rows.length === 0) return;
    bufferRef.current.push(...rows);
    if (bufferRef.current.length >= 10) void flush("threshold");
  };

  const flush = async (reason: string = "manual") => {
    if (!sessionId) return;
    if (sendingRef.current) return;
    if (bufferRef.current.length === 0) return;

    const batch = bufferRef.current;
    bufferRef.current = [];
    sendingRef.current = true;
    let shouldRequeue = true;

    try {
      const res = await fetch("/api/mct/trials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, rows: batch }),
        keepalive: true,
      });
      if (!res.ok) {
        // 4xx (poza 429) zwykle oznacza trwale bledny payload.
        // Nie requeue'ujemy, aby uniknac nieskonczonej petli wysylek.
        shouldRequeue = res.status >= 500 || res.status === 429;
        throw new Error(`Flush failed (${reason}): HTTP ${res.status}`);
      }
    } catch (err) {
      if (shouldRequeue) {
        bufferRef.current.unshift(...batch);
      } else {
        console.warn("Dropping non-retryable MCT batch:", err);
      }
    } finally {
      sendingRef.current = false;
    }
  };

  useEffect(() => {
    const iv = setInterval(() => {
      void flush("interval");
    }, 15000);

    const onHide = () => void flush("visibilitychange");
    const onUnload = () => void flush("beforeunload");

    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onUnload);

    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onUnload);
      void flush("unmount");
    };
  }, [sessionId]);

  return { push, pushMany, flush, bufferRef };
}

// ───────────────────────────────────────────────────────────────────────────────

const SHOW_MARKERS = false;
const ORBIT_COLOR = "rgba(255,255,255,0.75)";
const ORBIT_WIDTH = 2;

const STOPS = Math.round(360 / STEP_DEG);
const STD_STEP_STOPS = Math.round(STEP_DEG / STEP_DEG);
const DEV_STEP_STOPS = Math.round(DOUBLE_STEP_DEG / STEP_DEG);

const MAX_CANVAS = 480;
const MIN_CANVAS = 240;

// ───────────────────────────────────────────────────────────────────────────────
// Zwięzłe podsumowanie MCT do ekranu wyników (zapisywane w localStorage)
function buildMctSummary(results: EvalResult[], _seq: TrialSpec[]) {
  const deviants = results.filter((r) => r.isDeviant).length;
  const hits = results.filter((r) => r.isDeviant && r.responded && r.correct).length;
  const misses = results.filter((r) => r.isDeviant && !r.responded).length;
  const falseAlarms = results.filter((r) => !r.isDeviant && r.responded && !r.correct).length;

  const rtSamples = results
    .filter(
      (r) =>
        r.isDeviant && r.responded && r.correct && typeof r.reactionMs === "number",
    )
    .map((r) => r.reactionMs as number);

  const meanRtMs =
    rtSamples.length > 0
      ? Math.round(rtSamples.reduce((a, b) => a + b, 0) / rtSamples.length)
      : null;

  return {
    ts: new Date().toISOString(),
    blocks: new Set(results.map((r) => r.blockNumber)).size || undefined,
    trials: results.length,
    deviants,
    hits,
    misses,
    falseAlarms,
    meanRtMs,
  };
}

export default function TestPage() {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState<ReactNode>("Inicjalizacja systemu...");
  const [sessionId, setSessionId] = useState<string | null>(null);

  const [showAbortOverlay, setShowAbortOverlay] = useState(false);
  const [abortReason, setAbortReason] = useState<string | null>(null);
  const abortedRef = useRef(false);
  const [restartBusy, setRestartBusy] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  const [testFinished, setTestFinished] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  const seqRef = useRef<TrialSpec[]>([]);
  const startTimeRef = useRef<number>(0);
  const currentTrialRef = useRef<number>(-1);
  const angleStopRef = useRef<number>(0);
  const responsesRef = useRef<Response[]>([]);
  const resultsRef = useRef<EvalResult[]>([]);
  const batchRef = useRef<EvalResult[]>([]);
  const tickTimerRef = useRef<NodeJS.Timeout | null>(null);

  const flashActiveRef = useRef(false);

  const { pushMany, flush } = useTrialBuffer(sessionId);

  const [size, setSize] = useState(480);

  const { armFallback } = useScreenAwake(running && !showAbortOverlay);

  useEffect(() => {
    let t: any;
    const calc = () => {
      const W = window.innerWidth;
      const H = window.innerHeight;
      const availH = Math.max(MIN_CANVAS, Math.floor(H - 120));
      const byWidth = Math.floor(W * (W < 768 ? 0.95 : 0.85));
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

  useEffect(() => {
    if (!running) angleStopRef.current = 0;
    draw(angleStopRef.current);
  }, [size, running]);

  useEffect(() => {
    const p = getParticipant();
    setSessionId(p?.sessionId ?? null);
    setMessage("System gotowy.");
  }, []);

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
  }

  // --- ENGINE LOGIC ---

  function runTestSequence() {
    if (!sessionId) return;
    abortedRef.current = false;
    setShowAbortOverlay(false);
    setAbortReason(null);
    setTestFinished(false);
    setInitError(null);

    try {
      seqRef.current = generateBlockedSequence({
        totalTrials: TOTAL_TRIALS,
        blocks: BLOCKS,
        criticalPerBlock: CRIT_PER_BLOCK,
        tickMs: TICK_MS,
      });
    } catch (error) {
      console.error(error);
      setRunning(false);
      setCountdown(null);
      setInitError("Błąd inicjalizacji procedury - uruchom ponownie.");
      return;
    }

    responsesRef.current = [];
    resultsRef.current = [];
    batchRef.current = [];
    currentTrialRef.current = -1;
    angleStopRef.current = 0;
    setMessage(null);
    startTimeRef.current = performance.now();
    setRunning(true);
    executeTick(0);
  }

  function startTest() {
    if (!sessionId) {
      alert("Brak sesji.");
      return;
    }
    setInitError(null);
    void armFallback();
    setCountdown(3);
  }

  async function restartAfterAbort() {
    if (!sessionId) {
      alert("Brak sesji.");
      return;
    }
    if (restartBusy) return;

    setRestartBusy(true);
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restartFromSessionId: sessionId,
          protocol: "MCT_v1",
        }),
      });

      const payload = (await res.json().catch(() => null)) as
        | { sessionId?: string; error?: string }
        | null;

      if (!res.ok || !payload?.sessionId) {
        throw new Error(payload?.error || "Nie udało się utworzyć nowej sesji.");
      }

      setSessionId(payload.sessionId);
      setParticipant({ sessionId: payload.sessionId });
      setShowAbortOverlay(false);
      setAbortReason(null);
      setMessage(null);
      void armFallback();
      setCountdown(3);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Nie udało się utworzyć nowej sesji.";
      alert(msg);
    } finally {
      setRestartBusy(false);
    }
  }

  useEffect(() => {
    if (countdown === 0) {
      runTestSequence();
      setCountdown(null);
    } else if (countdown !== null && countdown > 0) {
      const t = setTimeout(() => setCountdown(c => (c !== null ? c - 1 : null)), 1000);
      return () => clearTimeout(t);
    }
  }, [countdown]);


  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.code !== "Space") return;
      e.preventDefault();
      if (!running) {
        // If not running and no overlays, start test
        if (!showAbortOverlay && !testFinished && countdown === null) {
          startTest();
        }
        return;
      }
      reactNow();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [running, sessionId, showAbortOverlay, testFinished, countdown]);

  useEffect(() => {
    if (!running) return;

    const abortNow = (reason: string) => {
      if (abortedRef.current) return;
      abortedRef.current = true;

      if (tickTimerRef.current) {
        clearTimeout(tickTimerRef.current);
        tickTimerRef.current = null;
      }

      setAbortReason(reason);
      setShowAbortOverlay(true);
      finishTest({ abortedReason: reason });
    };

    const onBlur = () => abortNow("okno/karta utraciły fokus");
    const onVisibility = () => {
      if (document.visibilityState !== "visible") abortNow("karta nieaktywna");
    };

    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [running]);

  function isInteractive(el: Element | null): boolean {
    if (!el) return false;
    return Boolean(
      el.closest(
        'button, a, input, textarea, select, label, [role="button"], [role="link"], .interactive'
      )
    );
  }

  const handleGlobalPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!running) return;
    if (showAbortOverlay) return;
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

    ctx.save();
    ctx.strokeStyle = ORBIT_COLOR;
    ctx.lineWidth = ORBIT_WIDTH;
    ctx.shadowColor = "rgba(255,255,255,0.6)";
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (SHOW_MARKERS) { /* unused */ }

    const angle = (angleStop / STOPS) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;

    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = "white";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.shadowColor = "white";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    if (flashActiveRef.current) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 6;
      ctx.stroke();

      ctx.shadowColor = "rgba(255,255,255,0.9)";
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(x, y, 10, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  }

  function scheduleTick() {
    if (tickTimerRef.current) clearTimeout(tickTimerRef.current);
    const nextTrial = currentTrialRef.current + 1;
    if (nextTrial >= seqRef.current.length) {
      finishTest();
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
      batchRef.current.push(result);

      if ((trialIndex - 1) % TRIALS_PER_BLOCK === TRIALS_PER_BLOCK - 1) {
        void flushBatch("block-end");
      }
    }

    const trial = seqRef.current[trialIndex];
    const step = trial.isDeviant ? DEV_STEP_STOPS : STD_STEP_STOPS;
    angleStopRef.current = (angleStopRef.current + step) % STOPS;
    currentTrialRef.current = trialIndex;

    draw(angleStopRef.current);
    scheduleTick();
  }

  async function flushBatch(reason: string = "manual") {
    if (!sessionId || batchRef.current.length === 0) return;

    const rows: TrialRow[] = batchRef.current.map((t) => ({
      trialIndex: t.trialIndex,
      blockNumber: t.blockNumber,
      isDeviant: t.isDeviant,
      responded: t.responded,
      reactionMs: t.reactionMs ?? null,
      correct: t.correct ?? null,
      responseCount: t.responseCount ?? null,
      timestamp: t.timestamp ?? Date.now(),
    }));

    const copy = [...batchRef.current];
    batchRef.current = [];

    try {
      pushMany(rows);
      await flush(reason);
    } catch {
      batchRef.current.unshift(...copy);
    }
  }

  function finishTest(opts?: { abortedReason?: string }) {
    const curIdx = currentTrialRef.current;
    if (curIdx >= 0 && curIdx < seqRef.current.length) {
      const lastTrial = seqRef.current[curIdx];
      const lastResponses = responsesRef.current.filter((r) => r.trialIndex === lastTrial.trialIndex);
      const lastResult = evaluateTrial(lastTrial, lastResponses, WINDOW_MS);
      resultsRef.current.push(lastResult);
      batchRef.current.push(lastResult);
    }

    try {
      const summary = buildMctSummary(resultsRef.current, seqRef.current);
      localStorage.setItem("mct:last", JSON.stringify(summary));
    } catch { /* no-op */ }

    if (tickTimerRef.current) clearTimeout(tickTimerRef.current);

    void flushBatch("test-end").finally(() => {
      void flush("test-end-final");
      setRunning(false);

      if (opts?.abortedReason) {
        setMessage(`Test przerwany: ${opts.abortedReason}.`);
        return;
      }

      // Show manual advance
      setTestFinished(true);
      setMessage(null);
    });
  }

  return (
    <main
      className={`relative min-h-[100svh] overflow-hidden bg-[#050a14] text-white select-none ${running && !showAbortOverlay ? "cursor-none" : ""}`}
      onPointerDown={handleGlobalPointerDown}
      role="application"
      aria-label="Test czujności"
    >
      <div className="absolute inset-0 z-0 bg-grid-pattern opacity-10 pointer-events-none" />
      <div className="absolute inset-0 z-0 bg-[radial-gradient(circle_at_center,transparent_0%,rgba(0,0,0,0.8)_85%)] pointer-events-none" />
      <Starfield
        className="absolute inset-0 z-0 pointer-events-none"
        density={80}
        tint="rgb(5,10,20)"
        amplitude={0.3}
      />

      <div className="relative z-10 w-full min-h-screen flex flex-col items-center justify-center">
        <canvas
          ref={canvasRef}
          width={size}
          height={size}
          className="bg-transparent touch-none"
          style={{ filter: running ? 'none' : 'grayscale(100%) opacity(50%)' }}
        />
      </div>

      {/* COUNTDOWN OVERLAY */}
      <AnimatePresence>
        {countdown !== null && countdown > 0 && (
          <motion.div
            key="countdown"
            initial={{ opacity: 0, scale: 0.5 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.5 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm pointer-events-none"
          >
            <div className="text-[120px] font-bold font-mono text-cyan-400 drop-shadow-[0_0_50px_rgba(34,211,238,0.8)]">
              {countdown}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* START SCREEN */}
      <AnimatePresence>
        {!running && !showAbortOverlay && !testFinished && countdown === null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-30 flex items-center justify-center bg-black/40 backdrop-blur-sm"
          >
            <div className="flex flex-col items-center gap-6 p-8 border border-white/10 bg-black/80 rounded-2xl shadow-2xl max-w-md w-full text-center">
              <div className="space-y-2">
                <div className="text-cyan-500 font-mono tracking-widest text-xs uppercase mb-2">System Gotowy</div>
                <h1 className="text-3xl font-[family-name:var(--font-space-grotesk)] font-bold text-white">
                  Status: Oczekiwanie
                </h1>
                <p className="text-gray-400 text-sm leading-relaxed">
                  System satelitarny gotowy do monitorowania.<br />
                  Przygotuj się na 12 minut ciągłej uwagi.
                </p>
                {initError && (
                  <p className="text-red-300 text-xs border border-red-500/30 bg-red-950/20 rounded px-3 py-2 mt-3">
                    {initError}
                  </p>
                )}
              </div>

              <TechButton
                onClick={startTest}
                className="w-full text-lg"
              >
                INICJALIZACJA
              </TechButton>

              <p className="text-xs text-gray-600 font-mono">
                Naciśnij [SPACJĘ] lub przycisk powyżej
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FINISHED SCREEN (MANUAL ADVANCE) */}
      <AnimatePresence>
        {!running && testFinished && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-md"
          >
            <div className="flex flex-col items-center gap-6 p-8 border border-green-500/20 bg-black/80 rounded-2xl shadow-2xl max-w-md w-full text-center">
              <div className="text-green-500 font-mono text-4xl mb-2">
                ✓
              </div>
              <h2 className="text-2xl font-[family-name:var(--font-space-grotesk)] text-white">
                Procedura Zakończona
              </h2>
              <p className="text-gray-400 text-sm">
                Dane telemetryczne zostały zapisane pomyślnie.
                Możesz teraz przejść do procedury raportowej.
              </p>

              <TechButton onClick={() => router.push("/mind-wandering")} className="w-full">
                PRZEJDŹ DO RAPORTU &gt;
              </TechButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ABORT OVERLAY */}
      <AnimatePresence>
        {showAbortOverlay && countdown === null && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-red-950/20 backdrop-blur-md p-6"
          >
            <div className="w-full max-w-md rounded-xl border border-red-500/30 bg-[#1a0505] p-8 text-center shadow-[0_0_60px_rgba(239,68,68,0.15)] relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-1 bg-red-500/50" />

              <div className="text-red-500 mb-4 font-mono text-4xl animate-pulse">!</div>

              <h2 className="text-xl font-[family-name:var(--font-space-grotesk)] font-bold text-white mb-2 uppercase tracking-wide">
                Procedura Przerwana
              </h2>
              <p className="text-red-200/70 text-sm mb-8 font-mono">
                BŁĄD: UTRACONO KONCENTRACJĘ (FOKUS)
              </p>

              <div className="flex justify-center">
                <TechButton
                  onClick={restartAfterAbort}
                  variant="destructive"
                  className="font-mono tracking-wider"
                  isLoading={restartBusy}
                >
                  ZRESETUJ SYSTEM
                </TechButton>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
