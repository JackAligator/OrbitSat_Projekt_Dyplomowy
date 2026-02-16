// src/app/api/admin/export/route.ts
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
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
function text(body: string, status = 200) {
  return withCors(new NextResponse(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  }));
}
function file(body: string, filename: string) {
  return withCors(new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  }));
}

/* Auth helper */
async function ensureAdmin() {
  if (!isAdminConfigured()) return { ok: false as const, res: text("ADMIN_PASSWORD not set", 500) };
  const cookieStore = await cookies();
  const token = cookieStore.get("admin_auth")?.value || "";
  const valid = verifyAdminToken(token);
  if (!valid) return { ok: false as const, res: text("Unauthorized", 401) };
  return { ok: true as const };
}

const Query = z.object({
  type: z.enum(["trials", "blocks"]),
  sessionId: z.string().optional(),
});

export async function GET(req: Request) {
  // 0) Auth
  const auth = await ensureAdmin();
  if (!auth.ok) return auth.res;

  // 1) Rate limit
  if (RATE_LIMIT_ENABLED) {
    const rl = rateLimit(req, { keyExtra: "admin:export", max: 20, windowMs: 10_000 });
    if (!rl.ok) return text("Rate limited", 429);
  }

  const url = new URL(req.url);
  const parsed = Query.safeParse({
    type: url.searchParams.get("type"),
    sessionId: url.searchParams.get("sessionId") || undefined,
  });
  if (!parsed.success) return text("Invalid query", 400);
  const { type, sessionId } = parsed.data;

  if (type === "trials") {
    type TrialCsvRow = {
      sessionId: string;
      trialIndex: number;
      blockNumber: number;
      isDeviant: boolean;
      responded: boolean;
      reactionMs: number | null;
      correct: boolean | null;
      responseCount: number | null;
      timestamp: Date;
    };

    const rows = (await prisma.trial.findMany({
      where: sessionId ? { sessionId } : undefined,
      orderBy: [{ sessionId: "asc" }, { trialIndex: "asc" }],
      select: {
        sessionId: true,
        trialIndex: true,
        blockNumber: true,
        isDeviant: true,
        responded: true,
        reactionMs: true,
        correct: true,
        responseCount: true,
        timestamp: true,
      },
    })) as TrialCsvRow[];

    const header = [
      "sessionId",
      "trialIndex",
      "blockNumber",
      "isDeviant",
      "responded",
      "correct",
      "reactionMs",
      "responseCount",
      "timestamp",
    ];

    const csv = [header.join(",")]
      .concat(
        rows.map((r) =>
          [
            r.sessionId,
            r.trialIndex,
            r.blockNumber,
            r.isDeviant ? 1 : 0,
            r.responded ? 1 : 0,
            r.correct === null ? "" : r.correct ? 1 : 0,
            r.reactionMs ?? "",
            r.responseCount ?? "",
            r.timestamp.toISOString(),
          ].join(",")
        )
      )
      .join("\n");

    return file(csv, `trials${sessionId ? "-" + sessionId : ""}.csv`);
  }

  // type === "blocks"
  const trials = await prisma.trial.findMany({
    where: sessionId ? { sessionId } : undefined,
    orderBy: [{ sessionId: "asc" }, { blockNumber: "asc" }, { trialIndex: "asc" }],
    select: {
      sessionId: true,
      blockNumber: true,
      isDeviant: true,
      responded: true,
      correct: true,
      reactionMs: true,
      trialIndex: true,
    },
  });

  type BlockAgg = {
    sessionId: string;
    blockNumber: number;
    nTrials: number;
    nDeviants: number;
    hits: number;
    misses: number;
    falseAlarms: number;
    meanRtMs: number | null;
  };

  const acc: Record<string, BlockAgg> = {};
  for (const t of trials) {
    const key = `${t.sessionId}:${t.blockNumber}`;
    if (!acc[key]) {
      acc[key] = {
        sessionId: t.sessionId,
        blockNumber: t.blockNumber,
        nTrials: 0,
        nDeviants: 0,
        hits: 0,
        misses: 0,
        falseAlarms: 0,
        meanRtMs: null,
      };
    }
    const a = acc[key];
    a.nTrials += 1;
    if (t.isDeviant) {
      a.nDeviants += 1;
      if (t.responded && t.correct) a.hits += 1;
      if (!t.responded) a.misses += 1;
    } else {
      if (t.responded && t.correct === false) a.falseAlarms += 1;
    }
  }

  const rtByKey: Record<string, number[]> = {};
  for (const t of trials) {
    if (!(t.isDeviant && t.responded && t.correct && typeof t.reactionMs === "number")) continue;
    const key = `${t.sessionId}:${t.blockNumber}`;
    (rtByKey[key] ||= []).push(t.reactionMs);
  }
  for (const key of Object.keys(acc)) {
    const arr = rtByKey[key] || [];
    acc[key].meanRtMs = arr.length ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length) : null;
  }

  const header = ["sessionId", "blockNumber", "nTrials", "nDeviants", "hits", "misses", "falseAlarms", "meanRtMs"];
  const csv = [header.join(",")]
    .concat(
      Object.values(acc).map((b) =>
        [b.sessionId, b.blockNumber, b.nTrials, b.nDeviants, b.hits, b.misses, b.falseAlarms, b.meanRtMs ?? ""].join(",")
      )
    )
    .join("\n");

  return file(csv, `blocks${sessionId ? "-" + sessionId : ""}.csv`);
}
