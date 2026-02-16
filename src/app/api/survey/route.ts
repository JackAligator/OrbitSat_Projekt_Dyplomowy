import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

type Answers = Record<string, number>;

type SurveyBody = {
  sessionId?: string;
  answers?: unknown;
  score?: number | null;
  rawScore?: number | null;
  norm0to100?: number | null;
};

function isAnswers(x: unknown): x is Answers {
  if (!x || typeof x !== "object") return false;
  const values = Object.values(x as Record<string, unknown>);
  if (values.length === 0) return false;
  return values.every(
    (v) =>
      typeof v === "number" &&
      Number.isFinite(v) &&
      Number.isInteger(v) &&
      v >= 1 &&
      v <= 6
  );
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as SurveyBody;

    if (!body.sessionId) {
      return json({ ok: false, error: "Missing sessionId" }, 400);
    }
    if (typeof body.answers === "undefined") {
      return json({ ok: false, error: "Missing answers" }, 400);
    }
    if (!isAnswers(body.answers)) {
      return json({ ok: false, error: "Invalid answers shape" }, 400);
    }

    const session = await prisma.session.findUnique({
      where: { id: body.sessionId },
      select: { id: true },
    });
    if (!session) {
      return json({ ok: false, error: "Unknown sessionId" }, 404);
    }

    let rawScore: number | null =
      typeof body.rawScore === "number"
        ? Math.round(body.rawScore)
        : typeof body.score === "number"
        ? Math.round(body.score)
        : null;

    if (rawScore === null) {
      const vals = Object.values(body.answers);
      rawScore = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0)) : null;
    }

    let norm0to100: number | null =
      typeof body.norm0to100 === "number" ? body.norm0to100 : null;

    if (norm0to100 === null && typeof rawScore === "number") {
      const itemCount = Object.keys(body.answers).length;
      const min = itemCount * 1;
      const max = itemCount * 6;
      const clamped = Math.max(min, Math.min(max, rawScore));
      norm0to100 = ((clamped - min) / (max - min)) * 100;
    }

    const updateData: {
      answers?: Answers;
      rawScore?: number;
      norm0to100?: number;
    } = {
      answers: body.answers,
      ...(typeof rawScore === "number" ? { rawScore } : {}),
      ...(typeof norm0to100 === "number" ? { norm0to100 } : {}),
    };

    const createData: {
      sessionId: string;
      answers: Answers;
      rawScore: number;
      norm0to100: number;
    } = {
      sessionId: body.sessionId,
      answers: body.answers,
      rawScore: typeof rawScore === "number" ? rawScore : 0,
      norm0to100: typeof norm0to100 === "number" ? norm0to100 : 0,
    };

    const saved = await prisma.mindWandering.upsert({
      where: { sessionId: body.sessionId },
      update: updateData,
      create: createData,
      select: { id: true, sessionId: true, rawScore: true, norm0to100: true, updatedAt: true },
    });

    return json({ ok: true, saved }, 201);
  } catch (err) {
    console.error("Error in /api/survey:", err);
    return json({ ok: false, error: "Internal server error" }, 500);
  }
}
