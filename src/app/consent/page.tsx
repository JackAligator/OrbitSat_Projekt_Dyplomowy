// src/app/consent/page.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import TechButton from "@/components/mct/TechButton";
import Starfield from "@/components/mct/Starfield";
import { useRouter } from "next/navigation";
import { setParticipant, makeAnonTag } from "@/lib/participant";
import FadeIn from "@/components/motion/FadeIn";
import { Stagger, StaggerItem } from "@/components/motion/Stagger";
import { motion } from "framer-motion";

// Helpery HTTP
async function safeJson<T = unknown>(res: Response): Promise<T | null> {
  if (res.status === 204) return null;
  const txt = await res.text();
  if (!txt) {
    if (res.ok) return null;
    throw new Error("Pusta odpowiedź z serwera.");
  }
  try {
    return JSON.parse(txt) as T;
  } catch {
    throw new Error(`Niepoprawny JSON z serwera: ${txt.slice(0, 200)}`);
  }
}
async function postJSON<T = unknown>(url: string, body: unknown, headers?: Record<string, string>, signal?: AbortSignal) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(headers ?? {}) },
    body: JSON.stringify(body ?? {}),
    signal,
  });
  const json = await safeJson<T>(res).catch((e: any) => {
    throw new Error(`[${res.status}] ${e.message}`);
  });
  return { ok: res.ok, status: res.status, json };
}

export default function ConsentPage() {
  const router = useRouter();

  // STAN
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [age, setAge] = useState<number | "">("");

  // Refs do przewijania i obserwacji widoczności formularza
  const formRef = useRef<HTMLDivElement | null>(null);
  const ctaRef = useRef<HTMLDivElement | null>(null);
  const [formInView, setFormInView] = useState(true);

  // Idempotencja jednego „startu”
  const inFlightRef = useRef(false);
  const anonTagRef = useRef<string>(makeAnonTag());
  const idempotencyRef = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`
  );

  // Walidacja wieku → kolory ramki
  const isEmpty = age === "";
  const isInvalid = typeof age === "number" && (age < 20 || age > 40);
  const isValid = typeof age === "number" && age >= 20 && age <= 40;

  const borderClass = isEmpty
    ? "border-white/20"
    : isInvalid
      ? "border-red-500"
      : "border-cyan-400";

  // Scroll helper
  function scrollToForm() {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (!("scrollBehavior" in document.documentElement.style)) {
      const el = formRef.current;
      if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 16);
    }
  }

  // Obserwuj widoczność formularza (sticky pasek)
  useEffect(() => {
    const target = ctaRef.current;
    if (!target) return;
    const io = new IntersectionObserver(
      (entries) => setFormInView(entries[0].isIntersecting),
      { root: null, threshold: 0.2 }
    );
    io.observe(target);
    return () => io.disconnect();
  }, []);

  // Rozpocznij test — tworzymy/odzyskujemy sesję
  async function handleStart() {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setSaving(true);
    setError(null);

    // Timeout (15s) na całość operacji
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), 15000);

    const headers = { "x-idempotency-key": idempotencyRef.current };

    try {
      if (!agreed) throw new Error("Zaznacz zgodę, aby kontynuować.");
      if (!isValid) throw new Error("Podaj swój wiek z zakresu 20–40 lat.");

      // 1) Utwórz/odzyskaj sesję
      const ses = await postJSON<{ sessionId?: string; error?: string }>(
        "/api/sessions",
        {
          anonTag: anonTagRef.current,
          protocol: "MCT_v1",
          age: typeof age === "number" ? age : undefined,
        },
        headers,
        controller.signal
      );

      clearTimeout(id);

      if (!ses.ok) {
        throw new Error((ses.json as any)?.error || `Błąd serwera: ${ses.status}`);
      }

      const sid = ses.json?.sessionId;
      if (!sid) {
        throw new Error("Serwer nie zwrócił identyfikatora sesji.");
      }

      // 2) Zapisz lokalnie
      setParticipant({ sessionId: sid, age } as any);

      const con = await postJSON<{ ok?: boolean; error?: string }>(
        "/api/consent",
        { sessionId: sid, consentGiven: true, age: typeof age === "number" ? age : undefined },
        headers
      );

      if (!con.ok) {
        console.warn("Consent API warning:", con.status);
      }

      // 4) Nawigacja
      router.push("/instructions");

      // Bezpiecznik: jeśli nawigacja nie nastąpi w ciągu 5s, odblokuj przycisk (błąd routingu?)
      setTimeout(() => {
        if (inFlightRef.current) {
          console.warn("Nawigacja trwa zbyt długo...");
          setSaving(false);
          inFlightRef.current = false;
        }
      }, 5000);

    } catch (err: any) {
      clearTimeout(id);
      console.error(err);

      let msg = err?.message || "Wystąpił błąd.";
      if (err.name === 'AbortError') msg = "Przekroczono czas oczekiwania. Sprawdź połączenie.";

      setError(msg);
      setSaving(false);
      inFlightRef.current = false;
    }
  }

  return (
    <main className="relative min-h-screen overflow-x-hidden text-white bg-[#050a14] flex flex-col items-center justify-center p-4">
      {/* 0. Grid Pattern */}
      <div className="absolute inset-0 z-0 bg-grid-pattern pointer-events-none opacity-30" />

      <Starfield
        className="fixed inset-0 z-0 pointer-events-none"
        density={120}
        amplitude={0.5}
        minAlpha={0.1}
      />

      <div className="relative z-10 w-full max-w-4xl space-y-6 md:space-y-8">
        {/* Header - Clean & Technical but standard text */}
        <FadeIn delay={0}>
          <div className="flex flex-col items-center gap-2 mb-4 md:mb-8">
            <h1 className="text-3xl md:text-4xl font-bold font-[family-name:var(--font-space-grotesk)] tracking-tight text-center">
              Zgoda na udział w badaniu
            </h1>
            <div className="h-[1px] w-24 bg-cyan-500/30 mt-2" />
          </div>
        </FadeIn>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          {/* LEWA KOLUMNA: TREŚĆ ZGODY (Tekst Oryginalny) */}
          <div className="md:col-span-7 lg:col-span-8">
            <FadeIn delay={0.1}>
              <section
                aria-labelledby="consent-info"
                className="
                        relative group
                        bg-[#0a0f1c]/80 backdrop-blur-md
                        border border-cyan-500/20 box-border
                        p-6 md:p-8 rounded-xl
                    "
              >
                <h2 id="consent-info" className="text-lg font-[family-name:var(--font-space-grotesk)] text-cyan-100 mb-6 flex items-center gap-3">
                  Informacja o badaniu i zgoda
                </h2>

                <div className="space-y-4 text-sm md:text-[15px] leading-relaxed text-gray-100 font-normal">
                  <p>
                    Jestem studentem trzeciego roku Psychologii i Informatyki na Uniwersytecie SWPS.
                    Realizuję badanie w ramach pracy licencjackiej na Wydziale Projektowania, pod opieką
                    dr hab. Eweliny Smoktunowicz, prof. USWPS.
                  </p>

                  <p>
                    Celem badania jest sprawdzenie, jak zmienia się czujność w krótkim teście online
                    (OrbitSat) oraz jak wiąże się to z tendencją do błądzenia myślami (kwestionariusz MWQ-PL).
                    Całość zajmuje ok. 15 minut - rozgrzewka + 12 min test + krótki kwestionariusz (5 pytań).
                  </p>

                  <ul className="list-disc pl-5 space-y-2 text-neutral-300">
                    <li>Udział jest dobrowolny; możesz przerwać w dowolnym momencie.</li>
                    <li>Udział jest anonimowy (nie zbieram danych identyfikujących).</li>
                    <li>Dane są analizowane zbiorczo do celów naukowych/edukacyjnych.</li>
                    <li>Po zakończeniu zobaczysz krótkie podsumowanie (to nie diagnoza).</li>
                    <li>
                      <motion.span
                        className="font-bold text-cyan-300 uppercase inline-block mr-1"
                        animate={{ opacity: [1, 0.7, 1] }}
                        transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
                      >
                        Uwaga:
                      </motion.span>
                      Należy korzystać z komputera/laptopa oraz{" "}
                      <span className="text-red-200 bg-red-500/10 px-1 rounded border border-red-500/20 whitespace-nowrap">
                        WYŁĄCZYĆ POWIADOMIENIA
                      </span>
                      .
                    </li>
                  </ul>

                  <div className="mt-6 pt-4 border-t border-white/5 text-xs text-gray-500">
                    Kontakt: <span className="text-gray-300">orbitsatproject@gmail.com</span>
                  </div>
                </div>
              </section>
            </FadeIn>
          </div>

          {/* PRAWA KOLUMNA: FORMULARZ (Inputy) */}
          <div className="md:col-span-5 lg:col-span-4 sticky top-6">
            <div ref={formRef} className="space-y-4">
              {/* Card container for form */}
              <div className="bg-[#0f1420]/90 border border-white/10 p-6 shadow-2xl relative rounded-xl">

                <div className="space-y-2 mb-6">
                  <label htmlFor="age" className="block text-xs font-mono uppercase tracking-wider text-gray-400">
                    Wiek (20–40)
                  </label>
                  <div className="relative">
                    <input
                      id="age"
                      type="number"
                      inputMode="numeric"
                      min={20}
                      max={40}
                      value={age === "" ? "" : age}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v === "") setAge("");
                        else {
                          const n = Number(v);
                          setAge(Number.isFinite(n) ? n : "");
                        }
                      }}
                      onWheel={(e) => e.currentTarget.blur()}
                      placeholder="Podaj wiek..."
                      aria-invalid={isInvalid}
                      className={`
                                        w-full bg-black/50 text-white font-mono text-lg
                                        border-b-2 ${borderClass} border-t-0 border-x-0 rounded-none
                                        px-2 py-2 outline-none focus:bg-cyan-950/20 transition-all
                                    `}
                    />
                  </div>
                  {isInvalid && (
                    <p className="text-red-400 text-[10px] mt-1">Wiek spoza zakresu 20–40.</p>
                  )}
                </div>

                <label className="flex items-start gap-3 cursor-pointer group mb-6">
                  <div className={`
                                    mt-0.5 w-5 h-5 border border-gray-500 flex items-center justify-center shrink-0
                                    transition-colors group-hover:border-cyan-400
                                    ${agreed ? "bg-cyan-900/30 border-cyan-400" : ""}
                                `}>
                    {agreed && <div className="w-2.5 h-2.5 bg-cyan-400" />}
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={agreed}
                      onChange={(e) => setAgreed(e.target.checked)}
                    />
                  </div>
                  <span className="text-xs text-gray-300 leading-snug group-hover:text-white transition-colors">
                    Oświadczam, że zapoznałem/am się z informacją i wyrażam zgodę.
                  </span>
                </label>

                {error && (
                  <p className="text-red-400 text-xs mb-4 border-l border-red-500 pl-2">
                    {error}
                  </p>
                )}

                {/* Buttons */}
                <div ref={ctaRef} className="flex flex-col gap-3 relative z-20 mt-4">
                  <TechButton
                    onClick={handleStart}
                    disabled={!agreed || saving || !isValid}
                    isLoading={saving}
                    className="w-full"
                  >
                    {saving ? "Inicjalizacja..." : "Rozgrzewka"}
                  </TechButton>

                  <TechButton
                    variant="ghost"
                    onClick={() => history.back()}
                    disabled={saving}
                    className="w-full text-xs text-gray-500 hover:text-white uppercase tracking-wider h-10"
                  >
                    Wróć
                  </TechButton>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
