// src/app/api/mct/trials/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { rateLimit, RATE_LIMIT_ENABLED } from "@/lib/rateLimit";

// CORS 
const CORS = {
  "Access-Control-Allow-Origin": process.env.ALLOWED_ORIGIN ?? "*",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-idempotency-key",
};
function withCors(res: NextResponse) {
  Object.entries(CORS).forEach(([k, v]) => res.headers.set(k, v as string));
  return res;
}
function json(data: unknown, init?: number | ResponseInit) {
  const res =
    typeof init === "number"
      ? NextResponse.json(data, { status: init })
      : NextResponse.json(data, init);
  return withCors(res);
}
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}

//Walidacja 
const zInt = z.coerce.number().int();
const zBool = z.union([z.boolean(), z.string().transform((v) => v === "true")]);

const TrialRowSchema = z.object({
  trialIndex: zInt.min(0),
  blockNumber: zInt.min(1).max(12),
  isDeviant: zBool.transform(Boolean),
  responded: zBool.transform(Boolean),
  reactionMs: z.union([zInt.min(0).max(120000), z.null(), z.undefined()]),
  correct: z.union([zBool.transform(Boolean), z.null(), z.undefined()]),
  responseCount: z.union([zInt.min(0).max(5), z.null(), z.undefined()]),
  timestamp: z.union([z.string(), z.number(), z.date(), z.undefined()]),
});
const BodySchema = z.object({
  sessionId: z.string().min(1),
  rows: z.array(TrialRowSchema).min(1).max(5000),
});
type TrialRow = z.infer<typeof TrialRowSchema>;

//Helpers
function coerceDate(input: unknown): Date {
  if (input instanceof Date) return isNaN(+input) ? new Date() : input;
  const d = new Date(input as any);
  return isNaN(+d) ? new Date() : d;
}

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  if (!raw) return json({ ok: false, error: "Invalid JSON" }, 400);

  const normalized =
    Array.isArray((raw as any).rows)
      ? raw
      : Array.isArray((raw as any).trials)
      ? { sessionId: (raw as any).sessionId, rows: (raw as any).trials }
      : raw;

  const parsed = BodySchema.safeParse(normalized);
  if (!parsed.success) {
    return json(
      { ok: false, error: "Invalid payload", issues: parsed.error.format() },
      400
    );
  }

  const { sessionId } = parsed.data;
  const rows = parsed.data.rows;

  if (RATE_LIMIT_ENABLED) {
    const rl = rateLimit(req, {
      keyExtra: `mct-trials:${sessionId}`,
      max: 30,
      windowMs: 15_000,
    });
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

  if (!rows.length) return withCors(new NextResponse(null, { status: 204 }));

  const sessionExists = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { id: true },
  });
  if (!sessionExists) return json({ ok: false, error: "Session not found" }, 404);

  const byIndex = new Map<number, TrialRow>();
  for (const r of rows) byIndex.set(r.trialIndex, r);
  const batchUnique: TrialRow[] = Array.from(byIndex.values());

  const candidateIdx = batchUnique.map((r) => r.trialIndex);
  const existing = await prisma.trial.findMany({
    where: { sessionId, trialIndex: { in: candidateIdx } },
    select: { trialIndex: true },
  });
  const existingSet = new Set(existing.map((e) => e.trialIndex));

  const toInsert = batchUnique.filter((r) => !existingSet.has(r.trialIndex));

  const data = toInsert.map((r) => ({
    sessionId,
    trialIndex: r.trialIndex,
    blockNumber: r.blockNumber,
    isDeviant: !!r.isDeviant,
    responded: !!r.responded,
    reactionMs:
      typeof r.reactionMs === "number" && Number.isFinite(r.reactionMs)
        ? Math.round(r.reactionMs)
        : null,
    correct: typeof r.correct === "boolean" ? r.correct : null,
    responseCount:
      typeof r.responseCount === "number" && Number.isFinite(r.responseCount)
        ? Math.max(0, Math.min(5, Math.round(r.responseCount)))
        : null,
    timestamp: coerceDate(r.timestamp),
  }));

  let inserted = 0;
  if (data.length > 0) {
    const res = await prisma.trial.createMany({ data });
    inserted = res.count ?? 0;
  }

  const skippedDuplicates = rows.length - toInsert.length;

  return json(
    {
      ok: true,
      totalReceived: rows.length,
      skippedAsDuplicates: skippedDuplicates,
      written: inserted,
    },
    inserted > 0 ? 201 : 200
  );
}
