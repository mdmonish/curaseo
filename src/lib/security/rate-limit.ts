/**
 * Sliding-window rate limiter.
 *
 * This in-memory store is correct for a single server process. When you run
 * more than one instance, swap the store for Redis (e.g. Upstash) behind the
 * same interface so limits are shared across instances.
 */
export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSec: number;
}

const hits = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
  const windowStart = now - windowMs;
  const list = (hits.get(key) ?? []).filter((t) => t > windowStart);
  if (list.length >= limit) {
    hits.set(key, list);
    const oldest = list[0] ?? now;
    return { ok: false, remaining: 0, retryAfterSec: Math.ceil((oldest + windowMs - now) / 1000) };
  }
  list.push(now);
  hits.set(key, list);
  // Opportunistic cleanup so the map cannot grow without bound.
  if (hits.size > 10_000) {
    for (const [k, v] of hits) if ((v[v.length - 1] ?? 0) < windowStart) hits.delete(k);
  }
  return { ok: true, remaining: limit - list.length, retryAfterSec: 0 };
}
