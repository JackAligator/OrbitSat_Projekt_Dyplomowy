// src/components/mct/ResultsSendOff.tsx
"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ResultsCard from "@/components/mct/results/ResultsCard";
import ResultsStage from "@/components/mct/results/ResultsStage";

export type MctSummary = {
  ts?: string;
  blocks?: number;
  trials?: number;
  deviants: number;
  hits: number;
  misses: number;
  falseAlarms: number;
  meanRtMs: number | null;
};

export type MwqSummary = {
  raw: number;
  max: number;
  norm0to100: number;
};

type Props = {
  mct?: MctSummary | null;
  mwq: MwqSummary;
  onDone?: () => void;
  // Ujemne = wyżej, dodatnie = niżej 
  finalOffsetY?: number;
  timings?: {
    showToBeam?: number;
    beamToFly?: number;
    flyToFinal?: number;
  };
  copy?: {
    header?: string;
    thanksTitle?: string;
    thanksBody?: string;
  };
};

export default function ResultsSendOff({
  mct,
  mwq,
  onDone,
  timings,
  copy,
  finalOffsetY = 0,
}: Props) {
  const router = useRouter();
  const [phase, setPhase] = useState<"show" | "beam" | "boxFly" | "final">("show");
  const [boxDriftX, setBoxDriftX] = useState(0);
  const [ready, setReady] = useState(false);

  const t = {
    showToBeam: timings?.showToBeam ?? 1000,
    beamToFly: timings?.beamToFly ?? 1500,
    flyToFinal: timings?.flyToFinal ?? 2000,
  };

  // karta trochę wyżej zależnie od wysokości okna
  const [cardShift, setCardShift] = useState(-130);
  useLayoutEffect(() => {
    const h = window.innerHeight;
    const shift =
      h >= 1000 ? -220 :
        h >= 900 ? -190 :
          h >= 800 ? -160 :
            h >= 700 ? -140 :
              -120;
    setCardShift(shift);
  }, []);

  // geometria
  const BEAM_HEIGHT = 130;
  const BEAM_GAP_PX = 8;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [beamTopPx, setBeamTopPx] = useState<number | null>(null);
  const [finalTopPx, setFinalTopPx] = useState<number | null>(null);

  const measureRef = useRef<HTMLDivElement>(null);

  const handleRecompute = () => {
    const stage = stageRef.current;
    const card = measureRef.current;
    if (!stage || !card) return;
    const s = stage.getBoundingClientRect();
    const k = card.getBoundingClientRect();
    const beamTop = Math.round(k.bottom - s.top + BEAM_GAP_PX);
    setBeamTopPx(beamTop);
    const boxTop = beamTop + BEAM_HEIGHT;
    const finalTop = boxTop + 40;
    setFinalTopPx(finalTop);
  };

  // czekam 2x rAF, potem mierzyme i odpalam animacje
  useLayoutEffect(() => {
    let id1 = 0, id2 = 0;
    id1 = requestAnimationFrame(() => {
      id2 = requestAnimationFrame(() => {
        handleRecompute();
        setReady(true);
      });
    });
    const onLoad = () => { handleRecompute(); };
    window.addEventListener("load", onLoad);
    return () => {
      cancelAnimationFrame(id1);
      cancelAnimationFrame(id2);
      window.removeEventListener("load", onLoad);
    };
  }, []);

  // aktualizacje na resize/scroll
  useEffect(() => {
    const onResize = () => handleRecompute();
    window.addEventListener("resize", onResize);

    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        handleRecompute();
      });
    };
    const sc = scrollRef.current;
    sc?.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      window.removeEventListener("resize", onResize);
      sc?.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Sekwencja faz animacji (async/await)
  useEffect(() => {
    if (!ready || beamTopPx == null) return;

    let mounted = true;
    const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    const runSequence = async () => {
      await delay(t.showToBeam);
      if (!mounted) return;
      handleRecompute();
      setPhase("beam");

      await delay(t.beamToFly);
      if (!mounted) return;
      setPhase("boxFly");

      await delay(t.flyToFinal);
      if (!mounted) return;
      setPhase("final");
      onDone?.();
    };

    void runSequence();

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, beamTopPx]);

  // losowy dryf pudełka
  useEffect(() => {
    if (phase === "beam") setBoxDriftX(0);
    if (phase === "boxFly") {
      const sign = Math.random() < 0.5 ? -1 : 1;
      const magnitude = 100 + Math.random() * 220;
      setBoxDriftX(Math.round(sign * magnitude));
    }
  }, [phase]);

  // blokada scrolla body
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const ph = html.style.overflow, pb = body.style.overflow, po = body.style.overscrollBehavior;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    return () => { html.style.overflow = ph; body.style.overflow = pb; body.style.overscrollBehavior = po; };
  }, []);

  const spacerH = Math.max(0, ((finalTopPx ?? 0) + finalOffsetY) + 240);

  const closePage = () => {
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      navigator.standalone;
    if (window.opener || isStandalone) {
      window.close();
      return;
    }
    router.replace("/");
  };

  return (
    <div ref={scrollRef} className="fixed inset-0 z-20 overflow-y-auto overscroll-contain">
      <div ref={stageRef} className="relative min-h-[100svh] pt-6 sm:pt-8">

        <ResultsCard
          ref={measureRef}
          mct={mct}
          mwq={mwq}
          ready={ready}
          cardShift={cardShift}
          copy={copy}
          onAnimationComplete={handleRecompute}
        />

        <ResultsStage
          phase={phase}
          ready={ready}
          beamTopPx={beamTopPx}
          finalTopPx={finalTopPx}
          beamHeight={BEAM_HEIGHT}
          boxDriftX={boxDriftX}
          finalOffsetY={finalOffsetY}
          onClose={closePage}
          copy={copy}
        />

        <div aria-hidden className="pointer-events-none" style={{ height: spacerH }} />
      </div>
    </div>
  );
}
