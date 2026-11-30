import "server-only";
import { NextResponse } from "next/server";
import { isSameOrigin } from "@/lib/security/request";

export const json = (body: unknown, status = 200, headers?: Record<string, string>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** Common checks for every state-changing request. Returns an error response or null. */
export function guardMutation(req: Request): NextResponse | null {
  if (!isSameOrigin(req)) return json({ error: "Request blocked." }, 403);
  if (!req.headers.get("content-type")?.includes("application/json")) return json({ error: "Send JSON." }, 415);
  return null;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
