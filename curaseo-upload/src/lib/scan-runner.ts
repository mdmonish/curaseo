import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { env } from "@/env";
import { crawlSite } from "@/lib/scanner/crawl";
import { analyze } from "@/lib/scanner/analyze";
import { BlockedTargetError } from "@/lib/security/safe-fetch";
import type { Fix } from "@/lib/fixes/types";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Replaces the generated fixes for a site. Fixes the owner edited are kept,
 * and a new fix for the same spot never overwrites them.
 */
export async function saveFixes(tx: Tx, siteId: string, scanId: string, fixes: Fix[]): Promise<number> {
  const existing = await tx.select().from(schema.fixes).where(eq(schema.fixes.siteId, siteId));
  const lockedKeys = new Set(existing.filter((f) => f.lockedByOwner).map((f) => `${f.issueId}|${f.path}|${f.fix.kind}`));
  await tx.delete(schema.fixes).where(and(eq(schema.fixes.siteId, siteId), eq(schema.fixes.lockedByOwner, false)));
  const rows = fixes
    .filter((f) => !lockedKeys.has(`${f.issueId}|${f.path}|${f.kind}`))
    .map((f) => ({ siteId, scanId, issueId: f.issueId, path: f.path, fix: f }));
  if (rows.length) await tx.insert(schema.fixes).values(rows);
  return rows.length;
}

/**
 * Runs one scan end to end and records everything.
 *
 * Milestone 1 runs this in the web process after the response is sent
 * (next/server `after`). For production scale, move the same function into a
 * BullMQ worker: the API only enqueues, and the worker calls runScan(scanId).
 */
export async function runScan(scanId: string): Promise<void> {
  const started = Date.now();
  const [scan] = await db.select().from(schema.scans).where(eq(schema.scans.id, scanId)).limit(1);
  if (!scan) return;
  const [site] = await db.select().from(schema.sites).where(eq(schema.sites.id, scan.siteId)).limit(1);
  if (!site) return;

  const setStep = async (step: number) => {
    await db.update(schema.scans).set({ status: "running", step }).where(eq(schema.scans.id, scanId));
  };

  try {
    const facts = await crawlSite(new URL(site.url), {
      maxPages: env.SCAN_MAX_PAGES,
      allowPrivate: env.ALLOW_PRIVATE_TARGETS,
      pageSpeedKey: env.PAGESPEED_API_KEY || undefined,
      onStep: setStep,
    });
    await setStep(6);
    const result = analyze(facts, site.profile);
    const autoCount = result.issues.filter((i) => i.autoFix).length;

    await db.transaction(async (tx) => {
      await tx.update(schema.scans).set({
        status: "done",
        step: 6,
        result,
        facts,
        seoScore: result.scores.seo,
        securityScore: result.scores.security,
        durationMs: Date.now() - started,
        finishedAt: new Date(),
      }).where(eq(schema.scans.id, scanId));

      const saved = await saveFixes(tx, site.id, scanId, result.fixes);

      await tx.update(schema.sites).set({
        seoScore: result.scores.seo,
        securityScore: result.scores.security,
        lastScanAt: new Date(),
        status: site.status === "scanned" ? "fixes_ready" : site.status,
      }).where(eq(schema.sites.id, site.id));

      await tx.insert(schema.activities).values([
        { siteId: site.id, scanId, kind: "scan", message: `Scan finished: ${result.issues.length} issues found, SEO ${result.scores.seo}, security ${result.scores.security}`, meta: { pages: facts.pages.length } },
        { siteId: site.id, scanId, kind: "fix", message: `${saved} fixes prepared for ${autoCount} issues` },
        ...result.issues
          .filter((i) => i.severity === "critical")
          .map((i) => ({ siteId: site.id, scanId, kind: "alert" as const, message: `Critical: ${i.title}` })),
      ]);
    });
  } catch (e) {
    const message =
      e instanceof BlockedTargetError
        ? "This address points to a private or blocked location and can't be scanned."
        : e instanceof Error && /fetch failed|ENOTFOUND|EAI_AGAIN/.test(e.message + String((e as { cause?: unknown }).cause ?? ""))
          ? "We couldn't reach this website. Check the address and that the site is online."
          : e instanceof Error && e.name === "TimeoutError"
            ? "The website took too long to respond."
            : e instanceof Error && e.message.startsWith("The site") || e instanceof Error && e.message.startsWith("That address")
              ? e.message
              : "The scan failed unexpectedly. Try again in a few minutes.";
    console.error("scan failed", scanId, e);
    await db.update(schema.scans).set({ status: "failed", error: message, durationMs: Date.now() - started, finishedAt: new Date() }).where(eq(schema.scans.id, scanId));
    await db.insert(schema.activities).values({ siteId: site.id, scanId, kind: "scan", message: `Scan failed: ${message}` });
  }
}
