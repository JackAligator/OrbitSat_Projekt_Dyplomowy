// src/components/mct/StartTestButton.tsx
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

export default function StartTestButton() {
  const router = useRouter();
  const [warmingUp, setWarmingUp] = useState(true);

  // Ping do API, by rozgrzać backend/Prismę zanim ktoś kliknie
  useEffect(() => {
    let isMounted = true;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);

    fetch("/api/health", { method: "GET", signal: ctrl.signal })
      .catch(() => { }) // ignorujemy — i tak odblokujemy przycisk
      .finally(() => {
        if (isMounted) setWarmingUp(false);
        clearTimeout(t);
      });

    return () => {
      isMounted = false;
      clearTimeout(t);
      ctrl.abort();
    };
  }, []);

  const handleClick = () => {
    if (warmingUp) return;
    router.push("/consent");
  };

  return (
    <div className="flex flex-col items-center gap-3">
      {/* HUD Button Container */}
      <button
        type="button"
        onClick={handleClick}
        disabled={warmingUp}
        aria-busy={warmingUp}
        className="
            relative group px-10 py-4
            bg-transparent
            border border-cyan-500/30 hover:border-cyan-400/60
            text-cyan-100 uppercase tracking-[0.2em] font-mono text-sm
            transition-all duration-300
            disabled:opacity-50 disabled:cursor-wait cursor-pointer
        "
      >
        {/* Technical corners */}
        <span className="absolute top-0 left-0 w-2 h-2 border-t border-l border-cyan-500 transition-all group-hover:w-full group-hover:h-full group-hover:border-cyan-400 group-hover:opacity-20" />
        <span className="absolute bottom-0 right-0 w-2 h-2 border-b border-r border-cyan-500 transition-all group-hover:w-full group-hover:h-full group-hover:border-cyan-400 group-hover:opacity-20" />

        {/* Inner glow on hover */}
        <span className="absolute inset-0 bg-cyan-500/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

        {warmingUp ? (
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
            <span>Init...</span>
          </span>
        ) : (
          <span className="relative z-10 group-hover:text-white transition-colors">
            Inicjalizuj Procedurę
          </span>
        )}
      </button>

      {warmingUp && (
        <p className="text-[10px] text-cyan-500/50 font-mono tracking-wider animate-pulse">
          &gt; CONNECTING TO SERVER...
        </p>
      )}
    </div>
  );
}
