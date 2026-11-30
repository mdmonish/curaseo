import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { getOwnedScan } from "@/lib/auth/ownership";

const Id = z.string().uuid();
const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404 });

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!Id.safeParse(id).success) return notFound();
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Log in first." }, { status: 401 });
  const row = await getOwnedScan(id, user.id);
  if (!row) return notFound();

  const { scan, site } = row;
  return NextResponse.json(
    {
      id: scan.id,
      siteId: site.id,
      host: site.host,
      status: scan.status,
      step: scan.step,
      error: scan.error,
      createdAt: scan.createdAt,
      result: scan.status === "done" ? scan.result : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
