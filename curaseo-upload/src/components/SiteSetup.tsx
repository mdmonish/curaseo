"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BusinessProfile } from "@/lib/scanner/types";

interface Props {
  siteId: string;
  host: string;
  profile: BusinessProfile | null;
  profileConfirmed: boolean;
  businessTypes: [string, string][];
  verified: { at: string; method: string | null } | null;
  verify: { token: string; meta: string; file: string; dnsName: string };
  hasScan: boolean;
}

const METHOD_LABEL: Record<string, string> = { dns: "DNS record", meta: "meta tag", file: "verification file" };

/** The three steps before fixes can go live: confirm details, prove ownership, connect. */
export function SiteSetup(props: Props) {
  const [openStep, setOpenStep] = useState<1 | 2 | null>(!props.profileConfirmed ? 1 : !props.verified ? 2 : null);
  return (
    <section className="setup panel" aria-labelledby="setup-h">
      <h2 id="setup-h" style={{ margin: 0, padding: "18px 22px 0", fontSize: 20 }}>Get ready to go live</h2>
      <ol className="setup-steps">
        <li>
          <div className="setup-head">
            <span className={`setup-num${props.profileConfirmed ? " done" : ""}`} aria-hidden="true">1</span>
            <span className="setup-title">Confirm your business details {props.profileConfirmed && <span className="success">· Confirmed</span>}</span>
            <button type="button" className="btn-small" aria-expanded={openStep === 1} onClick={() => setOpenStep(openStep === 1 ? null : 1)}>
              {openStep === 1 ? "Close" : props.profileConfirmed ? "Edit" : "Review"}
            </button>
          </div>
          {openStep === 1 && <ProfileForm {...props} onDone={() => setOpenStep(props.verified ? null : 2)} />}
        </li>
        <li>
          <div className="setup-head">
            <span className={`setup-num${props.verified ? " done" : ""}`} aria-hidden="true">2</span>
            <span className="setup-title">
              Prove you own {props.host}{" "}
              {props.verified && <span className="success">· Verified by {METHOD_LABEL[props.verified.method ?? ""] ?? "check"}</span>}
            </span>
            {!props.verified && (
              <button type="button" className="btn-small" aria-expanded={openStep === 2} onClick={() => setOpenStep(openStep === 2 ? null : 2)}>
                {openStep === 2 ? "Close" : "Start"}
              </button>
            )}
          </div>
          {openStep === 2 && !props.verified && <VerifyPanel {...props} />}
        </li>
        <li>
          <div className="setup-head">
            <span className="setup-num later" aria-hidden="true">3</span>
            <span className="setup-title">Connect your domain so fixes go live</span>
            <span className="pill pill-grey">Coming next</span>
          </div>
        </li>
      </ol>
    </section>
  );
}

function ProfileForm({ siteId, profile, businessTypes, hasScan, onDone }: Props & { onDone: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSaved(null);
    setBusy(true);
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const res = await fetch(`/api/sites/${siteId}/profile`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data) });
    const body = (await res.json().catch(() => ({}))) as { error?: string; rebuilt?: number };
    setBusy(false);
    if (!res.ok) return setError(body.error ?? "Couldn't save. Try again.");
    setSaved(body.rebuilt ? `Saved. ${body.rebuilt} fixes were rebuilt with these details.` : "Saved.");
    router.refresh();
    onDone();
  }

  return (
    <form className="setup-body" onSubmit={onSubmit} noValidate>
      <p className="muted" style={{ marginTop: 0 }}>
        We use these details in your titles, descriptions and Google business information. {hasScan ? "We filled in what we found on your site; correct anything that's wrong." : ""} Only add what's true and public.
      </p>
      <div className="grid-2">
        <div className="field"><label htmlFor="p-name">Business name</label><input id="p-name" name="name" required maxLength={100} defaultValue={profile?.name ?? ""} /></div>
        <div className="field">
          <label htmlFor="p-type">Type of business</label>
          <select id="p-type" name="schemaType" defaultValue={profile?.schemaType ?? "LocalBusiness"}>
            {businessTypes.map(([label, type]) => <option key={type + label} value={type}>{label}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="p-phone">Phone (optional)</label><input id="p-phone" name="phone" type="tel" maxLength={25} defaultValue={profile?.phone ?? ""} /></div>
        <div className="field"><label htmlFor="p-email">Public email (optional)</label><input id="p-email" name="email" type="email" maxLength={200} defaultValue={profile?.email ?? ""} /></div>
        <div className="field"><label htmlFor="p-address">Street address (optional)</label><input id="p-address" name="address" maxLength={200} defaultValue={profile?.address ?? ""} /></div>
        <div className="field"><label htmlFor="p-city">City (optional)</label><input id="p-city" name="city" maxLength={80} defaultValue={profile?.city ?? ""} /></div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {saved && <p className="success" role="status">{saved}</p>}
      <button className="btn btn-primary" type="submit" disabled={busy} style={{ marginTop: 16 }}>{busy ? "Saving…" : "Confirm details"}</button>
    </form>
  );
}

function VerifyPanel({ siteId, verify, host }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState<{ method: string; result: string }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const meta = `<meta name="${verify.meta}" content="${verify.token}">`;
  const txt = `${verify.meta}=${verify.token}`;

  async function check() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/sites/${siteId}/verify`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    const body = (await res.json().catch(() => ({}))) as { verified?: boolean; tried?: typeof tried; error?: string };
    setBusy(false);
    if (!res.ok) return setError(body.error ?? "The check failed. Try again.");
    if (body.verified) return router.refresh();
    setTried(body.tried ?? []);
  }

  return (
    <div className="setup-body">
      <p className="muted" style={{ marginTop: 0 }}>Use any one of these. It proves {host} is yours, so nobody else can connect it.</p>
      <div className="grid-2">
        <div className="method">
          <h4>DNS record (recommended)</h4>
          <p>At your domain provider, add a TXT record named <code className="mono">{verify.dnsName}</code> with this value:</p>
          <CopyLine text={txt} />
        </div>
        <div className="method">
          <h4>Meta tag</h4>
          <p>Paste this inside the &lt;head&gt; of your homepage:</p>
          <CopyLine text={meta} />
        </div>
        <div className="method">
          <h4>File</h4>
          <p>Upload a file at <code className="mono">{verify.file}</code> containing:</p>
          <CopyLine text={verify.token} />
        </div>
      </div>
      <button type="button" className="btn btn-primary" style={{ marginTop: 16 }} onClick={check} disabled={busy}>
        {busy ? "Checking…" : "Check now"}
      </button>
      {error && <p className="form-error" role="alert">{error}</p>}
      {tried && (
        <div role="status">
          <p style={{ margin: "14px 0 0", fontWeight: 700 }}>Not found yet. Here's what we saw:</p>
          <ul className="tried">{tried.map((t) => <li key={t.method}><strong>{METHOD_LABEL[t.method]}:</strong> {t.result}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

function CopyLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="copy-line">
      <code>{text}</code>
      <button
        type="button"
        className="btn-small"
        onClick={async () => {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
