//src/app/api/health/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// Prosty endpoint czy serwer i baza działają
export async function GET() {
  try {
    // Minimalne zapytanie (dla SQLite i Postgresa)
    await prisma.$queryRawUnsafe("SELECT 1");
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("❌ /api/health error:", e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
