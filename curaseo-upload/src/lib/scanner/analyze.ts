import type { BusinessProfile, ScanResult, SiteFacts } from "./types";
import { runChecks } from "./checks";
import { computeScores } from "./score";
import { inferProfile } from "./profile";
import { generateFixes } from "@/lib/fixes/generate";

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const;

/** Pure function: crawl facts in, full report out. Easy to test. */
export function analyze(facts: SiteFacts, confirmedProfile?: BusinessProfile | null): ScanResult {
  // The owner's confirmed details always win over what we inferred.
  const profile = confirmedProfile ?? inferProfile(facts.pages, facts.host);
  const { issues, passed } = runChecks(facts);
  issues.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || Number(a.autoFix) - Number(b.autoFix));
  const fixes = generateFixes(facts, issues, profile);
  const { pages, ...rest } = facts;
  return {
    version: 1,
    facts: { ...rest, pageCount: pages.length },
    pages: pages.map((p) => ({ path: p.path, status: p.status, title: p.title, metaDescription: p.metaDescription, wordCount: p.wordCount })),
    profile,
    issues,
    passed,
    scores: computeScores(issues),
    fixes,
  };
}
