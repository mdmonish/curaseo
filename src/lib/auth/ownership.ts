import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Loads a site only if it belongs to this user. Callers answer 404 (not 403)
 * when this returns null, so other people's site IDs can't be probed.
 */
export async function getOwnedSite(siteId: string, userId: string) {
  const [site] = await db
    .select()
    .from(schema.sites)
    .where(and(eq(schema.sites.id, siteId), eq(schema.sites.ownerId, userId)))
    .limit(1);
  return site ?? null;
}

export async function getOwnedScan(scanId: string, userId: string) {
  const [row] = await db
    .select({ scan: schema.scans, site: schema.sites })
    .from(schema.scans)
    .innerJoin(schema.sites, eq(schema.sites.id, schema.scans.siteId))
    .where(and(eq(schema.scans.id, scanId), eq(schema.sites.ownerId, userId)))
    .limit(1);
  return row ?? null;
}
