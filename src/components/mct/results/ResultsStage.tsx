// src/components/mct/results/ResultsStage.tsx
"use client";

import { motion, AnimatePresence } from "framer-motion";
import { TXT } from "@/config/strings";
import { CheckCircle2, ChevronRight } from "lucide-react";
import TechButton from "@/components/mct/TechButton";

type AnimationPhase = "show" | "beam" | "boxFly" | "final";

type Props = {
    phase: AnimationPhase;
    ready: boolean;
    beamTopPx: number | null;
    finalTopPx: number | null;
    beamHeight?: number;
    boxDriftX: number;
    finalOffsetY?: number;
    onClose: () => void;
    copy?: {
        thanksTitle?: string;
        thanksBody?: string;
    };
};

export default function ResultsStage({
    phase,
    ready,
    beamTopPx,
    finalTopPx,
    beamHeight = 130,
    boxDriftX,
    finalOffsetY = 0,
    onClose,
    copy
}: Props) {
    return (
        <>
            {/* SMUGA (DATA BEAM) */}
            <AnimatePresence>
                {ready && beamTopPx != null && phase !== "final" && (
                    <motion.div
                        key="beam"
                        style={{ transformOrigin: "top center", top: beamTopPx, height: beamHeight }}
                        initial={{ opacity: 0, scaleY: 0 }}
                        animate={{ opacity: phase === "boxFly" ? 0 : 1, scaleY: 1 }}
                        transition={{
                            opacity: { duration: phase === "boxFly" ? 0.35 : 0.8, ease: "easeInOut", delay: phase === "boxFly" ? 0.12 : 0 },
                            scaleY: { duration: 0.8, ease: "easeInOut" },
                        }}
                        className="absolute left-1/2 -translate-x-1/2 w-[2px]
                       bg-gradient-to-b from-cyan-400 via-cyan-500/50 to-transparent
                       shadow-[0_0_10px_rgba(34,211,238,0.5)]"
                    >
                        {/* Data Particles */}
                        <motion.div
                            animate={{ top: ["0%", "100%"], opacity: [0, 1, 0] }}
                            transition={{ repeat: Infinity, duration: 0.5, ease: "linear" }}
                            className="absolute left-[-1px] w-1 h-4 bg-white blur-[1px]"
                        />
                    </motion.div>
                )}
            </AnimatePresence>

            {/* PUDEŁKO (DATA PACKET) */}
            <AnimatePresence>
                {ready && phase !== "final" && beamTopPx != null && (
                    <motion.div
                        key="box"
                        style={{ top: beamTopPx + beamHeight }}
                        initial={{ opacity: 0, x: 0, y: 0, scale: 0.95 }}
                        animate={{
                            opacity: phase === "boxFly" ? 0 : 1,
                            x: phase === "boxFly" ? boxDriftX : 0,
                            y: phase === "boxFly" ? -800 : 0,
                            scale: phase === "boxFly" ? 0.1 : 1,
                            rotate: phase === "boxFly" ? (boxDriftX >= 0 ? -14 : 14) : 0,
                        }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 2.2, ease: "easeInOut" }}
                        className="absolute left-1/2 -translate-x-1/2
                       w-48 h-12 bg-[#050a14] border border-cyan-500/50 rounded-lg
                       shadow-[0_0_30px_rgba(6,182,212,0.2)] pointer-events-none
                       flex items-center justify-center gap-2"
                        aria-label="Pakiet danych"
                    >
                        <div className="w-2 h-2 bg-cyan-400 rounded-full animate-pulse" />
                        <span className="text-[10px] font-mono text-cyan-400 tracking-widest uppercase">
                            WYSYŁANIE...
                        </span>

                        {/* Packet Glow */}
                        <div className="absolute inset-0 bg-cyan-400/10 blur-xl -z-10" />
                    </motion.div>
                )}
            </AnimatePresence>

            {/* MESSAGE (TRANSMISSION COMPLETE) */}
            {ready && phase === "final" && finalTopPx != null && (
                <motion.div
                    key="final"
                    style={{ top: finalTopPx + finalOffsetY }}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.6, delay: 0.1, type: "spring" }}
                    className="absolute left-1/2 -translate-x-1/2 text-center w-full max-w-lg px-6"
                >
                    <div className="flex flex-col items-center">
                        {/* Icon */}
                        <div className="mb-6 p-4 rounded-full bg-green-500/10 border border-green-500/30 shadow-[0_0_30px_rgba(34,197,94,0.15)]">
                            <CheckCircle2 className="w-8 h-8 text-green-400" />
                        </div>

                        <p className="text-2xl font-[family-name:var(--font-space-grotesk)] text-white mb-3">
                            {copy?.thanksTitle ?? "Dane Zapisane"}
                        </p>

                        <p className="text-gray-400 text-sm leading-relaxed max-w-md mx-auto mb-8">
                            {copy?.thanksBody ?? TXT.results.defaultThanksBody}
                        </p>

                        <TechButton
                            variant="primary"
                            onClick={onClose}
                            className="group relative px-6 py-3 bg-white hover:bg-white/90 text-black hover:text-black border-none"
                        >
                            <span className="relative z-10 flex items-center gap-2 font-semibold">
                                {TXT.results.closeButton} <ChevronRight className="w-4 h-4 opacity-70 group-hover:translate-x-1 transition-transform" />
                            </span>
                        </TechButton>
                    </div>
                </motion.div>
            )}
        </>
    );
}
