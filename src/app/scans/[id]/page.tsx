import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import type { Metadata } from "next";
import { ScanView } from "@/components/ScanView";
import { getCurrentUser } from "@/lib/auth/session";
import { getOwnedScan } from "@/lib/auth/ownership";

export const metadata: Metadata = { title: "Scan report", robots: { index: false } };

export default async function ScanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/scans/${id}`)}`);
  const row = await getOwnedScan(id, user.id);
  if (!row) notFound();

  return (
    <ScanView
      scanId={id}
      initial={{
        status: row.scan.status,
        step: row.scan.step,
        error: row.scan.error,
        host: row.site.host,
        siteId: row.site.id,
        createdAt: row.scan.createdAt.toISOString(),
        result: row.scan.status === "done" ? row.scan.result : null,
      }}
    />
  );
}
