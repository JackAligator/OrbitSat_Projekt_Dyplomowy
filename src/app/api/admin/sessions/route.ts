//src/app/api/admin/sessons/route.ts

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { rateLimit, RATE_LIMIT_ENABLED } from "@/lib/rateLimit";
import { isAdminConfigured, verifyAdminToken } from "@/lib/adminAuth";

/* CORS */
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN;
const CORS = {
  "Access-Control-Allow-Methods": "GET,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};
function withCors(res: NextResponse) {
  if (ALLOWED_ORIGIN) {
    res.headers.set("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
  }
  Object.entries(CORS).forEach(([k, v]) => res.headers.set(k, v as string));
  return res;
}
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}
function json(data: unknown, init?: number | ResponseInit) {
  const res =
    typeof init === "number"
      ? NextResponse.json(data, { status: init })
      : NextResponse.json(data, init);
  return withCors(res);
}

/* ---- Auth ---- */
async function ensureAdmin() {
  if (!isAdminConfigured()) {
    return { ok: false as const, res: json({ ok: false, error: "ADMIN_PASSWORD not set" }, 500) };
  }
  const cookieStore = await cookies();
  const token = cookieStore.get("admin_auth")?.value || "";
  const valid = verifyAdminToken(token);
  if (!valid) return { ok: false as const, res: json({ ok: false, error: "Unauthorized" }, 401) };
  return { ok: true as const };
}

/* ---- Typy ---- */
type AdminSessionRow = {
  id: string;
  createdAt: Date;
  anonTag: string | null;
  age: number | null;
  protocol: string;
  consentGiven: boolean;

  totalTrials: number;
  lastTrialIndex: number | null;
  maxBlockNumber: number | null;

  deviants: number;       // liczba sygnałów (S)
  hits: number;           // HIT (na S)
  misses: number;         // MISS (na S)
  falseAlarms: number;    // FA (na N)

  meanRtMs: number | null;
  medianRtMs: number | null;
  medianRtByBlock: (number | null)[];
  rtSlopeMsPerBlock: number | null;

  // Omissions per block
  deviantsByBlock: number[];
  hitsByBlock: number[];
  missesByBlock: number[];
  omissionRateByBlock: (number | null)[];
  omissionSlopePctPerBlock: number | null;

  // SDT (global)
  hitRate: number | null;     // w [0,1] po korekcji log-lin
  faRate: number | null;      // w [0,1] po korekcji log-lin
  dPrime: number | null;
  criterionC: number | null;

  // SDT per block
  dPrimeByBlock: (number | null)[];
  dPrimeSlopePerBlock: number | null;

  // MWQ
  mwRaw: number | null;
  mwNorm: number | null;
};

type SessionWithJoins = {
  id: string;
  createdAt: Date;
  participantId: string;
  protocol: string;
  consentGiven: boolean;
  participant: { anonTag: string | null; age: number | null } | null;
  mw: { rawScore: number | null; norm0to100: number | null; updatedAt: Date } | null;
  _count: { trials: number };
};

type TrialRT = { reactionMs: number | null };
type TrialRTWithBlock = { reactionMs: number | null; blockNumber: number; trialIndex?: number };
type DevTrial = { blockNumber: number; responded: boolean; correct: boolean | null };
type StdTrial = { blockNumber: number; responded: boolean; correct: boolean | null };

// helpers 
function median(arr: number[]): number | null {
  if (!arr || arr.length === 0) return null;
  const a = [...arr].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 === 0 ? Math.round((a[mid - 1] + a[mid]) / 2) : a[mid];
}

function linearSlope(x: number[], y: number[]): number | null {
  if (x.length !== y.length) return null;
  const n = x.length;
  if (n < 2) return null;
  const meanX = x.reduce((s, v) => s + v, 0) / n;
  const meanY = y.reduce((s, v) => s + v, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    num += dx * (y[i] - meanY);
    den += dx * dx;
  }
  if (den === 0) return null;
  return Math.round(num / den);
}


function invNorm(pRaw: number): number {
  const p = Math.min(Math.max(pRaw, 1e-12), 1 - 1e-12);
  const a1 = -39.69683028665376, a2 = 220.9460984245205, a3 = -275.9285104469687;
  const a4 = 138.3577518672690, a5 = -30.66479806614716, a6 = 2.506628277459239;
  const b1 = -54.47609879822406, b2 = 161.5858368580409, b3 = -155.6989798598866;
  const b4 = 66.80131188771972, b5 = -13.28068155288572;
  const c1 = -0.007784894002430293, c2 = -0.3223964580411365, c3 = -2.400758277161838;
  const c4 = -2.549732539343734, c5 = 4.374664141464968, c6 = 2.938163982698783;
  const d1 = 0.007784695709041462, d2 = 0.3224671290700398, d3 = 2.445134137142996, d4 = 3.754408661907416;
  const plow = 0.02425, phigh = 1 - plow;
  let q, r;
  if (p < plow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
           ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
  }
  if (phigh < p) {
    q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c1 * q + c2) * q + c3) * q + c4) * q + c5) * q + c6) /
            ((((d1 * q + d2) * q + d3) * q + d4) * q + 1);
  }
  q = p - 0.5; r = q * q;
  return (((((a1 * r + a2) * r + a3) * r + a4) * r + a5) * r + a6) * q /
         (((((b1 * r + b2) * r + b3) * r + b4) * r + b5) * r + 1);
}


function sdtFromCounts(hits: number, signals: number, fas: number, noises: number) {
  if (signals <= 0 || noises <= 0) return { hitRate: null, faRate: null, dPrime: null, c: null };
  const H = (hits + 0.5) / (signals + 1);
  const F = (fas + 0.5) / (noises + 1);
  const zH = invNorm(H);
  const zF = invNorm(F);
  const dPrime = zH - zF;
  const c = -(zH + zF) / 2;
  return { hitRate: H, faRate: F, dPrime, c };
}

export async function GET(req: Request) {
  // Auth
  const auth = await ensureAdmin();
  if (!auth.ok) return auth.res;

  // Rate limit
  if (RATE_LIMIT_ENABLED) {
    const rl = rateLimit(req, { keyExtra: "admin:sessions", max: 60, windowMs: 10_000 });
    if (!rl.ok) return json({ ok: false, error: "Rate limited" }, 429);
  }

  // Sesje + joins
  const sessions = (await prisma.session.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      participant: { select: { anonTag: true, age: true } },
      mw: { select: { rawScore: true, norm0to100: true, updatedAt: true } },
      _count: { select: { trials: true } },
    },
  })) as SessionWithJoins[];

  // Metryki per sesja
  const items: AdminSessionRow[] = await Promise.all(
    sessions.map(async (s) => {
      const [
        maxIdx, maxBlock, deviants, hits, misses, falseAlarms,
        rtHits, devTrials, stdTrials
      ] = await Promise.all([
        prisma.trial.aggregate({ where: { sessionId: s.id }, _max: { trialIndex: true } }),
        prisma.trial.aggregate({ where: { sessionId: s.id }, _max: { blockNumber: true } }),
        prisma.trial.count({ where: { sessionId: s.id, isDeviant: true } }),
        prisma.trial.count({ where: { sessionId: s.id, isDeviant: true, responded: true, correct: true } }),
        prisma.trial.count({ where: { sessionId: s.id, isDeviant: true, responded: false } }),
        prisma.trial.count({ where: { sessionId: s.id, isDeviant: false, responded: true, correct: false } }),
        prisma.trial.findMany({
          where: { sessionId: s.id, isDeviant: true, responded: true, correct: true, reactionMs: { not: null } },
          select: { reactionMs: true },
          take: 5000,
        }) as Promise<TrialRT[]>,
        prisma.trial.findMany({
          where: { sessionId: s.id, isDeviant: true },
          select: { blockNumber: true, responded: true, correct: true },
          orderBy: [{ blockNumber: "asc" }],
          take: 10000,
        }) as Promise<DevTrial[]>,
        prisma.trial.findMany({
          where: { sessionId: s.id, isDeviant: false },
          select: { blockNumber: true, responded: true, correct: true },
          orderBy: [{ blockNumber: "asc" }],
          take: 20000,
        }) as Promise<StdTrial[]>,
      ]);

      // RT: mean/median + mediany per blok + slope
      const rtValues: number[] = (rtHits as TrialRT[])
        .map((r) => r.reactionMs)
        .filter((v): v is number => typeof v === "number");

      const meanRtMs =
        rtValues.length > 0 ? Math.round(rtValues.reduce((acc, v) => acc + v, 0) / rtValues.length) : null;

      const medianRtMs = median(rtValues);

      const maxBlockNumber = (maxBlock._max.blockNumber ?? null) || null;
      let medianRtByBlock: (number | null)[] = [];
      let rtSlopeMsPerBlock: number | null = null;

      if (maxBlockNumber && maxBlockNumber > 0) {
        const rtPerBlock = (await prisma.trial.findMany({
          where: {
            sessionId: s.id,
            isDeviant: true,
            responded: true,
            correct: true,
            reactionMs: { not: null },
          },
          select: { reactionMs: true, blockNumber: true, trialIndex: true },
          orderBy: [{ blockNumber: "asc" }, { trialIndex: "asc" }],
          take: 5000,
        })) as TrialRTWithBlock[];

        const buckets: Record<number, number[]> = {};
        for (let b = 1; b <= maxBlockNumber; b++) buckets[b] = [];
        for (const row of rtPerBlock) {
          if (typeof row.reactionMs === "number") (buckets[row.blockNumber] ||= []).push(row.reactionMs);
        }
        medianRtByBlock = Array.from({ length: maxBlockNumber }, (_, i) => median(buckets[i + 1] || []));

        const x: number[] = [];
        const y: number[] = [];
        medianRtByBlock.forEach((m, idx) => {
          if (typeof m === "number") {
            x.push(idx + 1);
            y.push(m);
          }
        });
        rtSlopeMsPerBlock = linearSlope(x, y);
      }

      // Omissions per block
      const deviantsByBlock: number[] = [];
      const hitsByBlock: number[] = [];
      const missesByBlock: number[] = [];
      const omissionRateByBlock: (number | null)[] = [];

      if (maxBlockNumber && maxBlockNumber > 0) {
        for (let b = 1; b <= maxBlockNumber; b++) {
          const sig = (devTrials as DevTrial[]).filter((t) => t.blockNumber === b);
          const dev = sig.length;
          const hit = sig.filter((t) => t.responded && t.correct === true).length;
          const miss = sig.filter((t) => !t.responded).length;

          deviantsByBlock.push(dev);
          hitsByBlock.push(hit);
          missesByBlock.push(miss);
          omissionRateByBlock.push(dev > 0 ? Math.round((miss / dev) * 100) : null);
        }
      }

      let omissionSlopePctPerBlock: number | null = null;
      {
        const x: number[] = [];
        const y: number[] = [];
        omissionRateByBlock.forEach((v, idx) => {
          if (typeof v === "number") {
            x.push(idx + 1);
            y.push(v);
          }
        });
        omissionSlopePctPerBlock = linearSlope(x, y);
      }

      // SDT global
      const totalTrials = s._count.trials;
      const signals = deviants;
      const noises = Math.max(0, totalTrials - signals);
      const { hitRate, faRate, dPrime, c } = sdtFromCounts(hits, signals, falseAlarms, noises);

      // SDT per block (d′)
      const dPrimeByBlock: (number | null)[] = [];
      if (maxBlockNumber && maxBlockNumber > 0) {
        for (let b = 1; b <= maxBlockNumber; b++) {
          const sig = (devTrials as DevTrial[]).filter((t) => t.blockNumber === b);
          const std = (stdTrials as StdTrial[]).filter((t) => t.blockNumber === b);
          const signalsB = sig.length;
          const hitsB = sig.filter((t) => t.responded && t.correct === true).length;
          const fasB = std.filter((t) => t.responded && t.correct === false).length;
          const noisesB = std.length;
          const local = sdtFromCounts(hitsB, signalsB, fasB, noisesB);
          dPrimeByBlock.push(Number.isFinite(local.dPrime ?? NaN) ? Number((local.dPrime as number).toFixed(3)) : null);
        }
      }
      let dPrimeSlopePerBlock: number | null = null;
      {
        const x: number[] = [];
        const y: number[] = [];
        dPrimeByBlock.forEach((v, idx) => {
          if (typeof v === "number") { x.push(idx + 1); y.push(v); }
        });

        if (x.length >= 2) {
          const slope = (() => {
            const n = x.length;
            const mx = x.reduce((a,b)=>a+b,0)/n;
            const my = y.reduce((a,b)=>a+b,0)/n;
            let num=0, den=0;
            for (let i=0;i<n;i++){ const dx=x[i]-mx; num += dx*(y[i]-my); den += dx*dx; }
            return den === 0 ? null : num/den;
          })();
          dPrimeSlopePerBlock = slope == null ? null : +slope.toFixed(3);
        }
      }

      return {
        id: s.id,
        createdAt: s.createdAt,
        anonTag: s.participant?.anonTag ?? null,
        age: s.participant?.age ?? null,
        protocol: s.protocol,
        consentGiven: s.consentGiven,

        totalTrials,
        lastTrialIndex: maxIdx._max.trialIndex ?? null,
        maxBlockNumber,

        deviants,
        hits,
        misses,
        falseAlarms,

        meanRtMs,
        medianRtMs,
        medianRtByBlock,
        rtSlopeMsPerBlock,

        deviantsByBlock,
        hitsByBlock,
        missesByBlock,
        omissionRateByBlock,
        omissionSlopePctPerBlock,

        hitRate: hitRate == null ? null : +hitRate.toFixed(4),
        faRate: faRate == null ? null : +faRate.toFixed(4),
        dPrime: dPrime == null ? null : +dPrime.toFixed(3),
        criterionC: c == null ? null : +c.toFixed(3),

        dPrimeByBlock,
        dPrimeSlopePerBlock,

        mwRaw: s.mw?.rawScore ?? null,
        mwNorm: s.mw?.norm0to100 ?? null,
      };
    })
  );

  return json({ ok: true, items }, 200);
}
