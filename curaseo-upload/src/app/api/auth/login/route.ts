import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { json, guardMutation } from "@/lib/api";
import { verifyPassword, dummyVerify } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIp, hashIp } from "@/lib/security/request";

const Body = z.object({ email: z.string().trim().toLowerCase().max(200), password: z.string().max(200) }).strict();
const WRONG = "Email or password is incorrect.";

export async function POST(req: Request) {
  const blocked = guardMutation(req);
  if (blocked) return blocked;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: WRONG }, 400);
  const { email, password } = parsed.data;

  // Two limits: per network (spraying many accounts) and per account (guessing one).
  const ip = clientIp(req);
  const byIp = rateLimit(`login-ip:${ip}`, 20, 15 * 60_000);
  const byEmail = rateLimit(`login-email:${email}`, 8, 15 * 60_000);
  if (!byIp.ok || !byEmail.ok) {
    const wait = Math.max(byIp.retryAfterSec, byEmail.retryAfterSec);
    return json({ error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} minutes.` }, 429, { "Retry-After": String(wait) });
  }

  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  const ok = user ? await verifyPassword(password, user.passwordHash) : await dummyVerify(password);
  if (!user || !ok) return json({ error: WRONG }, 401);

  await createSession(user.id, { ipHash: hashIp(ip), userAgent: req.headers.get("user-agent") ?? undefined });
  return json({ ok: true });
}
