"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Starfield from "@/components/mct/Starfield";
import { Button } from "@/components/ui/button";
import TechButton from "@/components/mct/TechButton";
import {
  mindWanderingItems,
  computeMWScore,
  type Likert,
} from "@/lib/forms/mindWandering";
import { getParticipant } from "@/lib/participant";
import FadeIn from "@/components/motion/FadeIn";
import { Stagger, StaggerItem } from "@/components/motion/Stagger";
import ResultsSendOff, { type MctSummary } from "@/components/mct/ResultsSendOff";
import { motion } from "framer-motion";

/** Pojedynczy blok pytania z technicznym stylem */
function QBlock({
  idx,
  id,
  text,
  value,
  onChange,
}: {
  idx: number;
  id: string;
  text: string;
  value?: Likert;
  onChange: (v: Likert) => void;
}) {
  return (
    <div className="relative group p-6 rounded-xl border border-white/5 bg-[#0a0f18]/60 backdrop-blur-sm transition-all duration-300 hover:border-cyan-500/20 hover:bg-[#0a0f18]/80">
      {/* Number Badge */}
      <div className="absolute -left-3 -top-3 w-8 h-8 flex items-center justify-center rounded-lg bg-[#050a14] border border-cyan-500/30 text-cyan-400 font-mono text-sm shadow-lg z-10">
        {idx < 10 ? `0${idx}` : idx}
      </div>

      <p className="text-base sm:text-lg text-gray-100 font-[family-name:var(--font-space-grotesk)] leading-relaxed mb-6 pl-2">
        {text}
      </p>

      {/* Likert Scale Container */}
      <div className="relative pt-4 pb-2 px-2">
        {/* Connecting Line */}
        <div className="absolute top-[2.25rem] left-2 right-2 h-[2px] bg-white/10 -z-0" />

        <div className="flex justify-between items-start relative z-10">
          {[1, 2, 3, 4, 5, 6].map((n) => {
            const isSelected = value === n;

            return (
              <label key={n} className="group/opt flex flex-col items-center gap-3 cursor-pointer">
                <input
                  type="radio"
                  name={id}
                  value={n}
                  checked={isSelected}
                  onChange={() => onChange(n as Likert)}
                  className="sr-only"
                />

                {/* The "Bead" Node */}
                <div className={`
                        w-10 h-10 rounded-full flex items-center justify-center text-sm font-mono font-bold transition-all duration-200
                        ${isSelected
                    ? "bg-cyan-500 text-black shadow-[0_0_15px_rgba(6,182,212,0.6)] scale-110"
                    : "bg-[#152030] text-gray-500 border border-white/10 hover:border-cyan-400/50 hover:text-cyan-200 hover:bg-[#1a283b]"}
                     `}>
                  {n}
                </div>

                {/* Labels for 1 and 6 only */}
                {n === 1 && <span className="absolute -bottom-6 left-0 text-[10px] text-gray-500 uppercase tracking-wide w-20 text-center">Prawie nigdy</span>}
                {n === 6 && <span className="absolute -bottom-6 right-0 text-[10px] text-gray-500 uppercase tracking-wide w-20 text-center">Prawie zawsze</span>}
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function MindWanderingClient() {
  const params = useSearchParams();
  const reason = params.get("reason") ?? "";

  const [answers, setAnswers] = useState<Record<string, Likert>>({});
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mctSummary, setMctSummary] = useState<MctSummary | null>(null);

  const { raw, norm0to100, allAnswered, min, max } = useMemo(
    () => computeMWScore(answers),
    [answers]
  );

  useEffect(() => {
    try {
      const rawJson = localStorage.getItem("mct:last");
      if (rawJson) setMctSummary(JSON.parse(rawJson) as MctSummary);
    } catch {
      setMctSummary(null);
    }
  }, []);

  const handleChange = (id: string, val: number) => {
    const v = Math.max(1, Math.min(6, Math.round(val))) as Likert;
    setAnswers((prev) => ({ ...prev, [id]: v }));
  };

  const handleSubmit = async () => {
    if (!allAnswered) return;
    setSaving(true);
    setError(null);
    try {
      const { sessionId } = getParticipant();
      if (!sessionId) throw new Error("Brak aktywnej sesji — wróć do startu i rozpocznij badanie.");

      const res = await fetch("/api/mind-wandering", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, answers }),
      });

      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j?.ok) throw new Error(j?.error || "Nie udało się zapisać odpowiedzi.");

      localStorage.setItem(
        "mw:last",
        JSON.stringify({
          answers,
          score: { raw, norm0to100, min, max },
          ts: new Date().toISOString(),
        })
      );

      setSubmitted(true);
    } catch (e: any) {
      setError(e?.message || "Wystąpił błąd zapisu.");
    } finally {
      setSaving(false);
    }
  };

  if (submitted) {
    return (
      <main className="relative h-[100svh] overflow-hidden text-white bg-[#050a14]">
        <Starfield
          className="fixed inset-0 z-0 pointer-events-none"
          density={80}
          tint="rgb(5,10,20)"
          amplitude={0.8}
          minAlpha={0.1}
        />
        <div className="relative z-10 h-full">
          <ResultsSendOff
            mct={mctSummary}
            mwq={{ raw, max, norm0to100 }}
            onDone={() => { }}
            timings={{ showToBeam: 900, beamToFly: 1400, flyToFinal: 1400 }}
            finalOffsetY={-60}
            copy={{
              header: "RAPORT ZAPISANY",
              thanksTitle: "Dane zostały zarchiwizowane.",
              thanksBody:
                "Twoje odpowiedzi stanowią istotny wkład w naszą bazę badawczą. Dziękujemy za wykonanie procedury.",
            }}
          />
        </div>
      </main>
    );
  }

  return (
    <main className="relative min-h-screen overflow-x-hidden text-white bg-[#050a14] pb-24">
      {/* Background */}
      <div className="fixed inset-0 z-0 bg-grid-pattern opacity-10 pointer-events-none" />
      <Starfield
        className="fixed inset-0 z-0 pointer-events-none"
        density={100}
        tint="rgb(5,10,20)"
        amplitude={0.6}
        minAlpha={0.15}
      />

      <div className="relative z-10 mx-auto max-w-2xl px-6 pt-12">
        <FadeIn>
          <div className="text-center mb-10">
            <div className="text-xs font-mono text-cyan-500 uppercase tracking-widest mb-2">Procedura Końcowa</div>
            <h1 className="text-3xl font-[family-name:var(--font-space-grotesk)] font-bold mb-4">
              Raport Stanu
            </h1>
            <div className="h-1 w-24 bg-gradient-to-r from-transparent via-cyan-500/50 to-transparent mx-auto rounded-full" />
          </div>
        </FadeIn>

        {/* Wskazówka */}
        <FadeIn delay={0.05}>
          <div
            role="note"
            className="mb-8 flex gap-4 items-start bg-cyan-950/20 border-l-2 border-cyan-500 px-4 py-3 text-sm text-gray-300"
          >
            <span className="text-cyan-400 text-lg">ⓘ</span>
            <div>
              W pytaniu o &quot;wykłady lub prezentacje&quot; prosimy uwzględnić również: szkolenia, zebrania, webinary oraz długie spotkania online.
            </div>
          </div>
        </FadeIn>

        {reason && (
          <FadeIn delay={0.08}>
            <div className="mb-6 p-4 border border-red-500/20 bg-red-950/10 rounded-lg text-center">
              <p className="text-xs text-red-300 font-mono uppercase tracking-wide">
                Status: Procedura przerwana ({reason})
              </p>
            </div>
          </FadeIn>
        )}

        {error && (
          <FadeIn delay={0.1}>
            <p className="text-sm text-red-400 text-center mb-6 py-2 px-4 bg-red-950/30 border border-red-500/30 rounded">
              BŁĄD SYSTEMU: {error}
            </p>
          </FadeIn>
        )}

        <div className="space-y-12">
          <Stagger>
            {mindWanderingItems.map((item, idx) => (
              <StaggerItem key={item.id}>
                <QBlock
                  idx={idx + 1}
                  id={item.id}
                  text={item.text}
                  value={answers[item.id]}
                  onChange={(v) => handleChange(item.id, v)}
                />
              </StaggerItem>
            ))}
          </Stagger>
        </div>

        {/* Action Bar (Sticky Bottom) */}
        <motion.div
          className="fixed bottom-0 left-0 right-0 p-4 border-t border-white/10 bg-[#050a14]/90 backdrop-blur-md z-30"
          initial={{ y: 100 }}
          animate={{ y: 0 }}
          transition={{ delay: 0.5 }}
        >
          <div className="max-w-2xl mx-auto flex items-center justify-between">
            <div className="text-xs font-mono text-gray-400">
              STATUS: <span className={allAnswered ? "text-cyan-400" : "text-gray-600"}>{Object.keys(answers).length} / {mindWanderingItems.length}</span>
            </div>

            <TechButton
              onClick={handleSubmit}
              disabled={!allAnswered || saving}
              isLoading={saving}
              variant={allAnswered ? "primary" : "secondary"}
              className="h-12 px-8"
            >
              {saving ? "PRZETWARZANIE..." : "ZATWIERDŹ DANE"}
            </TechButton>
          </div>
        </motion.div>

        <FadeIn delay={0.3}>
          <p className="text-[10px] text-gray-600 font-mono text-center mt-12 mb-24 opacity-60">
            ADAPTACJA: KRUKOW P. (2022), CURRENT PROBLEMS OF PSYCHIATRY 23(2), 73–79. CC-BY 4.0.
          </p>
        </FadeIn>
      </div>
    </main>
  );
}
