import type { Fix } from "@/lib/fixes/types";

export type Severity = "critical" | "high" | "medium" | "low";
export type Category = "seo" | "security";

export interface ImageFact {
  src: string;
  alt: string | null; // null = attribute missing, "" = intentionally decorative
  width: number | null;
  height: number | null;
  loading: string | null;
}

export interface LinkFact {
  href: string;
  text: string;
  internal: boolean;
}

export interface PageFacts {
  url: string;
  path: string;
  status: number;
  lastModified: string | null;
  title: string | null;
  metaDescription: string | null;
  metaRobots: string | null;
  canonical: string | null;
  lang: string | null;
  hasViewport: boolean;
  hasCharset: boolean;
  h1s: string[];
  headings: { level: number; text: string }[];
  og: Record<string, string>;
  twitterCard: string | null;
  jsonLdTypes: string[];
  jsonLdInvalid: number;
  images: ImageFact[];
  links: LinkFact[];
  wordCount: number;
  summary: string; // first meaningful paragraph, used to write descriptions
  scripts: string[];
  generator: string | null;
  mixedContent: string[];
  insecureFormActions: string[];
  favicon: string | null;
  telLinks: string[];
  mailLinks: string[];
  contentHash: string;
}

export interface Issue {
  id: string; // stable check id, e.g. "seo.title.missing"
  category: Category;
  group: string;
  severity: Severity;
  title: string;
  found: string;
  detail: string;
  affected: string[]; // page paths, or ["*"] for site-wide
  autoFix: boolean;
  ownerAction?: string; // what the owner must do, when they must do something
}

export interface BusinessProfile {
  name: string | null;
  category: string | null;
  schemaType: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  logo: string | null;
  sameAs: string[];
}

export interface SiteFacts {
  inputUrl: string;
  finalUrl: string;
  host: string;
  preferredOrigin: string;
  redirectChain: { url: string; status: number }[];
  ttfbMs: number;
  homeBytes: number;
  headers: Record<string, string>;
  setCookies: string[];
  pages: PageFacts[];
  brokenLinks: { url: string; status: number; foundOn: string }[];
  robots: { exists: boolean; body: string | null; disallowAll: boolean; sitemaps: string[] };
  sitemap: { exists: boolean; url: string | null; urlCount: number };
  httpRedirectsToHttps: boolean | null;
  alternateHostRedirects: boolean | null;
  tls: { ok: boolean; daysLeft: number | null; protocol: string | null; error: string | null } | null;
  exposedPaths: { path: string; evidence: string }[];
  email: { hasMx: boolean; spf: boolean; dmarc: boolean } | null;
  pageSpeed: { lcpMs: number | null; cls: number | null; performance: number | null } | null;
}

export interface ScanResult {
  version: 1;
  facts: Omit<SiteFacts, "pages"> & { pageCount: number };
  pages: Pick<PageFacts, "path" | "status" | "title" | "metaDescription" | "wordCount">[];
  profile: BusinessProfile;
  issues: Issue[];
  passed: { id: string; title: string; category: Category }[];
  scores: { seo: number; security: number };
  fixes: Fix[];
}

export type ScanStep = 1 | 2 | 3 | 4 | 5 | 6;
export const SCAN_STEPS: Record<ScanStep, string> = {
  1: "Reaching the site safely",
  2: "Reading pages and structure",
  3: "Checking SEO",
  4: "Checking security",
  5: "Measuring speed",
  6: "Preparing fixes",
};
