const LABELS = {
  scanned: ["Scanned", "pill-grey"],
  fixes_ready: ["Fixes ready, not connected", "pill-orange"],
  connected: ["Connected", "pill-blue"],
  live: ["Live, protected", "pill-blue"],
} as const;

export function SiteStatusPill({ status }: { status: keyof typeof LABELS }) {
  const [label, cls] = LABELS[status];
  return <span className={`pill ${cls}`}>{label}</span>;
}
