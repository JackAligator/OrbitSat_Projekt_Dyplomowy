// src/app/api/sessions/route.ts
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { z } from "zod";

// CORS spójny z innymi route’ami 
const CORS = {
  "Access-Control-Allow-Origin": process.env.ALLOWED_ORIGIN ?? "*",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-idempotency-key",
};
function withCors(res: NextResponse) {
  Object.entries(CORS).forEach(([k, v]) => res.headers.set(k, v as string));
  return res;
}
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}

const Body = z.object({
  anonTag: z.string().min(3).optional(),
  restartFromSessionId: z.string().min(1).optional(),
  protocol: z.string().min(1).default("MCT_v1"),
  age: z.coerce.number().int().min(20).max(40).optional(), // koercja z inputu
}).superRefine((val, ctx) => {
  const hasAnonTag = typeof val.anonTag === "string" && val.anonTag.length >= 3;
  const hasRestart = typeof val.restartFromSessionId === "string" && val.restartFromSessionId.length >= 1;
  if (!hasAnonTag && !hasRestart) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["anonTag"],
      message: "anonTag or restartFromSessionId is required",
    });
  }
  if (hasAnonTag && hasRestart) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["restartFromSessionId"],
      message: "Provide only one of anonTag or restartFromSessionId",
    });
  }
});

export async function POST(req: Request) {
  try {
    const raw = await req.json().catch(() => ({}));
    const parsed = Body.safeParse(raw);
    if (!parsed.success) {
      return withCors(
        NextResponse.json(
          { error: "Invalid payload", issues: parsed.error.format() },
          { status: 400 }
        )
      );
    }
    const { anonTag, restartFromSessionId, protocol, age } = parsed.data;

    if (restartFromSessionId) {
      const base = await prisma.session.findUnique({
        where: { id: restartFromSessionId },
        select: { participantId: true },
      });
      if (!base) {
        return withCors(NextResponse.json({ error: "Session not found" }, { status: 404 }));
      }

      const session = await prisma.session.create({
        data: { participantId: base.participantId, consentGiven: false, protocol },
        select: { id: true },
      });

      return withCors(NextResponse.json({ sessionId: session.id }, { status: 200 }));
    }

    if (!anonTag) {
      return withCors(NextResponse.json({ error: "Invalid payload" }, { status: 400 }));
    }

    // 1) Uczestnik (idempotentnie po anonTag)
    const participant = await prisma.participant.upsert({
      where: { anonTag },
      update: { ...(typeof age === "number" ? { age } : {}) },
      create: { anonTag, ...(typeof age === "number" ? { age } : {}) },
      select: { id: true },
    });

    // 2) Ostatnia świeża, niezatwierdzona sesja (5 min)
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
    const existing = await prisma.session.findFirst({
      where: {
        participantId: participant.id,
        consentGiven: false,
        createdAt: { gte: fiveMinAgo },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    if (existing) {
      return withCors(NextResponse.json({ sessionId: existing.id }, { status: 200 }));
    }

    // 3) Utwórz nową sesję
    const session = await prisma.session.create({
      data: { participantId: participant.id, consentGiven: false, protocol },
      select: { id: true },
    });

    return withCors(NextResponse.json({ sessionId: session.id }, { status: 200 }));
  } catch {
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }));
  }
}
