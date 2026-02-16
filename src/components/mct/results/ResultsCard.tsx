// src/components/mct/results/ResultsCard.tsx
"use client";

import { forwardRef } from "react";
import { motion } from "framer-motion";
import { TXT } from "@/config/strings";
import type { MctSummary, MwqSummary } from "@/components/mct/ResultsSendOff";

type Props = {
    mct?: MctSummary | null;
    mwq: MwqSummary;
    ready: boolean;
    cardShift: number;
    onAnimationComplete?: () => void;
    copy?: {
        header?: string;
    };
};


function DonutChart({ value, max, color = "text-cyan-400" }: { value: number; max: number; color?: string }) {
    const radius = 18;
    const circumference = 2 * Math.PI * radius;
    const percent = Math.min(1, Math.max(0, value / (max || 1)));
    const strokeDashoffset = circumference - percent * circumference;

    return (
        <div className="relative flex items-center justify-center w-12 h-12">
            <svg className="transform -rotate-90 w-full h-full">
                <circle
                    cx="24"
                    cy="24"
                    r={radius}
                    stroke="currentColor"
                    strokeWidth="3"
                    fill="transparent"
                    className="text-white/10"
                />
                <circle
                    cx="24"
                    cy="24"
                    r={radius}
                    stroke="currentColor"
                    strokeWidth="3"
                    fill="transparent"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    className={`${color} transition-all duration-1000 ease-out`}
                    strokeLinecap="round"
                />
            </svg>
            <div className="absolute text-[10px] font-mono font-medium text-gray-300">
                {Math.round(percent * 100)}%
            </div>
        </div>
    );
}

function StatBar({ label, value, max, unit }: { label: string; value: number | null; max: number; unit: string }) {
    const percent = Math.min(100, Math.max(0, ((value || 0) / max) * 100));
    return (
        <div className="w-full">
            <div className="flex justify-between items-end mb-1">
                <span className="text-[10px] text-gray-500 uppercase tracking-widest">{label}</span>
                <span className="text-xs font-mono text-cyan-400">
                    {value !== null ? value : "--"} <span className="text-gray-600 text-[10px]">{unit}</span>
                </span>
            </div>
            <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${percent}%` }}
                    transition={{ duration: 1, ease: "easeOut", delay: 0.2 }}
                    className="h-full bg-cyan-500/80"
                />
            </div>
        </div>
    );
}

// ------------------------------------

const ResultsCard = forwardRef<HTMLDivElement, Props>(({
    mct,
    mwq,
    ready,
    cardShift,
    onAnimationComplete,
    copy
}, ref) => {
    return (
        <motion.div
            ref={ref}
            initial={{ opacity: 0, y: cardShift + 20 }}
            animate={{ opacity: ready ? 1 : 0, y: cardShift }}
            transition={{ duration: ready ? 0.6 : 0, ease: "easeOut" }}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-xl"
            onAnimationComplete={onAnimationComplete}
        >
            {/* Main Dashboard Card */}
            <div className="relative bg-[#050a14]/90 border border-white/10 rounded-xl p-6 sm:p-8 backdrop-blur-xl shadow-2xl overflow-hidden">
                {/* Decorative Tech Header */}
                <div className="flex items-center justify-between mb-6 pb-4 border-b border-white/5">
                    <div className="flex items-center gap-2">
                        <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                        <h2 className="text-base font-mono text-gray-300 uppercase tracking-widest">
                            {copy?.header ?? "Raport Końcowy"}
                        </h2>
                    </div>
                    <div className="text-[10px] font-mono text-gray-600">
                        ID: {mct?.ts ? new Date(mct.ts).toLocaleTimeString() : "UNK-000"}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* LEFT COLUMN: MCT STATS */}
                    <div className="space-y-6">
                        <h3 className="text-xs font-bold text-gray-500 uppercase flex items-center gap-2">
                            <span className="w-1 h-3 bg-cyan-500 rounded-sm" />
                            Czujność (MCT)
                        </h3>

                        {/* Accuracy Section */}
                        <div className="flex items-center gap-4 bg-white/5 p-3 rounded-lg border border-white/5">
                            <DonutChart value={mct?.hits ?? 0} max={mct?.deviants ?? 1} />
                            <div className="flex-1">
                                <div className="text-xs text-gray-400 mb-0.5">Skuteczność Detekcji</div>
                                <div className="text-lg font-[family-name:var(--font-space-grotesk)] text-white leading-none">
                                    {mct?.hits ?? 0} <span className="text-xs text-gray-500 font-normal">/ {mct?.deviants ?? 0} celów</span>
                                </div>
                            </div>
                        </div>

                        {/* RT Bar */}
                        <StatBar
                            label="Śr. czas reakcji"
                            value={mct?.meanRtMs ?? null}
                            max={1000}
                            unit="ms"
                        />
                    </div>

                    {/* RIGHT COLUMN: MWQ STATS */}
                    <div className="space-y-6">
                        <h3 className="text-xs font-bold text-gray-500 uppercase flex items-center gap-2">
                            <span className="w-1 h-3 bg-purple-500 rounded-sm" />
                            Raport Stanu (MWQ)
                        </h3>

                        {/* Score Section */}
                        <div className="flex items-center gap-4 bg-white/5 p-3 rounded-lg border border-white/5">
                            <DonutChart value={mwq.raw} max={mwq.max} color="text-purple-400" />
                            <div className="flex-1">
                                <div className="text-xs text-gray-400 mb-0.5">Wskaźnik Błądzenia</div>
                                <div className="text-lg font-[family-name:var(--font-space-grotesk)] text-white leading-none">
                                    {mwq.raw} <span className="text-xs text-gray-500 font-normal">/ {mwq.max} pkt</span>
                                </div>
                            </div>
                        </div>

                        {/* Normalized Bar */}
                        <StatBar
                            label="Intensywność (0-100)"
                            value={Math.round(mwq.norm0to100)}
                            max={100}
                            unit="%"
                        />
                    </div>
                </div>

                {/* Footer Decor */}
                <div className="mt-8 pt-4 border-t border-white/5 flex justify-between items-center text-[10px] font-mono text-gray-600">
                    <span>STATUS: ZAKOŃCZONO</span>
                    <span>VER: 2.4.0-RC</span>
                </div>
            </div>

            {/* Background Glow */}
            <div className="absolute -inset-4 bg-cyan-500/10 blur-3xl -z-10 rounded-full opacity-20" />
        </motion.div>
    );
});

ResultsCard.displayName = "ResultsCard";

export default ResultsCard;
