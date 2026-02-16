// src/lib/rateLimit.ts

/**
  Bardzo prosty limiter in-memory (per instancja).
  Chroni przed przypadkowym floodem z przeglądarki (np. pętle, spam refresh).
  W produkcji serverless (Vercel) działa niezależnie dla każdej instancji,
  ale i tak wystarcza do ochrony danych badania.
 */

export const RATE_LIMIT_ENABLED =
  (process.env.RATE_LIMIT_ENABLED ?? "0") === "1";

const BUCKET = new Map<
  string,
  { count: number; resetAt: number }
>();

const envWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? 15_000); // 15s
const envMax = Number(process.env.RATE_LIMIT_MAX ?? 30);                // 30 żądań / okno

export type RateLimitOpts = {
  windowMs?: number; // długość okna czasowego
  max?: number;      // maksymalna liczba żądań
  keyExtra?: string; // np. "mct-trials:sessionId"
};

function clientIpFromHeaders(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]?.trim() || "local";
  const xr = req.headers.get("x-real-ip");
  if (xr) return xr;
  return "local";
}

/**
  Prosty limiter. Jeśli RATE_LIMIT_ENABLED=0 → zwraca zawsze {ok:true}.
 */
export function rateLimit(req: Request, opts: RateLimitOpts = {}) {
  if (!RATE_LIMIT_ENABLED) {
    return { ok: true, remaining: 9999, resetInMs: 0 };
  }

  const windowMs = Number.isFinite(opts.windowMs!) ? (opts.windowMs as number) : envWindowMs;
  const max = Number.isFinite(opts.max!) ? (opts.max as number) : envMax;

  const ip = clientIpFromHeaders(req);
  const path = new URL(req.url).pathname;
  const key = `${ip}:${opts.keyExtra ?? path}`;

  const now = Date.now();
  const slot = BUCKET.get(key);

  if (!slot || now >= slot.resetAt) {
    BUCKET.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: max - 1, resetInMs: windowMs };
  }

  if (slot.count >= max) {
    const retryAfterMs = Math.max(0, slot.resetAt - now);
    return { ok: false, retryAfterMs, resetInMs: retryAfterMs, remaining: 0 };
  }

  slot.count += 1;
  BUCKET.set(key, slot);
  return { ok: true, remaining: Math.max(0, max - slot.count), resetInMs: Math.max(0, slot.resetAt - now) };
}