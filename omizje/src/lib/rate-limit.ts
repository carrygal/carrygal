import "server-only";
import { headers } from "next/headers";

type Bucket = { count: number; resetAt: number };
const store = new Map<string, Bucket>();
let lastSweep = Date.now();

/**
 * Fixed-window in-memory limiter. Suitable for a single-instance deployment
 * (the recommended Hetzner/Docker setup); swap for Redis if you scale horizontally.
 */
export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  if (now - lastSweep > 60_000) {
    for (const [k, b] of store) if (b.resetAt < now) store.delete(k);
    lastSweep = now;
  }
  const bucket = store.get(key);
  if (!bucket || bucket.resetAt < now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterMs: 0 };
  }
  bucket.count += 1;
  if (bucket.count > limit) return { ok: false, retryAfterMs: bucket.resetAt - now };
  return { ok: true, retryAfterMs: 0 };
}

export async function clientIp() {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

export async function limitByIp(action: string, limit: number, windowMs: number) {
  const ip = await clientIp();
  return rateLimit(`${action}:${ip}`, limit, windowMs);
}
