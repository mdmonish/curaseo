"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SCAN_STEPS, type ScanResult, type ScanStep } from "@/lib/scanner/types";
import { Report } from "./Report";

interface ScanState {
  status: "queued" | "running" | "done" | "failed";
  step: number;
  error: string | null;
  host: string;
  siteId: string;
  createdAt: string;
  result: ScanResult | null;
}

export function ScanView({ scanId, initial }: { scanId: string; initial: ScanState }) {
  const [scan, setScan] = useState<ScanState>(initial);

  useEffect(() => {
    if (scan.status === "done" || scan.status === "failed") return;
    let stopped = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/scans/${scanId}`, { cache: "no-store" });
        if (res.ok && !stopped) setScan(await res.json());
      } catch {
        /* network blip: try again on the next tick */
      }
    };
    const timer = setInterval(tick, 1500);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [scanId, scan.status]);

  if (scan.status === "done" && scan.result) {
    return <Report host={scan.host} siteId={scan.siteId} scannedAt={scan.createdAt} result={scan.result} />;
  }

  const steps = Object.entries(SCAN_STEPS) as [string, string][];
  const current = Math.max(1, scan.step);
  const pct = scan.status === "failed" ? 100 : Math.round(((current - 1) / steps.length) * 100);

  return (
    <main className="wrap">
      <div className="progress-layout">
        <section>
          <p className="muted" style={{ margin: 0, fontWeight: 600 }}>{scan.status === "failed" ? "Scan failed" : "Scanning"}</p>
          <h1 className="scan-host">{scan.host}</h1>
          {scan.status === "failed" ? (
            <>
              <p className="form-error" role="alert" style={{ fontSize: 18 }}>{scan.error}</p>
              <p><Link href="/" className="btn btn-outline">Try another address</Link></p>
            </>
          ) : (
            <>
              <p className="muted" style={{ fontSize: 19, marginTop: 20 }}>This takes about a minute. Keep this page open to see the report.</p>
              <div style={{ marginTop: 40 }} role="progressbar" aria-label="Scan progress" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600, marginBottom: 10 }}>
                  <span>Step {current} of {steps.length}</span>
                  <span>{pct}%</span>
                </div>
                <div className="bar"><div style={{ width: `${pct}%` }} /></div>
              </div>
            </>
          )}
        </section>
        <section aria-label="Scan steps">
          <ol className="step-list panel" aria-live="polite">
            {steps.map(([n, label]) => {
              const num = Number(n) as ScanStep;
              const state = scan.status === "failed" ? (num < current ? "done" : "waiting") : num < current ? "done" : num === current ? "current" : "waiting";
              return (
                <li key={n} className={state}>
                  <StepIcon state={state} />
                  <span>{label}</span>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </main>
  );
}

function StepIcon({ state }: { state: string }) {
  if (state === "done")
    return (
      <svg width="26" height="26" viewBox="0 0 26 26" role="img" aria-label="Done">
        <circle cx="13" cy="13" r="12" fill="#1F4FD1" />
        <path d="m8 13.5 3.3 3.3L18 10" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (state === "current")
    return (
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" role="img" aria-label="In progress" className="spinner">
        <circle cx="13" cy="13" r="11" stroke="#C7D3F3" strokeWidth="3" />
        <path d="M13 2a11 11 0 0 1 11 11" stroke="#1F4FD1" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" role="img" aria-label="Waiting">
      <circle cx="13" cy="13" r="11" stroke="#B9C3C0" strokeWidth="2" strokeDasharray="3 4" />
    </svg>
  );
}
