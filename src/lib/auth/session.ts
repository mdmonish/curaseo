import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { eq, and, gt } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/db";
import { env } from "@/env";

const DAY = 86_400_000;
const LIFETIME = 30 * DAY;
const RENEW_BELOW = 15 * DAY;

// "__Host-" cookies must be Secure, Path=/ and have no Domain: the browser
// then refuses any attempt by a subdomain or http page to set or overwrite them.
export const SESSION_COOKIE = env.NODE_ENV === "production" ? "__Host-sid" : "sid";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
}

export async function createSession(userId: string, meta: { ipHash?: string; userAgent?: string } = {}): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + LIFETIME);
  await db.insert(schema.sessions).values({
    id: hashToken(token),
    userId,
    expiresAt,
    ipHash: meta.ipHash,
    userAgent: meta.userAgent?.slice(0, 300),
  });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** The signed-in user for this request, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const id = hashToken(token);
  const [row] = await db
    .select({ user: { id: schema.users.id, email: schema.users.email, name: schema.users.name }, expiresAt: schema.sessions.expiresAt })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, id), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;
  // Sliding expiry: extend active sessions in the database. The cookie is
  // refreshed on the next login; its own expiry matches the original 30 days.
  if (row.expiresAt.getTime() - Date.now() < RENEW_BELOW) {
    await db.update(schema.sessions).set({ expiresAt: new Date(Date.now() + LIFETIME) }).where(eq(schema.sessions.id, id));
  }
  return row.user;
});

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.id, hashToken(token)));
  store.delete(SESSION_COOKIE);
}
