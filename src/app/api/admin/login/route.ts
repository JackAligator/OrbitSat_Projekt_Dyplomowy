// src/app/api/admin/login/route.ts
import { NextResponse } from "next/server";
import {
  createAdminToken,
  getAdminSessionTtlSeconds,
  isAdminConfigured,
  verifyAdminPassword,
} from "@/lib/adminAuth";

const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN;
const CORS = {
  "Access-Control-Allow-Methods": "POST,DELETE,OPTIONS,HEAD",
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
export async function HEAD() {
  return withCors(new NextResponse(null, { status: 204 }));
}

export async function POST(req: Request) {
  const { password } = await req.json().catch(() => ({ password: "" }));
  if (!isAdminConfigured()) {
    return withCors(NextResponse.json({ ok: false, error: "ADMIN_PASSWORD not set" }, { status: 500 }));
  }

  const ok = verifyAdminPassword(typeof password === "string" ? password : "");
  if (!ok) return withCors(NextResponse.json({ ok: false, error: "Invalid password" }, { status: 401 }));

  const token = createAdminToken();
  const maxAge = getAdminSessionTtlSeconds();
  const res = NextResponse.json({ ok: true });

  res.headers.append(
    "Set-Cookie",
    `admin_auth=${token}; Path=/; HttpOnly; Max-Age=${maxAge}; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`
  );
  return withCors(res);
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.headers.append("Set-Cookie", "admin_auth=; Path=/; HttpOnly; Max-Age=0; SameSite=Lax");
  res.headers.append("Set-Cookie", "admin_auth=; Path=/admin; HttpOnly; Max-Age=0; SameSite=Lax");
  return withCors(res);
}
