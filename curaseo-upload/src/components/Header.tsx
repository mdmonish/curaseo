import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/session";
import { LogoutButton } from "./LogoutButton";

export async function Header() {
  const user = await getCurrentUser();
  return (
    <header className="topbar">
      <div className="wrap">
        <Link href="/" className="brand">
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <path d="M14 2 4 6v7c0 6.2 4.2 11 10 13 5.8-2 10-6.8 10-13V6L14 2Z" stroke="#16202A" strokeWidth="2" strokeLinejoin="round" />
            <path d="m9.5 14 3 3 6-6.5" stroke="#1F4FD1" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Curaseo
        </Link>
        <nav className="nav" aria-label="Main">
          {user ? (
            <>
              <Link href="/sites">My sites</Link>
              <span className="avatar" title={user.email} aria-label={`Signed in as ${user.name}`}>
                {user.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
              </span>
              <LogoutButton />
            </>
          ) : (
            <>
              <Link href="/login">Log in</Link>
              <Link href="/signup" className="nav-cta">Sign up</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
