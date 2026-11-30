import Link from "next/link";
import { ScoreBadge } from "@/components/ScoreBadge";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ScanForm } from "@/components/ScanForm";
import { SiteStatusPill } from "@/components/SiteStatusPill";
import { getCurrentUser } from "@/lib/auth/session";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  const user = await getCurrentUser();
  const recent = user
    ? await db.select().from(schema.sites).where(eq(schema.sites.ownerId, user.id)).orderBy(desc(schema.sites.lastScanAt)).limit(5)
    : [];
  const prefill = ((await searchParams).url ?? "").slice(0, 2048);

  return (
    <main className="wrap" style={{ paddingBottom: 80 }}>
      <section className="hero">
        <h1>Paste your website.<br />We fix its SEO and security.</h1>
        <p className="lead">We read the site, find everything missing, and apply the fixes ourselves. No code changes on your side.</p>
        <ScanForm initialUrl={prefill} />
      </section>

      <section className="block" aria-labelledby="how">
        <h2 id="how">How it works</h2>
        <ol className="steps">
          <li><div className="n">1</div><h3>We scan</h3><p>Every SEO and security gap on your site, found and listed in plain language.</p></li>
          <li><div className="n">2</div><h3>We fix</h3><p>Tags, schema, sitemap, headers and HTTPS are prepared for you.</p></li>
          <li><div className="n">3</div><h3>Connect once</h3><p>One DNS change and the fixes go live. We keep them up to date from then on.</p></li>
        </ol>
      </section>

      {recent.length > 0 && (
        <section className="block" aria-labelledby="recent">
          <h2 id="recent">Your recent sites</h2>
          <div className="panel table-wrap">
            <table className="data stack">
              <thead><tr><th>Site</th><th>SEO</th><th>Security</th><th>Status</th><th>Last scan</th></tr></thead>
              <tbody>
                {recent.map((s) => (
                  <tr key={s.id}>
                    <td className="stack-title"><Link href={`/sites/${s.id}`} className="mono" style={{ color: "var(--ink)" }}>{s.host}</Link></td>
                    <td data-label="SEO"><ScoreBadge value={s.seoScore} /></td>
                    <td data-label="Security"><ScoreBadge value={s.securityScore} /></td>
                    <td data-label="Status"><SiteStatusPill status={s.status} /></td>
                    <td data-label="Last scan" className="muted">{s.lastScanAt ? s.lastScanAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Scanning"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
