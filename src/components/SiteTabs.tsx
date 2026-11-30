"use client";

import { useState } from "react";
import Link from "next/link";
import CodeBlock from "./CodeBlock";
import { ScoreBadge } from "./ScoreBadge";

interface Props {
  activity: { id: string; kind: "scan" | "fix" | "alert" | "account"; message: string; actor: string; at: string }[];
  fixes: { id: string; summary: string; preview: string; path: string; issueId: string; active: boolean }[];
  needs: { id: string; title: string; action: string; severity: string }[];
  history: { id: string; at: string; seo: number | null; sec: number | null }[];
}

const TAG: Record<string, string> = {
  scan: "pill-grey",
  fix: "pill-blue",
  alert: "pill-orange",
  account: "pill-grey",
};
const fmt = (iso: string) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

export function SiteTabs({ activity, fixes, needs, history }: Props) {
  const [tab, setTab] = useState<"activity" | "fixes" | "needs" | "scans">("activity");
  const tabs = [
    ["activity", "Activity"],
    ["fixes", `Prepared fixes (${fixes.length})`],
    ["needs", `Waiting on you (${needs.length})`],
    ["scans", `Scans (${history.length})`],
  ] as const;

  return (
    <>
      <div className="tabs" role="tablist" aria-label="Site sections">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} className="tab" onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      <section className="panel" style={{ marginTop: 20 }} role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "activity" &&
          (activity.length ? (
            <ol className="rows">
              {activity.map((a) => (
                <li key={a.id}>
                  <div className="muted" style={{ flex: "0 0 150px", fontSize: 14 }}>{fmt(a.at)}</div>
                  <div style={{ flex: "1 1 360px", minWidth: 0 }}>
                    <span className={`tag pill ${TAG[a.kind]}`} style={{ marginRight: 10 }}>{a.kind[0]!.toUpperCase() + a.kind.slice(1)}</span>
                    <span style={{ fontWeight: 600 }}>{a.message}</span>
                    <div className="muted" style={{ fontSize: 14 }}>{a.actor === "system" ? "Automatic" : a.actor === "visitor" ? "Requested from the website" : a.actor}</div>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="empty">No activity yet.</p>)}

        {tab === "fixes" &&
          (fixes.length ? (
            <>
              <p className="muted" style={{ margin: 0, padding: "16px 22px", borderBottom: "1px solid var(--line-soft)" }}>
                These go live when you connect your domain (coming in milestone 3). Your website itself is never changed.
              </p>
              <ul className="rows">
                {fixes.map((f) => (
                  <li key={f.id} style={{ flexDirection: "column", gap: 8 }}>
                    <div style={{ fontWeight: 600 }}>{f.summary}</div>
                    <div className="muted mono" style={{ fontSize: 13 }}>{f.path === "*" ? "All pages" : f.path}</div>
                    <CodeBlock code={f.preview} fontSize={13} />
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="empty">No fixes needed right now.</p>)}

        {tab === "needs" &&
          (needs.length ? (
            <ul className="rows">
              {needs.map((n) => (
                <li key={n.id} style={{ flexDirection: "column", gap: 4 }}>
                  <div style={{ fontWeight: 700 }}>{n.title}</div>
                  <div className="muted" style={{ fontSize: 15 }}>{n.action}</div>
                </li>
              ))}
            </ul>
          ) : <p className="empty">Nothing is waiting on you.</p>)}

        {tab === "scans" &&
          (history.length ? (
            <div className="table-wrap">
              <table className="data stack">
                <thead><tr><th>Date</th><th>SEO</th><th>Security</th><th><span style={{ position: "absolute", left: -9999 }}>Report</span></th></tr></thead>
                <tbody>
                  {history.map((h, i) => {
                    const prev = history[i + 1];
                    const delta = (a: number | null, b: number | null | undefined) =>
                      a == null || b == null || a === b ? "" : a > b ? ` (up ${a - b})` : ` (down ${b - a})`;
                    return (
                      <tr key={h.id}>
                        <td className="stack-title">{fmt(h.at)}</td>
                        <td data-label="SEO"><ScoreBadge value={h.seo} /><span className="muted">{delta(h.seo, prev?.seo)}</span></td>
                        <td data-label="Security"><ScoreBadge value={h.sec} /><span className="muted">{delta(h.sec, prev?.sec)}</span></td>
                        <td className="stack-full"><Link href={`/scans/${h.id}`}>View report</Link></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <p className="empty">No finished scans yet.</p>)}
      </section>
    </>
  );
}
