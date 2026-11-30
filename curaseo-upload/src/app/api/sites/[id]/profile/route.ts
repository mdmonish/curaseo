import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { json, guardMutation, UUID } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";
import { getOwnedSite } from "@/lib/auth/ownership";
import { ProfileInput } from "@/lib/profile-schema";
import { BUSINESS_TYPES } from "@/lib/scanner/profile";
import { analyze } from "@/lib/scanner/analyze";
import { saveFixes } from "@/lib/scan-runner";
import type { BusinessProfile } from "@/lib/scanner/types";

/** Saves the owner-confirmed profile and rebuilds fixes from the latest crawl. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = guardMutation(req);
  if (blocked) return blocked;
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return json({ error: "Log in first." }, 401);
  if (!UUID.test(id)) return json({ error: "Not found" }, 404);
  const site = await getOwnedSite(id, user.id);
  if (!site) return json({ error: "Not found" }, 404);

  const parsed = ProfileInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return json({ error: issue?.message ?? "Check the form.", field: issue?.path[0] }, 400);
  }
  const input = parsed.data;
  const [latest] = await db
    .select()
    .from(schema.scans)
    .where(and(eq(schema.scans.siteId, site.id), eq(schema.scans.status, "done")))
    .orderBy(desc(schema.scans.createdAt))
    .limit(1);

  const inferred = latest?.result?.profile;
  const profile: BusinessProfile = {
    name: input.name,
    schemaType: input.schemaType,
    category: BUSINESS_TYPES.find(([, t]) => t === input.schemaType)?.[0].toLowerCase() ?? null,
    phone: input.phone,
    email: input.email,
    address: input.address,
    city: input.city,
    logo: inferred?.logo ?? null, // not editable yet; comes from the site
    sameAs: inferred?.sameAs ?? [],
  };

  let rebuilt = 0;
  await db.transaction(async (tx) => {
    await tx.update(schema.sites).set({ profile, profileConfirmedAt: new Date() }).where(eq(schema.sites.id, site.id));
    if (latest?.facts) {
      const result = analyze(latest.facts, profile);
      await tx.update(schema.scans).set({ result }).where(eq(schema.scans.id, latest.id));
      rebuilt = await saveFixes(tx, site.id, latest.id, result.fixes);
    }
    await tx.insert(schema.activities).values({
      siteId: site.id,
      kind: "account",
      message: rebuilt ? `Business details confirmed; ${rebuilt} fixes rebuilt with them` : "Business details confirmed",
      actor: user.name,
    });
  });
  return json({ ok: true, rebuilt });
}
