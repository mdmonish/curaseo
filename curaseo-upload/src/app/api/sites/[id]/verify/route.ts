import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { env } from "@/env";
import { json, guardMutation, UUID } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { getOwnedSite } from "@/lib/auth/ownership";
import { checkOwnership } from "@/lib/verify";
import { rateLimit } from "@/lib/security/rate-limit";

const LABEL = { dns: "DNS record", meta: "meta tag", file: "verification file" } as const;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = guardMutation(req);
  if (blocked) return blocked;
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return json({ error: "Log in first." }, 401);
  if (!UUID.test(id)) return json({ error: "Not found" }, 404);
  const site = await getOwnedSite(id, user.id);
  if (!site) return json({ error: "Not found" }, 404);
  if (site.verifiedAt) return json({ verified: true, method: site.verifyMethod });

  if (!rateLimit(`verify:${site.id}`, 10, 10 * 60_000).ok) {
    return json({ error: "Too many checks. Wait a few minutes; DNS changes take time to appear anyway." }, 429);
  }

  const { method, tried } = await checkOwnership(site.url, site.verifyToken, env.ALLOW_PRIVATE_TARGETS);
  if (!method) {
    await db.insert(schema.activities).values({ siteId: site.id, kind: "account", message: "Ownership check: not found yet", actor: user.name, meta: { tried } });
    return json({ verified: false, tried });
  }
  await db.update(schema.sites).set({ verifiedAt: new Date(), verifyMethod: method }).where(eq(schema.sites.id, site.id));
  await db.insert(schema.activities).values({ siteId: site.id, kind: "account", message: `Ownership verified by ${LABEL[method]}`, actor: user.name });
  return json({ verified: true, method });
}
