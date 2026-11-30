import "server-only";
import { createHmac } from "node:crypto";
import { env } from "@/env";

/**
 * Blocks cross-site request forgery on state-changing endpoints: the browser
 * always sends Origin on cross-origin POSTs, so we require it to match us.
 */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(env.APP_ORIGIN).origin;
  } catch {
    return false;
  }
}

/**
 * Client IP for rate limiting. Only trust X-Forwarded-For when you deploy
 * behind a proxy you control (Vercel, Cloudflare, your own load balancer).
 */
export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  return xff?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

/** Keyed hash so the activity log never stores raw IP addresses. */
export function hashIp(ip: string): string {
  return createHmac("sha256", env.IP_HASH_SECRET).update(ip).digest("hex").slice(0, 32);
}
