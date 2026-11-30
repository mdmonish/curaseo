import Link from "next/link";
import { ScoreNumber } from "@/components/ScoreBadge";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Metadata } from "next";
import { db, schema } from "@/db";
import { SiteStatusPill } from "@/components/SiteStatusPill";
import { SiteTabs } from "@/components/SiteTabs";
import { SiteSetup } from "@/components/SiteSetup";
import { getCurrentUser } from "@/lib/auth/session";
import { getOwnedSite } from "@/lib/auth/ownership";
import { BUSINESS_TYPES } from "@/lib/scanner/profile";
import { VERIFY_META, VERIFY_FILE, verifyDnsName } from "@/lib/verify";

export const metadata: Metadata = { title: "Site", robots: { index: false } };

export default async function SitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/sites/${id}`)}`);
  const site = await getOwnedSite(id, user.id);
  if (!site) notFound();

  const [allSites, activity, fixes, scans] = await Promise.all([
    db.select({ id: schema.sites.id, host: schema.sites.host, status: schema.sites.status }).from(schema.sites).where(eq(schema.sites.ownerId, user.id)).orderBy(desc(schema.sites.lastScanAt)).limit(30),
    db.select().from(schema.activities).where(eq(schema.activities.siteId, id)).orderBy(desc(schema.activities.createdAt)).limit(200),
    db.select().from(schema.fixes).where(eq(schema.fixes.siteId, id)),
    db.select({ id: schema.scans.id, result: schema.scans.result, createdAt: schema.scans.createdAt, seo: schema.scans.seoScore, sec: schema.scans.securityScore })
      .from(schema.scans).where(and(eq(schema.scans.siteId, id), eq(schema.scans.status, "done"))).orderBy(desc(schema.scans.createdAt)).limit(20),
  ]);
  const latest = scans[0];
  const needs = latest?.result?.issues.filter((i) => !i.autoFix || i.ownerAction) ?? [];

  return (
    <div className="wrap">
      <div className="site-layout">
        <aside className="site-side" aria-label="Your sites">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 17 }}>Your sites</h2>
            <Link href="/" style={{ fontWeight: 600, fontSize: 15 }}>Add site</Link>
          </div>
          <ul className="site-list">
            {allSites.map((s) => (
              <li key={s.id}>
                <Link href={`/sites/${s.id}`} aria-current={s.id === id ? "page" : undefined}>
                  <span className="mono" style={{ fontSize: 14 }}>{s.host}</span>
                </Link>
              </li>
            ))}
          </ul>
        </aside>

        <main className="site-main">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 20, flexWrap: "wrap" }}>
            <div>
              <h1 className="mono" style={{ margin: 0, fontSize: 34, fontWeight: 500, wordBreak: "break-all" }}>{site.host}</h1>
              <p className="muted" style={{ margin: "6px 0 0", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <SiteStatusPill status={site.status} /> First scanned {site.createdAt.toLocaleDateString("en-IN", { dateStyle: "medium" })}
              </p>
            </div>
            {latest && <Link href={`/scans/${latest.id}`} className="btn btn-primary">Latest report</Link>}
          </div>

          <section className="scores" aria-label="Current state" style={{ marginTop: 28 }}>
            <div className="panel score"><div className="label">SEO score</div><ScoreNumber value={site.seoScore} /></div>
            <div className="panel score"><div className="label">Security score</div><ScoreNumber value={site.securityScore} /></div>
            <div className="panel score"><div className="label">Fixes prepared</div><div className="value" style={{ color: "var(--blue)" }}>{fixes.length}</div></div>
            <div className="panel score"><div className="label">Waiting on you</div><div className="value" style={{ color: "var(--orange)" }}>{needs.length}</div></div>
          </section>

          <SiteSetup
            siteId={site.id}
            host={site.host}
            profile={site.profile ?? latest?.result?.profile ?? null}
            profileConfirmed={!!site.profileConfirmedAt}
            businessTypes={BUSINESS_TYPES}
            verified={site.verifiedAt ? { at: site.verifiedAt.toISOString(), method: site.verifyMethod } : null}
            verify={{ token: site.verifyToken, meta: VERIFY_META, file: VERIFY_FILE, dnsName: verifyDnsName(site.host) }}
            hasScan={!!latest}
          />

          <SiteTabs
            activity={activity.map((a) => ({ id: a.id, kind: a.kind, message: a.message, actor: a.actor, at: a.createdAt.toISOString() }))}
            fixes={fixes.map((f) => ({ id: f.id, summary: f.fix.summary, preview: f.fix.preview, path: f.path, issueId: f.issueId, active: f.active }))}
            needs={needs.map((i) => ({ id: i.id, title: i.title, action: i.ownerAction ?? i.detail, severity: i.severity }))}
            history={scans.map((s) => ({ id: s.id, at: s.createdAt.toISOString(), seo: s.seo, sec: s.sec }))}
          />
        </main>
      </div>
    </div>
  );
}
