import Link from "next/link";
import { ScoreBadge } from "@/components/ScoreBadge";
import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import type { Metadata } from "next";
import { db, schema } from "@/db";
import { SiteStatusPill } from "@/components/SiteStatusPill";

export const metadata: Metadata = { title: "My sites" };

export default async function SitesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/sites");
  const sites = await db.select().from(schema.sites).where(eq(schema.sites.ownerId, user.id)).orderBy(desc(schema.sites.createdAt)).limit(100);
  return (
    <main className="wrap" style={{ padding: "48px 32px 96px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: 36 }}>My sites</h1>
        <Link href="/" className="btn btn-primary">Scan a new site</Link>
      </div>
      {sites.length === 0 ? (
        <p className="panel empty" style={{ marginTop: 24 }}>No sites yet. <Link href="/">Scan your first website</Link> to see it here.</p>
      ) : (
        <div className="panel table-wrap" style={{ marginTop: 24 }}>
          <table className="data stack">
            <thead><tr><th>Site</th><th>SEO</th><th>Security</th><th>Status</th><th>Last scan</th></tr></thead>
            <tbody>
              {sites.map((s) => (
                <tr key={s.id}>
                  <td className="stack-title"><Link href={`/sites/${s.id}`} className="mono" style={{ color: "var(--ink)" }}>{s.host}</Link></td>
                  <td data-label="SEO"><ScoreBadge value={s.seoScore} /></td>
                  <td data-label="Security"><ScoreBadge value={s.securityScore} /></td>
                  <td data-label="Status"><SiteStatusPill status={s.status} /></td>
                  <td data-label="Last scan" className="muted">{s.lastScanAt ? s.lastScanAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Not finished"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
