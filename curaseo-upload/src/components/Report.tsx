"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import CodeBlock from "./CodeBlock";
import { ScoreNumber, scoreBand } from "./ScoreBadge";
import type { Issue, ScanResult } from "@/lib/scanner/types";

type Filter = "all" | "seo" | "security" | "needs";
const SEV_LABEL = { critical: "Critical", high: "High", medium: "Medium", low: "Low" } as const;

export function Report({ host, siteId, scannedAt, result }: { host: string; siteId: string; scannedAt: string; result: ScanResult }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(result.issues[0]?.id ?? null);

  const auto = result.issues.filter((i) => i.autoFix);
  const needs = result.issues.filter((i) => !i.autoFix || i.ownerAction);
  const criticalNeeds = needs.filter((i) => i.severity === "critical").length;
  const counts: Record<Filter, number> = {
    all: result.issues.length,
    seo: result.issues.filter((i) => i.category === "seo").length,
    security: result.issues.filter((i) => i.category === "security").length,
    needs: needs.length,
  };
  const shown = useMemo(
    () => result.issues.filter((i) => filter === "all" || (filter === "needs" ? !i.autoFix || !!i.ownerAction : i.category === filter)),
    [filter, result.issues],
  );
  const when = new Date(scannedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

  return (
    <main className="wrap" style={{ paddingBottom: 96 }}>
      <section className="report-head">
        <div style={{ flex: "1 1 520px", minWidth: 0 }}>
          <p className="muted" style={{ margin: 0, fontWeight: 600 }}>
            Report for <span className="mono" style={{ color: "var(--ink)" }}>{host}</span>, scanned {when}, {result.facts.pageCount} pages read
          </p>
          {result.issues.length === 0 ? (
            <h1>No issues found.<br />This site is in great shape.</h1>
          ) : (
            <h1>
              {result.issues.length} issue{result.issues.length === 1 ? "" : "s"} found.<br />
              We fix {auto.length} of them for you.
            </h1>
          )}
          {needs.length > 0 && (
            <p className="muted" style={{ fontSize: 19, margin: "16px 0 0", maxWidth: 600 }}>
              {needs.length} need{needs.length === 1 ? "s" : ""} something from you. Each one below says exactly what to do.
            </p>
          )}
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Link href={`/sites/${siteId}`} className="btn btn-outline">Site history</Link>
          <button type="button" className="btn btn-primary" disabled title="Arrives in milestone 3: the edge layer">
            Apply fixes and go live
          </button>
        </div>
      </section>

      <section className="scores" aria-label="Scores">
        <Score label="SEO score" value={result.scores.seo} />
        <Score label="Security score" value={result.scores.security} />
        <div className="panel score">
          <div className="label">We fix automatically</div>
          <div className="value" style={{ color: "var(--blue)" }}>{auto.length}</div>
          <div className="muted" style={{ fontSize: 15 }}>{result.fixes.length} changes prepared</div>
        </div>
        <div className="panel score">
          <div className="label">Needs you</div>
          <div className="value" style={{ color: "var(--orange)" }}>{needs.length}</div>
          <div className="muted" style={{ fontSize: 15 }}>{criticalNeeds ? `${criticalNeeds} critical, do ${criticalNeeds === 1 ? "it" : "them"} first` : "None critical"}</div>
        </div>
      </section>

      {result.issues.length > 0 && (
        <section aria-labelledby="issues-h" style={{ marginTop: 48 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
            <h2 id="issues-h" style={{ margin: 0, fontSize: 26, fontWeight: 800 }}>What&apos;s missing</h2>
            <div className="filters" role="group" aria-label="Filter issues">
              {(["all", "seo", "security", "needs"] as Filter[]).map((f) => (
                <button key={f} type="button" className="filter" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                  {{ all: "All", seo: "SEO", security: "Security", needs: "Needs you" }[f]} ({counts[f]})
                </button>
              ))}
            </div>
          </div>
          <ul className="issues panel">
            {shown.map((issue) => (
              <IssueRow key={issue.id} issue={issue} result={result} open={open === issue.id} onToggle={() => setOpen(open === issue.id ? null : issue.id)} />
            ))}
          </ul>
        </section>
      )}

      {result.passed.length > 0 && (
        <section className="passed" aria-labelledby="passed-h">
          <h2 id="passed-h" style={{ margin: 0, fontSize: 18 }}>{result.passed.length} checks already passed</h2>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            {result.passed.slice(0, 6).map((p) => p.title).join(", ")}
            {result.passed.length > 6 ? `, and ${result.passed.length - 6} more` : ""}. We leave these untouched.
          </p>
        </section>
      )}
    </main>
  );
}

function Score({ label, value }: { label: string; value: number }) {
  return (
    <div className="panel score">
      <div className="label">{label}</div>
      <ScoreNumber value={value} />
      <div className="meter"><div className={`meter-${scoreBand(value)}`} style={{ width: `${value}%` }} /></div>
    </div>
  );
}

function IssueRow({ issue, result, open, onToggle }: { issue: Issue; result: ScanResult; open: boolean; onToggle: () => void }) {
  const fixes = result.fixes.filter((f) => f.issueId === issue.id);
  const status = issue.autoFix && issue.ownerAction ? "We block it, you act" : issue.autoFix ? "We fix this" : "Needs you";
  const panelId = `issue-${issue.id.replace(/\W/g, "-")}`;
  const affected = issue.affected.filter((a) => a !== "*");
  return (
    <li>
      <button type="button" className="issue-btn" aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        <span className={`sev sev-${issue.severity}`}>{SEV_LABEL[issue.severity]}</span>
        <span className="issue-main">
          <span className="issue-title">{issue.title}</span>
          <span className="issue-found">{issue.category === "seo" ? "SEO" : "Security"} · {issue.found}</span>
        </span>
        <span className={`status ${issue.autoFix ? "status-auto" : "status-you"}`}>{status}</span>
        <svg className="chev" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#4A5763" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="m5 8 5 5 5-5" />
        </svg>
      </button>
      {open && (
        <div className="issue-body" id={panelId}>
          <p>{issue.detail}</p>
          {issue.ownerAction && <p className="owner-action"><strong>What you need to do: </strong>{issue.ownerAction}</p>}
          {affected.length > 0 && (
            <p className="muted" style={{ fontSize: 15 }}>
              Pages: <span className="mono">{affected.slice(0, 8).join("  ")}</span>{affected.length > 8 ? ` and ${affected.length - 8} more` : ""}
            </p>
          )}
          {fixes.length > 0 && (
            <>
              <p style={{ fontWeight: 700 }}>What we apply ({fixes.length} change{fixes.length === 1 ? "" : "s"})</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
                {fixes.slice(0, 4).map((f, i) => (
                  <div key={`${f.path}-${i}`} style={{ minWidth: 0 }}>
                    <div className="muted mono" style={{ fontSize: 13, marginBottom: 6 }}>{f.path === "*" ? "All pages" : f.path}</div>
                    <CodeBlock code={f.preview} fontSize={13} />
                  </div>
                ))}
              </div>
              {fixes.length > 4 && <p className="muted" style={{ fontSize: 15 }}>And {fixes.length - 4} more, listed on the site page.</p>}
            </>
          )}
        </div>
      )}
    </li>
  );
}
