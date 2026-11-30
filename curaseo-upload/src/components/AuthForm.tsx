"use client";

import { useState } from "react";
import Link from "next/link";

export function AuthForm({ mode, next }: { mode: "login" | "signup"; next: string }) {
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; field?: string };
      if (!res.ok) throw Object.assign(new Error(body.error ?? "Something went wrong. Try again."), { field: body.field });
      // Full navigation so the server renders with the new session cookie.
      window.location.assign(next);
    } catch (err) {
      setError({ message: (err as Error).message, field: (err as { field?: string }).field });
      setBusy(false);
    }
  }

  const fieldError = (f: string) => (error?.field === f ? error.message : null);
  return (
    <form className="auth-form panel" onSubmit={onSubmit} noValidate>
      {signup && (
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input id="name" name="name" autoComplete="name" required maxLength={80} />
        </div>
      )}
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required maxLength={200} aria-invalid={!!fieldError("email")} />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          id="password" name="password" type="password" required maxLength={200}
          autoComplete={signup ? "new-password" : "current-password"}
          aria-describedby={signup ? "pw-hint" : undefined} aria-invalid={!!fieldError("password")}
        />
        {signup && <p id="pw-hint" className="form-hint">At least 10 characters. A short sentence works well.</p>}
      </div>
      {error && <p className="form-error" role="alert">{error.message}</p>}
      <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: "100%" }}>
        {busy ? (signup ? "Creating account…" : "Logging in…") : signup ? "Create account" : "Log in"}
      </button>
      <p className="muted" style={{ margin: 0, textAlign: "center" }}>
        {signup ? (
          <>Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link></>
        ) : (
          <>New here? <Link href={`/signup?next=${encodeURIComponent(next)}`}>Create an account</Link></>
        )}
      </p>
    </form>
  );
}
