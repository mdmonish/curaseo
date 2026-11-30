import { NextResponse, after } from "next/server";
import { z } from "zod";
import { and, eq, gt, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { env } from "@/env";
import { normalizeInputUrl, siteKey, InvalidUrlError } from "@/lib/url";
import { assertAllowedUrl, BlockedTargetError } from "@/lib/security/safe-fetch";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIp, hashIp, isSameOrigin } from "@/lib/security/request";
import { runScan } from "@/lib/scan-runner";
import { getCurrentUser } from "@/lib/auth/session";
import { newVerifyToken } from "@/lib/verify";

const Body = z.object({ url: z.string().min(1).max(2048) }).strict();

export async function POST(req: Request) {
  if (!isSameOrigin(req)) {
    return NextResponse.json({ error: "Request blocked." }, { status: 403 });
  }
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "Send JSON." }, { status: 415 });
  }

  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Log in to scan a website.", login: true }, { status: 401 });

  const ip = clientIp(req);
  const limit = rateLimit(`scan:${user.id}`, env.SCANS_PER_MINUTE_PER_IP, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: `Too many scans. Try again in ${limit.retryAfterSec} seconds.` },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a website address." }, { status: 400 });

  let url: URL;
  try {
    url = normalizeInputUrl(parsed.data.url);
    assertAllowedUrl(url, env.ALLOW_PRIVATE_TARGETS);
  } catch (e) {
    if (e instanceof InvalidUrlError) return NextResponse.json({ error: e.message }, { status: 400 });
    if (e instanceof BlockedTargetError) return NextResponse.json({ error: "This address can't be scanned." }, { status: 400 });
    throw e;
  }

  const host = siteKey(url);
  const [site] = await db
    .insert(schema.sites)
    .values({ ownerId: user.id, host, url: url.toString(), verifyToken: newVerifyToken() })
    .onConflictDoUpdate({ target: [schema.sites.ownerId, schema.sites.host], set: { url: url.toString() } })
    .returning();
  if (!site) throw new Error("Could not save site");

  // One scan at a time per site: return the running one instead of starting another.
  const [running] = await db
    .select({ id: schema.scans.id })
    .from(schema.scans)
    .where(and(
      eq(schema.scans.siteId, site.id),
      inArray(schema.scans.status, ["queued", "running"]),
      gt(schema.scans.createdAt, new Date(Date.now() - 5 * 60_000)),
    ))
    .limit(1);
  if (running) return NextResponse.json({ scanId: running.id, siteId: site.id }, { status: 200 });

  const [scan] = await db.insert(schema.scans).values({ siteId: site.id }).returning({ id: schema.scans.id });
  if (!scan) throw new Error("Could not create scan");
  await db.insert(schema.activities).values({
    siteId: site.id, scanId: scan.id, kind: "scan", message: `Scan requested for ${url.toString()}`,
    actor: user.name, ipHash: hashIp(ip),
  });

  after(() => runScan(scan.id));
  return NextResponse.json({ scanId: scan.id, siteId: site.id }, { status: 202 });
}
