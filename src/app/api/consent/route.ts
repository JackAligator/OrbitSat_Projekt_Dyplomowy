// mct-app/src/app/api/consent/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import type { Prisma } from "@prisma/client";

const Body = z.object({
  sessionId: z.string().min(1),
  consentGiven: z.boolean(),
  age: z.coerce.number().int().min(20).max(40).optional(),
});

function json(data: any, status = 200) {
  return NextResponse.json(data, { status });
}

export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return json(
      { ok: false, error: "Invalid payload", issues: parsed.error.format() },
      400
    );
  }

  const { sessionId, consentGiven, age } = parsed.data;

  // 1) Sprawdzenie
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { id: true, participantId: true },
  });
  if (!session) {
    return json({ ok: false, error: "Session not found" }, 404);
  }

  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    if (age !== undefined) {
      await tx.participant.update({
        where: { id: session.participantId },
        data: { age },
      });
    }
    await tx.session.update({
      where: { id: sessionId },
      data: { consentGiven },
    });
  });

  return json({ ok: true, sessionId });
}
