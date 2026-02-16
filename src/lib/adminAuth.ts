import { createHash, createHmac, timingSafeEqual } from "crypto";

type AdminTokenPayload = {
  v: 1;
  iat: number;
  exp: number;
};

const DEFAULT_SESSION_TTL_SECONDS = 12 * 60 * 60; // 12h
const MAX_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // 30d

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function hashToFixedLength(input: string): Buffer {
  return createHash("sha256").update(input).digest();
}

function safeEqualString(a: string, b: string): boolean {
  const ah = hashToFixedLength(a);
  const bh = hashToFixedLength(b);
  return timingSafeEqual(ah, bh);
}

function getSigningSecret(): string {
  const custom = process.env.ADMIN_SESSION_SECRET?.trim() ?? "";
  return custom || getAdminPassword();
}

function sign(message: string): string {
  return createHmac("sha256", getSigningSecret()).update(message).digest("base64url");
}

export function getAdminPassword(): string {
  return process.env.ADMIN_PASSWORD ?? "";
}

export function isAdminConfigured(): boolean {
  return getAdminPassword().length > 0;
}

export function getAdminSessionTtlSeconds(): number {
  const raw = Number(process.env.ADMIN_SESSION_TTL_SECONDS ?? DEFAULT_SESSION_TTL_SECONDS);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_SESSION_TTL_SECONDS;
  return Math.min(MAX_SESSION_TTL_SECONDS, Math.floor(raw));
}

export function verifyAdminPassword(candidate: string): boolean {
  const real = getAdminPassword();
  if (!real || typeof candidate !== "string") return false;
  return safeEqualString(candidate, real);
}

export function createAdminToken(now = nowSeconds()): string {
  if (!isAdminConfigured()) {
    throw new Error("ADMIN_PASSWORD not set");
  }

  const payload: AdminTokenPayload = {
    v: 1,
    iat: now,
    exp: now + getAdminSessionTtlSeconds(),
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = sign(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

export function verifyAdminToken(token: string, now = nowSeconds()): boolean {
  if (!token) return false;

  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return false;

  const expectedSignature = sign(encodedPayload);
  const signatureBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expectedSignature, "utf8");
  if (signatureBuf.length !== expectedBuf.length) return false;
  if (!timingSafeEqual(signatureBuf, expectedBuf)) return false;

  let payload: AdminTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as AdminTokenPayload;
  } catch {
    return false;
  }

  if (payload?.v !== 1) return false;
  if (!Number.isInteger(payload.iat) || !Number.isInteger(payload.exp)) return false;
  if (payload.iat > now + 60) return false;
  if (payload.exp <= now) return false;

  return true;
}
