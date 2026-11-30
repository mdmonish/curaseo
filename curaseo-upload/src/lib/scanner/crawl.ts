import { safeFetch, type SafeResponse } from "@/lib/security/safe-fetch";
import { canonicalPageUrl, siteKey } from "@/lib/url";
import { extractPage } from "./extract";
import { parseRobots, isAllowed, disallowsEverything } from "./robots";
import { probeTls, probeEmailDns } from "./tls-probe";
import type { SiteFacts, PageFacts } from "./types";

export interface CrawlOptions {
  maxPages: number;
  allowPrivate: boolean;
  pageSpeedKey?: string;
  onStep?: (step: number) => Promise<void> | void;
}

const SKIP_EXT = /\.(pdf|jpe?g|png|gif|webp|avif|svg|zip|rar|mp4|mp3|webm|docx?|xlsx?|pptx?|css|js|json|xml|ico|woff2?)$/i;

// Probed with plain GETs; flagged only when the content matches, so soft-404
// pages that return 200 for everything are not reported as exposed.
const SENSITIVE: { path: string; test: (body: string) => boolean }[] = [
  { path: "/.env", test: (b) => /^[A-Z][A-Z0-9_]{2,}\s*=/m.test(b) && !/<html/i.test(b) },
  { path: "/.git/HEAD", test: (b) => /^ref: refs\//.test(b.trim()) },
  { path: "/.git/config", test: (b) => /\[core\]/.test(b) },
  { path: "/wp-config.php.bak", test: (b) => /DB_PASSWORD/.test(b) },
  { path: "/.DS_Store", test: (b) => b.includes("Bud1") },
  { path: "/server-status", test: (b) => /Apache Server Status/i.test(b) },
  { path: "/phpinfo.php", test: (b) => /phpinfo\(\)|PHP Version/i.test(b) && /<table/i.test(b) },
];

export async function crawlSite(start: URL, opts: CrawlOptions): Promise<SiteFacts> {
  const f = { allowPrivate: opts.allowPrivate };

  // Step 1: reach the site.
  await opts.onStep?.(1);
  const home = await safeFetch(start, f);
  if (home.status >= 400) throw new Error(`The site responded with HTTP ${home.status}.`);
  if (!/html/i.test(home.headers["content-type"] ?? "html")) throw new Error("That address does not return a web page.");
  const finalUrl = new URL(home.url);
  const origin = finalUrl.origin;

  // Step 2: robots, sitemap, then pages.
  await opts.onStep?.(2);
  const robotsRes = await safeFetch(new URL("/robots.txt", origin), { ...f, maxBytes: 512 * 1024 }).catch(() => null);
  const robotsOk = !!robotsRes && robotsRes.status === 200 && !/<html/i.test(robotsRes.body.slice(0, 500));
  const rules = parseRobots(robotsOk ? robotsRes!.body : "");

  const sitemapCandidates = [...rules.sitemaps, new URL("/sitemap.xml", origin).toString()];
  let sitemap: SiteFacts["sitemap"] = { exists: false, url: null, urlCount: 0 };
  const sitemapUrls: string[] = [];
  for (const candidate of sitemapCandidates) {
    const res = await safeFetch(candidate, { ...f, maxBytes: 5 * 1024 * 1024 }).catch(() => null);
    if (res && res.status === 200 && /<(urlset|sitemapindex)/i.test(res.body)) {
      const locs = [...res.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]!);
      sitemap = { exists: true, url: candidate, urlCount: locs.length };
      sitemapUrls.push(...locs.filter((l) => !/\.xml(\?|$)/i.test(l)));
      break;
    }
  }

  const pages: PageFacts[] = [];
  const statusByUrl = new Map<string, { status: number; foundOn: string }>();
  const seen = new Set<string>();
  const queue: { url: string; foundOn: string }[] = [];
  const enqueue = (u: string, foundOn: string) => {
    let url: URL;
    try {
      url = new URL(u);
    } catch {
      return;
    }
    if (siteKey(url) !== siteKey(finalUrl) || SKIP_EXT.test(url.pathname)) return;
    const key = canonicalPageUrl(url);
    if (seen.has(key)) return;
    seen.add(key);
    queue.push({ url: key, foundOn });
  };

  const homePage = extractPage(home.body, home.url, home.status, home.headers["last-modified"] ?? null);
  pages.push(homePage);
  seen.add(canonicalPageUrl(finalUrl));
  homePage.links.filter((l) => l.internal).forEach((l) => enqueue(l.href, homePage.path));
  sitemapUrls.forEach((u) => enqueue(u, "sitemap.xml"));

  // Small worker pool: polite to the target, fast enough for us.
  const fetchPage = async (item: { url: string; foundOn: string }) => {
    const path = new URL(item.url).pathname;
    if (!isAllowed(rules, path)) return;
    const res = await safeFetch(item.url, f).catch(() => null);
    if (!res) return;
    statusByUrl.set(item.url, { status: res.status, foundOn: item.foundOn });
    if (res.status !== 200 || !/html/i.test(res.headers["content-type"] ?? "")) return;
    if (siteKey(new URL(res.url)) !== siteKey(finalUrl)) return;
    const page = extractPage(res.body, res.url, res.status, res.headers["last-modified"] ?? null);
    pages.push(page);
    page.links.filter((l) => l.internal).forEach((l) => enqueue(l.href, page.path));
  };
  while (queue.length && pages.length < opts.maxPages) {
    const batch = queue.splice(0, Math.min(4, opts.maxPages - pages.length));
    await Promise.all(batch.map(fetchPage));
  }
  const brokenLinks = [...statusByUrl.entries()]
    .filter(([, v]) => v.status >= 400)
    .map(([url, v]) => ({ url, status: v.status, foundOn: v.foundOn }));

  // Step 4 (security probes). Step 3 is the analysis itself, run by the caller.
  await opts.onStep?.(4);
  const host = finalUrl.hostname;
  const [httpCheck, altCheck, tls, email, exposed] = await Promise.all([
    checkHttpRedirect(host, f.allowPrivate),
    checkAlternateHost(finalUrl, f.allowPrivate),
    finalUrl.protocol === "https:" ? probeTls(host, f.allowPrivate) : Promise.resolve(null),
    probeEmailDns(siteKey(finalUrl)),
    probeSensitive(origin, f.allowPrivate),
  ]);

  // Step 5: speed (optional, Google PageSpeed Insights).
  await opts.onStep?.(5);
  const pageSpeed = opts.pageSpeedKey ? await fetchPageSpeed(finalUrl.toString(), opts.pageSpeedKey) : null;

  return {
    inputUrl: start.toString(),
    finalUrl: finalUrl.toString(),
    host,
    preferredOrigin: origin,
    redirectChain: home.redirects,
    ttfbMs: home.ttfbMs,
    homeBytes: home.bytes,
    headers: home.headers,
    setCookies: home.setCookies,
    pages,
    brokenLinks,
    robots: {
      exists: robotsOk,
      body: robotsOk ? robotsRes!.body.slice(0, 20_000) : null,
      disallowAll: robotsOk && disallowsEverything(rules),
      sitemaps: rules.sitemaps,
    },
    sitemap,
    httpRedirectsToHttps: httpCheck,
    alternateHostRedirects: altCheck,
    tls,
    exposedPaths: exposed,
    email,
    pageSpeed,
  };
}

async function checkHttpRedirect(host: string, allowPrivate: boolean): Promise<boolean | null> {
  const res: SafeResponse | null = await safeFetch(`http://${host}/`, { allowPrivate, maxBytes: 64 * 1024, timeoutMs: 8000 }).catch(() => null);
  if (!res) return null;
  return res.url.startsWith("https://");
}

/** www.example.com and example.com should both end up on the same host. */
async function checkAlternateHost(finalUrl: URL, allowPrivate: boolean): Promise<boolean | null> {
  const alt = finalUrl.hostname.startsWith("www.") ? finalUrl.hostname.slice(4) : `www.${finalUrl.hostname}`;
  const res = await safeFetch(`${finalUrl.protocol}//${alt}/`, { allowPrivate, maxBytes: 64 * 1024, timeoutMs: 8000 }).catch(() => null);
  if (!res) return null; // alternate host does not exist: nothing to fix
  return new URL(res.url).hostname === finalUrl.hostname;
}

async function probeSensitive(origin: string, allowPrivate: boolean) {
  const results = await Promise.all(
    SENSITIVE.map(async (s) => {
      const res = await safeFetch(new URL(s.path, origin), { allowPrivate, maxBytes: 64 * 1024, timeoutMs: 8000 }).catch(() => null);
      if (res && res.status === 200 && s.test(res.body)) {
        return { path: s.path, evidence: `${s.path} returned readable content (${res.bytes} bytes)` };
      }
      return null;
    }),
  );
  return results.filter((r): r is NonNullable<typeof r> => r !== null);
}

async function fetchPageSpeed(url: string, key: string) {
  try {
    const api = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
    api.searchParams.set("url", url);
    api.searchParams.set("strategy", "mobile");
    api.searchParams.set("category", "performance");
    api.searchParams.set("key", key);
    const res = await fetch(api, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      lighthouseResult?: {
        categories?: { performance?: { score?: number } };
        audits?: Record<string, { numericValue?: number }>;
      };
    };
    const lh = data.lighthouseResult;
    return {
      lcpMs: lh?.audits?.["largest-contentful-paint"]?.numericValue ?? null,
      cls: lh?.audits?.["cumulative-layout-shift"]?.numericValue ?? null,
      performance: lh?.categories?.performance?.score != null ? Math.round(lh.categories.performance.score * 100) : null,
    };
  } catch {
    return null;
  }
}
