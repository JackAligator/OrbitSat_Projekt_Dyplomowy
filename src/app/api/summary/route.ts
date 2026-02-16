// mct-app/src/app/api/summary/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { rateLimit, RATE_LIMIT_ENABLED } from "@/lib/rateLimit";

//CORS (jak w innych endpointach) 
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": process.env.ALLOWED_ORIGIN ?? "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};
function json(data: any, init?: number | ResponseInit) {
  const res =
    typeof init === "number"
      ? NextResponse.json(data, { status: init })
      : NextResponse.json(data, init);
  Object.entries(CORS_HEADERS).forEach(([k, v]) => res.headers.set(k, v));
  return res;
}
export async function OPTIONS() {
  const res = new NextResponse(null, { status: 204 });
  Object.entries(CORS_HEADERS).forEach(([k, v]) => res.headers.set(k, v));
  return res;
}
// ---------------------------------------

const QuerySchema = z.object({
  sessionId: z.string().min(1),
});

// jawny typ rekordów z RT
type RtRow = { reactionMs: number | null };

export async function GET(req: Request) {
  const url = new URL(req.url);
  const raw = { sessionId: url.searchParams.get("sessionId") ?? "" };

  const parsed = QuerySchema.safeParse(raw);
  if (!parsed.success) {
    return json({ ok: false, error: "Missing or invalid sessionId" }, 400);
  }
  const { sessionId } = parsed.data;

  // Opcjonalny limiter per-session
  if (RATE_LIMIT_ENABLED) {
    const rl = rateLimit(req, { keyExtra: `summary:${sessionId}`, max: 30, windowMs: 15_000 });
    if (!rl.ok) {
      const seconds = Math.ceil((rl.retryAfterMs ?? 0) / 1000);
      const res = json(
        { ok: false, error: "Too many requests for this session. Please retry later." },
        429
      );
      res.headers.set("Retry-After", String(seconds));
      return res;
    }
  }

  // Zliczenia równolegle
  const [
    totalTrials,
    deviants,
    hits,
    misses,
    falseAlarms,
    rtSamplesRaw,
    maxTrialIndex,
    maxBlockNumber,
  ] = await Promise.all([
    prisma.trial.count({ where: { sessionId } }),
    prisma.trial.count({ where: { sessionId, isDeviant: true } }),
    prisma.trial.count({
      where: { sessionId, isDeviant: true, responded: true, correct: true },
    }),
    prisma.trial.count({
      where: { sessionId, isDeviant: true, responded: false },
    }),
    prisma.trial.count({
      where: { sessionId, isDeviant: false, responded: true, correct: false },
    }),
    prisma.trial.findMany({
      where: { sessionId, isDeviant: true, responded: true, correct: true, reactionMs: { not: null } },
      select: { reactionMs: true },
      take: 5000,
    }) as Promise<RtRow[]>, // doprecyzowanie typu
    prisma.trial.aggregate({
      where: { sessionId },
      _max: { trialIndex: true },
    }),
    prisma.trial.aggregate({
      where: { sessionId },
      _max: { blockNumber: true },
    }),
  ]);

  const rtSamples = rtSamplesRaw as RtRow[];

  // Średnie RT (ms) dla trafień
  let meanRtMs: number | null = null;
  if (rtSamples.length > 0) {
    const sum = rtSamples.reduce((sum: number, row: RtRow) => sum + (row.reactionMs ?? 0), 0);
    meanRtMs = Math.round(sum / rtSamples.length);
  }

  const lastTrialIndex = maxTrialIndex._max.trialIndex ?? null;
  const blocks = maxBlockNumber._max.blockNumber ?? null;

  // Szacunek % ukończenia względem 720 prób 
  const TARGET_TRIALS = 720;
  const completionPct =
    totalTrials > 0 ? Math.round(Math.min(100, (totalTrials / TARGET_TRIALS) * 100)) : 0;

  return json(
    {
      ok: true,
      sessionId,
      totals: {
        totalTrials,
        deviants,
        hits,
        misses,
        falseAlarms,
        meanRtMs,
      },
      coverage: {
        lastTrialIndex,
        blocks,
        completionPct,
      },
    },
    200
  );
}
