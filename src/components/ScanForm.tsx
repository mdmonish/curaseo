"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ScanForm({ initialUrl = "" }: { initialUrl?: string }) {
  const router = useRouter();
  const [url, setUrl] = useState(initialUrl);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!url.trim()) return setError("Enter a website address.");
    setBusy(true);
    try {
      const res = await fetch("/api/scans", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await res.json().catch(() => ({}))) as { scanId?: string; error?: string; login?: boolean };
      if (res.status === 401 && data.login) {
        // Come back to this form, with the address filled in, after signing up.
        window.location.assign(`/signup?next=${encodeURIComponent(`/?url=${encodeURIComponent(url)}`)}`);
        return;
      }
      if (!res.ok || !data.scanId) throw new Error(data.error ?? "The scan couldn't start. Try again.");
      router.push(`/scans/${data.scanId}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="scan-form" onSubmit={onSubmit} noValidate>
      <label htmlFor="site-url">Website address</label>
      <div className="scan-box">
        <input
          id="site-url"
          name="url"
          type="text"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          placeholder="yourbusiness.com"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? "url-error" : "url-hint"}
          maxLength={2048}
        />
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "Starting scan…" : "Scan and fix"}
        </button>
      </div>
      {error ? (
        <p id="url-error" className="form-error" role="alert">{error}</p>
      ) : (
        <p id="url-hint" className="form-hint">Press Enter or click Scan and fix. A scan takes about a minute.</p>
      )}
    </form>
  );
}
