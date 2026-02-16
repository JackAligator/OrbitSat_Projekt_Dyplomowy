// src/app/admin/(protected)/page.tsx
"use client";
import { useEffect, useMemo, useState } from "react";

type Row = {
  id: string;
  createdAt: string;
  anonTag: string | null;
  age: number | null;
  protocol: string | null;
  consentGiven: boolean;

  totalTrials: number;
  lastTrialIndex: number | null;
  maxBlockNumber: number | null;

  deviants: number;
  hits: number;
  misses: number;
  falseAlarms: number;

  meanRtMs: number | null;
  medianRtMs: number | null;
  medianRtByBlock: (number | null)[];
  rtSlopeMsPerBlock: number | null;

  // ▼ Omissions
  deviantsByBlock: number[];
  hitsByBlock: number[];
  missesByBlock: number[];
  omissionRateByBlock: (number | null)[];
  omissionSlopePctPerBlock: number | null;

  // ▼ SDT
  hitRate: number | null;      // [0,1]
  faRate: number | null;       // [0,1]
  dPrime: number | null;
  criterionC: number | null;
  dPrimeByBlock: (number | null)[];
  dPrimeSlopePerBlock: number | null;

  mwRaw: number | null;
  mwNorm: number | null;
};

const EXPECTED_BLOCKS = 4;

function formatBlockMedians(arr: (number | null)[] | undefined) {
  if (!arr || arr.length === 0) return "—";
  return arr.map(v => (typeof v === "number" ? v : "—")).join(" / ") + " ms";
}
function formatPctBlocks(arr: (number | null)[] | undefined) {
  if (!arr || arr.length === 0) return "—";
  return arr.map(v => (typeof v === "number" ? `${v}%` : "—")).join(" / ");
}
function formatDprimeBlocks(arr: (number | null)[] | undefined) {
  if (!arr || arr.length === 0) return "—";
  return arr.map(v => (typeof v === "number" ? v.toFixed(3) : "—")).join(" / ");
}

function Sparkline({ values }: { values: (number | null)[] | undefined }) {
  const { d, count } = useMemo(() => {
    const v = (values ?? []).map((x, i) => (typeof x === "number" ? { x: i, y: x } : null));
    const points = v.filter(Boolean) as { x: number; y: number }[];
    if (points.length < 2) return { d: "", count: points.length };

    const ys = points.map(p => p.y);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    const W = 88, H = 26, padX = 4, padY = 3;
    const n = (values?.length ?? 0) - 1 || 1;
    const xScale = (x: number) => padX + (x / n) * (W - 2 * padX);
    const yScale = (y: number) => {
      if (maxY === minY) return H / 2;
      const t = (y - minY) / (maxY - minY);
      return padY + (1 - t) * (H - 2 * padY);
    };

    let path = "";
    for (let i = 0; i < (values?.length ?? 0); i++) {
      const p = typeof values?.[i] === "number" ? { x: i, y: values![i]! as number } : null;
      if (!p) { path += " M"; continue; }
      const X = xScale(p.x);
      const Y = yScale(p.y);
      path += (!path || path.endsWith(" M")) ? `M ${X} ${Y}` : ` L ${X} ${Y}`;
    }
    return { d: path, count: points.length };
  }, [values]);

  if (!values || values.length < 2 || count < 2) {
    return <span className="text-xs text-gray-500">—</span>;
  }

  return (
    <svg width={88} height={26} role="img" className="block" viewBox="0 0 88 26">
      <rect x="0.5" y="0.5" width="87" height="25" rx="4" ry="4" fill="none" stroke="rgba(0,0,0,0.08)" />
      <path d={d} fill="none" stroke="currentColor" strokeOpacity="0.9" strokeWidth="1.6" />
    </svg>
  );
}

function terciles(values: Array<number | null | undefined>) {
  const xs = values.filter((v): v is number => typeof v === "number").sort((a, b) => a - b);
  if (xs.length === 0) return { q1: null, q2: null };
  const qIndex = (p: number) => {
    const idx = (xs.length - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return xs[lo];
    const w = idx - lo;
    return xs[lo] * (1 - w) + xs[hi] * w;
  };
  const q1 = qIndex(1 / 3);
  const q2 = qIndex(2 / 3);
  return { q1: Math.round(q1), q2: Math.round(q2) };
}

function pearson(xs: number[], ys: number[]) {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return { r: null as number | null, n };
  const x = xs.slice(0, n), y = ys.slice(0, n);
  const mx = x.reduce((a,v)=>a+v,0)/n;
  const my = y.reduce((a,v)=>a+v,0)/n;
  let num=0, dx2=0, dy2=0;
  for (let i=0;i<n;i++){
    const dx = x[i]-mx, dy = y[i]-my;
    num += dx*dy; dx2 += dx*dx; dy2 += dy*dy;
  }
  const den = Math.sqrt(dx2*dy2);
  if (den === 0) return { r: null, n };
  return { r: +(num/den).toFixed(3), n };
}

type SortKey =
  | "createdAt"
  | "meanRtMs"
  | "medianRtMs"
  | "rtSlopeMsPerBlock"
  | "omissionSlopePctPerBlock"
  | "dPrime"
  | "dPrimeSlopePerBlock"
  | "maxBlockNumber"
  | "mwNorm";
type SortDir = "asc" | "desc";

type Daypart = "all" | "morning" | "afternoon" | "evening" | "night";
function inDaypart(dateISO: string, part: Daypart) {
  if (part === "all") return true;
  const h = new Date(dateISO).getHours(); // lokalny czas przeglądarki
  switch (part) {
    case "morning":   return h >= 5  && h < 12;
    case "afternoon": return h >= 12 && h < 17;
    case "evening":   return h >= 17 && h < 22;
    case "night":     return h >= 22 || h < 5;
  }
}

export default function AdminPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  const [onlyCompleted, setOnlyCompleted] = useState<boolean>(false);
  const [ageMin, setAgeMin] = useState<number | "">("");
  const [ageMax, setAgeMax] = useState<number | "">("");
  const [mwqBand, setMwqBand] = useState<"all" | "low" | "mid" | "high">("all");
  const [includeMissingMwq, setIncludeMissingMwq] = useState<boolean>(true);
  const [search, setSearch] = useState<string>("");

  const [daypart, setDaypart] = useState<Daypart>("all");

  const [sortKey, setSortKey] = useState<SortKey>("createdAt");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  useEffect(() => {
    (async () => {
      setLoading(true);
      const res = await fetch("/api/admin/sessions", { credentials: "include" });
      const json = await res.json();
      if (json.ok) setRows(json.items);
      setLoading(false);
    })();
  }, []);

  const mwqTerciles = useMemo(() => terciles(rows.map(r => r.mwNorm)), [rows]);

  const filtered = useMemo(() => {
    return rows.filter(r => {
      if (!inDaypart(r.createdAt, daypart)) return false;

      if (onlyCompleted) {
        const completed = (r.maxBlockNumber ?? 0) >= EXPECTED_BLOCKS;
        if (!completed) return false;
      }
      if (ageMin !== "" && (r.age ?? -Infinity) < ageMin) return false;
      if (ageMax !== "" && (r.age ?? Infinity) > ageMax) return false;

      if (mwqBand !== "all") {
        const v = r.mwNorm;
        const { q1, q2 } = mwqTerciles;
        if (v == null) {
          if (!includeMissingMwq) return false;
        } else if (q1 != null && q2 != null) {
          if (mwqBand === "low" && !(v <= q1)) return false;
          if (mwqBand === "mid" && !(v > q1 && v <= q2)) return false;
          if (mwqBand === "high" && !(v > q2)) return false;
        }
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const a = (r.anonTag ?? "").toLowerCase();
        const sid = r.id.toLowerCase();
        if (!(a.includes(q) || sid.includes(q))) return false;
      }

      return true;
    });
  }, [rows, daypart, onlyCompleted, ageMin, ageMax, mwqBand, includeMissingMwq, search, mwqTerciles]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    const n = (v: any) => (v == null ? Number.NaN : Number(v));
    arr.sort((a, b) => {
      let av: number | string | Date | null = null;
      let bv: number | string | Date | null = null;
      switch (sortKey) {
        case "createdAt":
          av = new Date(a.createdAt).getTime();
          bv = new Date(b.createdAt).getTime();
          break;
        case "meanRtMs":
          av = a.meanRtMs;
          bv = b.meanRtMs;
          break;
        case "medianRtMs":
          av = a.medianRtMs;
          bv = b.medianRtMs;
          break;
        case "rtSlopeMsPerBlock":
          av = a.rtSlopeMsPerBlock;
          bv = b.rtSlopeMsPerBlock;
          break;
        case "omissionSlopePctPerBlock":
          av = a.omissionSlopePctPerBlock;
          bv = b.omissionSlopePctPerBlock;
          break;
        case "dPrime":
          av = a.dPrime;
          bv = b.dPrime;
          break;
        case "dPrimeSlopePerBlock":
          av = a.dPrimeSlopePerBlock;
          bv = b.dPrimeSlopePerBlock;
          break;
        case "maxBlockNumber":
          av = a.maxBlockNumber;
          bv = b.maxBlockNumber;
          break;
        case "mwNorm":
          av = a.mwNorm;
          bv = b.mwNorm;
          break;
      }
      const A = n(av);
      const B = n(bv);
      if (Number.isNaN(A) && Number.isNaN(B)) return 0;
      if (Number.isNaN(A)) return 1;
      if (Number.isNaN(B)) return -1;
      return sortDir === "asc" ? (A as number) - (B as number) : (B as number) - (A as number);
    });
    return arr;
  }, [filtered, sortKey, sortDir]);

  // Szybka korelacja MWQ ↔ RT slope na ukończonych sesjach
  const completedRows = useMemo(
    () => sorted.filter(r => (r.maxBlockNumber ?? 0) >= EXPECTED_BLOCKS),
    [sorted]
  );
  const corrData = useMemo(() => {
    const list = completedRows.filter(r => typeof r.mwNorm === "number" && typeof r.rtSlopeMsPerBlock === "number");
    return pearson(
      list.map(r => r.mwNorm as number),
      list.map(r => r.rtSlopeMsPerBlock as number)
    );
  }, [completedRows]);

  function SortBtn({
    label,
    k,
    align = "left",
  }: {
    label: string;
    k: SortKey;
    align?: "left" | "right";
  }) {
    const active = sortKey === k;
    const arrow = !active ? "↕" : sortDir === "asc" ? "↑" : "↓";
    return (
      <button
        type="button"
        onClick={() => {
          if (active) setSortDir(sortDir === "asc" ? "desc" : "asc");
          else {
            setSortKey(k);
            setSortDir(k === "createdAt" ? "desc" : "asc");
          }
        }}
        className={`inline-flex items-center gap-1 text-left ${align === "right" ? "justify-end w-full" : ""}`}
        title={`Sortuj po: ${label}`}
      >
        <span>{label}</span>
        <span className={`text-[10px] ${active ? "opacity-90" : "opacity-40"}`}>{arrow}</span>
      </button>
    );
  }

  return (
    <main className="mx-auto max-w-6xl p-6">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-semibold text-gray-900">Panel badacza — sesje</h1>
        <div className="flex gap-2">
          <a className="px-3 py-2 rounded bg-gray-800 text-white text-sm" href="/api/admin/export?type=trials">Export CSV — Trials (all)</a>
          <a className="px-3 py-2 rounded bg-gray-800 text-white text-sm" href="/api/admin/export?type=blocks">Export CSV — Blocks (all)</a>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2">
          <span className="text-gray-700">Pora dnia:</span>
          <select
            value={daypart}
            onChange={e => setDaypart(e.target.value as Daypart)}
            className="rounded border border-gray-300 bg-white px-2 py-1"
          >
            <option value="all">Wszystkie</option>
            <option value="morning">Rano (05–12)</option>
            <option value="afternoon">Popołudnie (12–17)</option>
            <option value="evening">Wieczór (17–22)</option>
            <option value="night">Noc (22–05)</option>
          </select>
        </label>
      </div>

      <details className="mb-4 group">
        <summary className="list-none cursor-pointer select-none">
          <div className="flex items-center gap-2 w-full rounded-xl border border-gray-300 bg-gray-100 px-3 py-2">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-gray-400 text-xs text-gray-700">i</span>
            <span className="text-sm text-gray-800">Legenda metryk</span>
            <span className="ml-auto text-xs text-gray-600 group-open:rotate-180 transition-transform">▾</span>
          </div>
        </summary>
        <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-800">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <p><b>Trials</b> — liczba ocenionych kroków (720 w pełnym teście).</p>
              <p><b>Blok max</b> — najwyższy numer bloku (docelowo 4). <b>Ukończone</b> = pełne pokrycie.</p>
              <p><b>Deviants</b> — liczba bodźców krytycznych (sygnałów).</p>
              <p><b>Hits</b> — trafienia (reakcje w oknie na sygnałach).</p>
              <p><b>Misses</b> — pominięcia (brak reakcji na sygnałach).</p>
              <p><b>FA</b> — false alarms (reakcje na standardach).</p>
            </div>
            <div>
              <p><b>Mean/Median RT</b> — czasy reakcji (ms).</p>
              <p><b>RT slope</b> — nachylenie trendu median RT (ms/blok).</p>
              <p><b>Omission rate (bloki)</b> — % omisji w blokach; <b>Omission slope</b> w pp/blok.</p>
              <p><b>Hit rate</b>, <b>FA rate</b> — skorygowane log-liniowo (0–1).</p>
              <p><b>d′</b> — wrażliwość; <b>c</b> — kryterium; analogicznie <b>d′ (bloki)</b> i <b>d′ slope</b>.</p>
              <p><b>MWQ</b> — wynik 0–100.</p>
            </div>
          </div>
        </div>
      </details>

      {/* Szybkie podsumowania H1–H3 */}
      <div className="mb-4 grid gap-2 md:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800">
          <div className="text-xs text-gray-600 mb-1">Hipoteza #1</div>
          <div><b>RT slope</b> (ms/blok): sortuj kolumnę i podglądaj trend RT.</div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800">
          <div className="text-xs text-gray-600 mb-1">Hipoteza #2</div>
          <div><b>Omission rate</b> (bloki) + <b>Omission slope</b> (pp/blok).</div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-800">
          <div className="text-xs text-gray-600 mb-1">Hipoteza #3</div>
          <div>
            Pearson r (MWQ ↔ RT slope) = <b>{corrData.r ?? "—"}</b>{" "}
            <span className="text-xs text-gray-600">(n={corrData.n})</span>
          </div>
        </div>
      </div>

      <div className="mb-4 text-xs text-gray-600">
        Pokaż: <span className="text-gray-900">{sorted.length}</span> z <span className="text-gray-900">{rows.length}</span> sesji
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Ładowanie…</p>
      ) : sorted.length === 0 ? (
        <p className="text-sm text-gray-500">Brak sesji dla wybranych filtrów.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="text-left border-b border-gray-300">
                <th className="py-2 pr-3 text-gray-600">#</th>

                <th className="py-2 pr-3"><SortBtn label="Data" k="createdAt" /></th>
                <th className="py-2 pr-3">Session ID</th>
                <th className="py-2 pr-3">AnonTag</th>
                <th className="py-2 pr-3">Wiek</th>
                <th className="py-2 pr-3">Trials</th>
                <th className="py-2 pr-3"><SortBtn label="Blok max" k="maxBlockNumber" /></th>

                <th className="py-2 pr-3">Deviants</th>
                <th className="py-2 pr-3">Hits</th>
                <th className="py-2 pr-3">Misses</th>
                <th className="py-2 pr-3">FA</th>

                <th className="py-2 pr-3"><SortBtn label="Mean RT" k="meanRtMs" /></th>
                <th className="py-2 pr-3"><SortBtn label="Median RT" k="medianRtMs" /></th>
                <th className="py-2 pr-3">Median RT (bloki)</th>
                <th className="py-2 pr-3"><SortBtn label="RT slope (ms/blok)" k="rtSlopeMsPerBlock" /></th>
                <th className="py-2 pr-3">Trend RT</th>

                {/* Omisje */}
                <th className="py-2 pr-3">Omission rate (bloki)</th>
                <th className="py-2 pr-3"><SortBtn label="Omission slope (pp/blok)" k="omissionSlopePctPerBlock" /></th>
                <th className="py-2 pr-3">Trend omisji</th>

                {/* SDT */}
                <th className="py-2 pr-3"><SortBtn label="d′" k="dPrime" /></th>
                <th className="py-2 pr-3">c</th>
                <th className="py-2 pr-3">Hit rate</th>
                <th className="py-2 pr-3">FA rate</th>
                <th className="py-2 pr-3">d′ (bloki)</th>
                <th className="py-2 pr-3"><SortBtn label="d′ slope" k="dPrimeSlopePerBlock" /></th>

                <th className="py-2 pr-3">MWQ raw</th>
                <th className="py-2 pr-3"><SortBtn label="MWQ norm" k="mwNorm" /></th>
                <th className="py-2 pr-3">Akcje</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((r, idx) => {
                const completed = (r.maxBlockNumber ?? 0) >= EXPECTED_BLOCKS;
                return (
                  <tr key={r.id} className="border-b border-gray-200">
                    <td className="py-2 pr-3 text-gray-500">{idx + 1}</td>

                    <td className="py-2 pr-3">{new Date(r.createdAt).toLocaleString()}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{r.id}</td>
                    <td className="py-2 pr-3">{r.anonTag ?? "—"}</td>
                    <td className="py-2 pr-3">{r.age ?? "—"}</td>
                    <td className="py-2 pr-3">{r.totalTrials}</td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <span>{r.maxBlockNumber ?? "—"}</span>
                        {completed ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-green-600/15 text-green-700 border border-green-600/30">
                            Ukończone
                          </span>
                        ) : null}
                      </div>
                    </td>

                    <td className="py-2 pr-3">{r.deviants}</td>
                    <td className="py-2 pr-3">{r.hits}</td>
                    <td className="py-2 pr-3">{r.misses}</td>
                    <td className="py-2 pr-3">{r.falseAlarms}</td>

                    <td className="py-2 pr-3">{r.meanRtMs ?? "—"} ms</td>
                    <td className="py-2 pr-3">{r.medianRtMs ?? "—"} ms</td>
                    <td className="py-2 pr-3">{formatBlockMedians(r.medianRtByBlock)}</td>
                    <td className="py-2 pr-3">
                      {typeof r.rtSlopeMsPerBlock === "number" ? `${r.rtSlopeMsPerBlock} ms/blok` : "—"}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="text-gray-700"><Sparkline values={r.medianRtByBlock} /></div>
                    </td>

                    {/* Omisje */}
                    <td className="py-2 pr-3">{formatPctBlocks(r.omissionRateByBlock)}</td>
                    <td className="py-2 pr-3">
                      {typeof r.omissionSlopePctPerBlock === "number" ? `${r.omissionSlopePctPerBlock} pp/blok` : "—"}
                    </td>
                    <td className="py-2 pr-3">
                      <div className="text-gray-700"><Sparkline values={r.omissionRateByBlock} /></div>
                    </td>

                    {/* SDT */}
                    <td className="py-2 pr-3">{typeof r.dPrime === "number" ? r.dPrime.toFixed(3) : "—"}</td>
                    <td className="py-2 pr-3">{typeof r.criterionC === "number" ? r.criterionC.toFixed(3) : "—"}</td>
                    <td className="py-2 pr-3">{typeof r.hitRate === "number" ? (r.hitRate * 100).toFixed(1) + "%" : "—"}</td>
                    <td className="py-2 pr-3">{typeof r.faRate === "number" ? (r.faRate * 100).toFixed(2) + "%" : "—"}</td>
                    <td className="py-2 pr-3">{formatDprimeBlocks(r.dPrimeByBlock)}</td>
                    <td className="py-2 pr-3">{typeof r.dPrimeSlopePerBlock === "number" ? r.dPrimeSlopePerBlock.toFixed(3) : "—"}</td>

                    <td className="py-2 pr-3">{r.mwRaw ?? "—"}</td>
                    <td className="py-2 pr-3">{r.mwNorm ?? "—"}</td>

                    <td className="py-2 pr-3">
                      <div className="flex gap-2">
                        <a className="px-2 py-1 rounded bg-gray-800 text-white text-xs" href={`/api/admin/export?type=trials&sessionId=${r.id}`}>CSV Trials</a>
                        <a className="px-2 py-1 rounded bg-gray-800 text-white text-xs" href={`/api/admin/export?type=blocks&sessionId=${r.id}`}>CSV Blocks</a>
                        <a className="px-2 py-1 rounded bg-gray-800 text-white text-xs" href={`/api/summary?sessionId=${r.id}`} target="_blank">JSON Summary</a>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
