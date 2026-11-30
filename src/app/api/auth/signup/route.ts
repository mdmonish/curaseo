import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { json, guardMutation } from "@/lib/api";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIp, hashIp } from "@/lib/security/request";

const Body = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: z.string().trim().toLowerCase().max(200).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address."),
  password: z.string().max(200),
}).strict();

export async function POST(req: Request) {
  const blocked = guardMutation(req);
  if (blocked) return blocked;
  const ip = clientIp(req);
  if (!rateLimit(`signup:${ip}`, 5, 60 * 60_000).ok) return json({ error: "Too many sign-ups from this network. Try again later." }, 429);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Check the form and try again." }, 400);
  const { name, email, password } = parsed.data;
  const problem = passwordProblem(password, email);
  if (problem) return json({ error: problem, field: "password" }, 400);

  const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email)).limit(1);
  // Same wording as success would leak nothing extra, but sign-up needs a
  // clear answer; we only confirm the address is taken, never the password.
  if (existing) return json({ error: "An account with this email already exists. Log in instead.", field: "email" }, 409);

  const [user] = await db.insert(schema.users).values({ name, email, passwordHash: await hashPassword(password) }).returning({ id: schema.users.id });
  if (!user) throw new Error("Could not create user");
  await createSession(user.id, { ipHash: hashIp(ip), userAgent: req.headers.get("user-agent") ?? undefined });
  return json({ ok: true }, 201);
}
