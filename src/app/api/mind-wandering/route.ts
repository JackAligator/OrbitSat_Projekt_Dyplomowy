import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

// walidacja 5 pozycji, skala 1..6 
const AnswersSchema = z.object({
  mw1: z.number().int().min(1).max(6),
  mw2: z.number().int().min(1).max(6),
  mw3: z.number().int().min(1).max(6),
  mw4: z.number().int().min(1).max(6),
  mw5: z.number().int().min(1).max(6),
});

const BodySchema = z.object({
  sessionId: z.string().min(1),
  answers: AnswersSchema,
});

type Answers = z.infer<typeof AnswersSchema>;

function computeScores(a: Answers) {
  const values = [a.mw1, a.mw2, a.mw3, a.mw4, a.mw5];
  const rawSum = values.reduce((s, v) => s + v, 0); // 5..30
  const norm0to100 = Math.round(((rawSum - 5) / 25) * 1000) / 10; // 0..100 z dokładnością 0.1
  const avg = Math.round((rawSum / values.length) * 10) / 10; // 1..6 (info dla UI)
  return { rawSum, norm0to100, avg };
}

//POST: zapis/upsert
export async function POST(req: Request) {
  try {
    const json = await req.json();
    const parsed = BodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Invalid payload", issues: parsed.error.format() },
        { status: 400 }
      );
    }

    const { sessionId, answers } = parsed.data;
    const { rawSum, norm0to100, avg } = computeScores(answers);

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      select: { id: true },
    });
    if (!session) {
      return NextResponse.json({ ok: false, error: "Session not found" }, { status: 404 });
    }

    const saved = await prisma.mindWandering.upsert({
      where: { sessionId },
      update: {
        answers,           // JSON
        rawScore: rawSum,
        norm0to100: norm0to100,
      },
      create: {
        sessionId,
        answers,           // JSON
        rawScore: rawSum,
        norm0to100: norm0to100,
      },
      select: {
        sessionId: true,
        answers: true,
        rawScore: true,
        norm0to100: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ ok: true, ...saved, avg }, { status: 201 });
  } catch {
    return NextResponse.json({ ok: false, error: "Internal error" }, { status: 500 });
  }
}

//get odczyt
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const sessionId = url.searchParams.get("sessionId") ?? "";
    if (!sessionId) {
      return NextResponse.json({ ok: false, error: "Missing sessionId" }, { status: 400 });
    }

    const row = await prisma.mindWandering.findUnique({
      where: { sessionId },
      select: {
        sessionId: true,
        answers: true,
        rawScore: true,
        norm0to100: true,
        updatedAt: true,
      },
    });

    if (!row) {
      return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, ...row }, { status: 200 });
  } catch {
    return NextResponse.json({ ok: false, error: "Internal error" }, { status: 500 });
  }
}
