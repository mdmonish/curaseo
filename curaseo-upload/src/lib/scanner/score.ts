import type { Issue } from "./types";

// Points lost per failing check. Kept simple so owners can understand why a
// score moved: one critical problem costs as much as two high ones.
const PENALTY = { critical: 25, high: 12, medium: 6, low: 2 } as const;

export function computeScores(issues: Issue[]): { seo: number; security: number } {
  const score = (list: Issue[]) => Math.max(0, 100 - list.reduce((s, i) => s + PENALTY[i.severity], 0));
  const seo = score(issues.filter((i) => i.category === "seo"));
  const secIssues = issues.filter((i) => i.category === "security");
  let security = score(secIssues);
  // Any critical security problem caps the score, however good the rest is.
  if (secIssues.some((i) => i.severity === "critical")) security = Math.min(security, 40);
  return { seo, security };
}
