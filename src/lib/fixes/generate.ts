import type { BusinessProfile, Issue, PageFacts, SiteFacts } from "@/lib/scanner/types";
import type { Fix } from "./types";
import { canonicalPageUrl } from "@/lib/url";
import { writeTitle, writeDescription, writeAlt, dedupe, TITLE_MAX, DESC_MAX } from "./copy";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Turns auto-fixable issues into Fix instructions.
 * Rule: add what's missing, improve what's clearly broken, never touch
 * what's already good. Each fix is scoped to the pages that need it.
 */
export function generateFixes(facts: SiteFacts, issues: Issue[], profile: BusinessProfile): Fix[] {
  const fixes: Fix[] = [];
  const has = (id: string) => issues.find((i) => i.id === id && i.autoFix);
  const pages = facts.pages;
  const byPath = new Map(pages.map((p) => [p.path, p]));
  const origin = facts.preferredOrigin;
  let n = 0;
  const id = (prefix: string) => `${prefix}-${++n}`;

  // ---- Titles: missing, generic, too long, duplicate ----
  const titleIssues = ["seo.title.missing", "seo.title.weak", "seo.title.long", "seo.title.duplicate"].map(has).filter(Boolean) as Issue[];
  if (titleIssues.length) {
    const targets = new Set(titleIssues.flatMap((i) => i.affected));
    const titles = new Map<string, string>();
    for (const p of pages) if (targets.has(p.path)) titles.set(p.path, writeTitle(p, profile));
    dedupe(titles, pages, TITLE_MAX);
    for (const [path, value] of titles) {
      const issue = titleIssues.find((i) => i.affected.includes(path))!;
      fixes.push({ id: id("title"), issueId: issue.id, kind: "set-title", path, value,
        summary: `Title for ${path}`, preview: `<title>${esc(value)}</title>` });
    }
  }

  // ---- Descriptions ----
  const descIssues = ["seo.description.missing", "seo.description.length", "seo.description.duplicate"].map(has).filter(Boolean) as Issue[];
  if (descIssues.length) {
    const targets = new Set(descIssues.flatMap((i) => i.affected));
    const descs = new Map<string, string>();
    for (const p of pages) if (targets.has(p.path)) descs.set(p.path, writeDescription(p, profile));
    dedupe(descs, pages, DESC_MAX);
    for (const [path, value] of descs) {
      if (value.length < 50) continue; // not enough real content to say something true
      const issue = descIssues.find((i) => i.affected.includes(path))!;
      const existed = !!byPath.get(path)?.metaDescription;
      fixes.push(
        existed
          ? { id: id("desc"), issueId: issue.id, kind: "set-attribute", path, selector: 'meta[name="description"]', attribute: "content", value, onlyIfMissing: false,
              summary: `Description for ${path}`, preview: `<meta name="description" content="${esc(value)}">` }
          : { id: id("desc"), issueId: issue.id, kind: "head-tag", path, skipIfExists: 'meta[name="description"]', html: `<meta name="description" content="${esc(value)}">`,
              summary: `Description for ${path}`, preview: `<meta name="description" content="${esc(value)}">` },
      );
    }
  }

  // ---- Language ----
  const lang = has("seo.lang.missing");
  if (lang) {
    const value = guessLang(pages);
    for (const path of lang.affected) {
      fixes.push({ id: id("lang"), issueId: lang.id, kind: "set-attribute", path, selector: "html", attribute: "lang", value, onlyIfMissing: true,
        summary: `Language "${value}" on ${path}`, preview: `<html lang="${value}">` });
    }
  }

  // ---- Extra H1s become H2, only if the page looks identical afterwards ----
  const h1 = has("seo.h1.multiple");
  if (h1) {
    for (const path of h1.affected) {
      fixes.push({ id: id("h1"), issueId: h1.id, kind: "retag", path, selector: "h1:not(:first-of-type)", from: "h1", to: "h2", requireVisualMatch: true,
        summary: `Extra main headings on ${path} become sub-headings`, preview: "<h1>…</h1>  →  <h2>…</h2>  (applied only if the page looks identical)" });
    }
  }

  // ---- Canonical ----
  const canon = has("seo.canonical.missing");
  if (canon) {
    for (const path of canon.affected) {
      const href = canonicalPageUrl(new URL(path, origin));
      fixes.push({ id: id("canonical"), issueId: canon.id, kind: "head-tag", path, skipIfExists: 'link[rel="canonical"]', html: `<link rel="canonical" href="${esc(href)}">`,
        summary: `Canonical for ${path}`, preview: `<link rel="canonical" href="${esc(href)}">` });
    }
  }

  // ---- Open Graph / Twitter ----
  const og = has("seo.social.og");
  if (og) {
    for (const path of og.affected) {
      const p = byPath.get(path);
      if (!p) continue;
      const title = p.title && p.title.length >= 15 ? p.title : writeTitle(p, profile);
      const desc = p.metaDescription ?? writeDescription(p, profile);
      const image = p.og["og:image"] ?? profile.logo ?? p.images.find((i) => (i.width ?? 0) >= 600)?.src ?? null;
      const tags = [
        !p.og["og:title"] && `<meta property="og:title" content="${esc(title)}">`,
        !p.og["og:description"] && desc && `<meta property="og:description" content="${esc(desc)}">`,
        !p.og["og:url"] && `<meta property="og:url" content="${esc(canonicalPageUrl(new URL(path, origin)))}">`,
        !p.og["og:type"] && `<meta property="og:type" content="website">`,
        !p.og["og:site_name"] && profile.name && `<meta property="og:site_name" content="${esc(profile.name)}">`,
        !p.og["og:image"] && image && `<meta property="og:image" content="${esc(image)}">`,
        !p.twitterCard && `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
      ].filter(Boolean) as string[];
      for (const html of tags) {
        const sel = html.match(/(property|name)="([^"]+)"/)!;
        fixes.push({ id: id("og"), issueId: og.id, kind: "head-tag", path, skipIfExists: `meta[${sel[1]}="${sel[2]}"]`, html,
          summary: `Share preview tag on ${path}`, preview: html });
      }
    }
  }

  // ---- Business structured data (home page) ----
  const schema = has("seo.schema.business");
  if (schema && profile.name) {
    const data: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": profile.schemaType,
      name: profile.name,
      url: origin + "/",
    };
    if (profile.logo) data.logo = profile.logo;
    if (profile.phone) data.telephone = profile.phone;
    if (profile.email) data.email = profile.email;
    if (profile.sameAs.length) data.sameAs = profile.sameAs;
    if (profile.address || profile.city) {
      data.address = {
        "@type": "PostalAddress",
        ...(profile.address ? { streetAddress: profile.address } : {}),
        ...(profile.city ? { addressLocality: profile.city } : {}),
      };
    }
    const website = { "@context": "https://schema.org", "@type": "WebSite", name: profile.name, url: origin + "/" };
    // JSON inside <script> must not be able to close the tag.
    const json = (o: unknown) => JSON.stringify(o, null, 2).replace(/</g, "\\u003c");
    const html = `<script type="application/ld+json">\n${json([data, website])}\n</script>`;
    fixes.push({ id: id("schema"), issueId: schema.id, kind: "head-tag", path: "/", skipIfExists: 'script[type="application/ld+json"][data-seo-platform]', html: html.replace("<script ", "<script data-seo-platform ") ,
      summary: `${profile.schemaType} and WebSite structured data on the homepage`, preview: html });
  }

  // ---- Image alt text ----
  const alt = has("seo.images.alt");
  if (alt) {
    for (const p of pages) {
      for (const img of p.images.filter((i) => i.alt === null)) {
        const value = writeAlt(img.src, img.width, img.height);
        if (value === null) continue; // nothing reliable to say: left for review (AI in milestone 2)
        const srcPath = (() => { try { return new URL(img.src).pathname; } catch { return img.src; } })();
        fixes.push({ id: id("alt"), issueId: alt.id, kind: "set-attribute", path: p.path, selector: `img[src$="${srcPath.replace(/"/g, "")}"]`, attribute: "alt", value, onlyIfMissing: true,
          summary: value ? `Alt text "${value}"` : "Marked decorative image", preview: `<img src="…${srcPath.split("/").pop()}" alt="${esc(value)}">` });
      }
    }
  }

  // ---- robots.txt and sitemap.xml ----
  const sitemapUrl = `${origin}/sitemap.xml`;
  if (has("seo.robots.missing")) {
    const body = `User-agent: *\nAllow: /\n\nSitemap: ${sitemapUrl}\n`;
    fixes.push({ id: id("robots"), issueId: "seo.robots.missing", kind: "serve-file", path: "/robots.txt", contentType: "text/plain; charset=utf-8", body,
      summary: "Serve a standard robots.txt", preview: body });
  } else if (has("seo.sitemap.not-in-robots") && facts.robots.body) {
    // Keep every existing rule; only append the Sitemap line.
    const body = `${facts.robots.body.trimEnd()}\n\nSitemap: ${facts.sitemap.url ?? sitemapUrl}\n`;
    fixes.push({ id: id("robots"), issueId: "seo.sitemap.not-in-robots", kind: "serve-file", path: "/robots.txt", contentType: "text/plain; charset=utf-8", body,
      summary: "Add the Sitemap line to your existing robots.txt", preview: `…your existing rules…\n\nSitemap: ${facts.sitemap.url ?? sitemapUrl}` });
  }
  if (has("seo.sitemap.missing")) {
    const urls = pages
      .filter((p) => p.status === 200 && !/noindex/i.test(p.metaRobots ?? ""))
      .filter((p) => !p.canonical || canonicalPageUrl(new URL(p.canonical)) === canonicalPageUrl(new URL(p.url)))
      .map((p) => {
        const loc = canonicalPageUrl(new URL(p.path, origin));
        const lastmod = p.lastModified ? new Date(p.lastModified) : null;
        return `  <url><loc>${esc(loc)}</loc>${lastmod && !isNaN(+lastmod) ? `<lastmod>${lastmod.toISOString().slice(0, 10)}</lastmod>` : ""}</url>`;
      });
    const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
    fixes.push({ id: id("sitemap"), issueId: "seo.sitemap.missing", kind: "serve-file", path: "/sitemap.xml", contentType: "application/xml; charset=utf-8", body,
      summary: `Sitemap with ${urls.length} pages, updated automatically`, preview: `${sitemapUrl}  (${urls.length} pages)` });
  }

  // ---- Redirects ----
  if (has("sec.https.redirect") || has("sec.https.none")) {
    fixes.push({ id: id("redirect"), issueId: has("sec.https.none") ? "sec.https.none" : "sec.https.redirect", kind: "redirect", path: "*", match: "http", to: origin.replace(/^http:/, "https:"), status: 301,
      summary: "Send every http visit to https", preview: `http://*  →  301  →  ${origin.replace(/^http:/, "https:")}` });
  }
  if (has("seo.host.inconsistent")) {
    fixes.push({ id: id("redirect"), issueId: "seo.host.inconsistent", kind: "redirect", path: "*", match: "host", to: origin, status: 301,
      summary: `Send the other host to ${new URL(origin).hostname}`, preview: `${altHost(origin)}/*  →  301  →  ${origin}/*` });
  }
  if (has("seo.redirects.chain")) {
    fixes.push({ id: id("redirect"), issueId: "seo.redirects.chain", kind: "redirect", path: "/", match: "chain", to: facts.finalUrl, status: 301,
      summary: "Redirect straight to the final address", preview: facts.redirectChain.map((r) => r.url).join("  →  ") + `  ⇒  ${facts.finalUrl} (one hop)` });
  }

  // ---- Security headers ----
  const header = (issueId: string, name: string, value: string | null, summary: string) => {
    if (!has(issueId)) return;
    fixes.push({ id: id("header"), issueId, kind: "response-header", path: "*", name, value, summary,
      preview: value === null ? `${name}: (removed)` : `${name}: ${value}` });
  };
  // HSTS starts at one day; the edge raises it after a clean week (milestone 3).
  header("sec.headers.hsts", "Strict-Transport-Security", "max-age=86400", "HSTS, starting short and increasing automatically");
  header("sec.headers.nosniff", "X-Content-Type-Options", "nosniff", "Stop MIME type guessing");
  header("sec.headers.referrer", "Referrer-Policy", "strict-origin-when-cross-origin", "Share less of your addresses with other sites");
  header("sec.headers.permissions", "Permissions-Policy", "camera=(), microphone=(), geolocation=()", "Block camera, mic and location by default");
  header("sec.headers.framing", "X-Frame-Options", "SAMEORIGIN", "Only your own site can frame your pages");
  if (has("sec.headers.csp") || has("sec.mixed-content")) {
    // Safe to enforce on day one: only upgrades http requests and limits framing.
    header(has("sec.headers.csp") ? "sec.headers.csp" : "sec.mixed-content", "Content-Security-Policy", "upgrade-insecure-requests; frame-ancestors 'self'", "Upgrade insecure requests and limit framing");
    if (has("sec.headers.csp")) {
      // Strict policy runs in report-only mode first; enforced after learning.
      fixes.push({ id: id("header"), issueId: "sec.headers.csp", kind: "response-header", path: "*", name: "Content-Security-Policy-Report-Only",
        value: "default-src 'self'; script-src 'self' 'report-sample'; object-src 'none'; base-uri 'self'; report-to csp",
        summary: "Learn what your site loads for 7 days, then enforce a strict policy",
        preview: "Content-Security-Policy-Report-Only: default-src 'self'; script-src 'self'; object-src 'none'; …" });
    }
  }
  if (has("sec.headers.leak")) {
    for (const name of ["Server", "X-Powered-By", "X-AspNet-Version"]) {
      if (facts.headers[name.toLowerCase()]) {
        fixes.push({ id: id("header"), issueId: "sec.headers.leak", kind: "response-header", path: "*", name, value: null,
          summary: `Remove the ${name} header`, preview: `${name}: ${facts.headers[name.toLowerCase()]}  →  (removed)` });
      }
    }
  }
  if (has("sec.generator.version")) {
    fixes.push({ id: id("generator"), issueId: "sec.generator.version", kind: "remove-element", path: "*", selector: 'meta[name="generator"]',
      summary: "Remove the software version tag", preview: '<meta name="generator" …>  →  (removed)' });
  }
  if (has("sec.cookies.flags")) {
    fixes.push({ id: id("cookies"), issueId: "sec.cookies.flags", kind: "cookie-flags", path: "*", flags: ["Secure", "SameSite=Lax"],
      summary: "Add Secure and SameSite to cookies (HttpOnly after the learning period)", preview: "Set-Cookie: name=value; Secure; SameSite=Lax" });
  }
  const exposed = has("sec.exposed-files");
  if (exposed) {
    const patterns = ["/.env*", "/.git/*", "/*.bak", "/.DS_Store", "/server-status", "/phpinfo.php", ...exposed.affected];
    fixes.push({ id: id("block"), issueId: exposed.id, kind: "block-path", path: "*", patterns: [...new Set(patterns)],
      summary: "Block sensitive files for every visitor", preview: [...new Set(patterns)].join("  ") + "  →  404" });
  }

  // ---- Speed ----
  if (has("seo.speed.ttfb") || has("seo.speed.lcp")) {
    fixes.push({ id: id("cache"), issueId: has("seo.speed.ttfb") ? "seo.speed.ttfb" : "seo.speed.lcp", kind: "edge-cache", path: "*", ttlSeconds: 300,
      summary: "Cache pages at the edge for 5 minutes (logged-in visitors and carts bypass the cache)", preview: "Cache-Control at edge: public, s-maxage=300, stale-while-revalidate=86400" });
  }
  if (has("seo.speed.lcp")) {
    fixes.push({ id: id("images"), issueId: "seo.speed.lcp", kind: "optimize-images", path: "*", formats: ["avif", "webp"],
      summary: "Serve resized AVIF/WebP images to browsers that support them", preview: "image.jpg  →  image.avif / image.webp (original kept for older browsers)" });
  }

  return fixes;
}

function guessLang(pages: PageFacts[]): string {
  const sample = pages.map((p) => p.summary).join(" ");
  if (/[\u0900-\u097F]/.test(sample)) return "hi";
  return "en";
}

function altHost(origin: string): string {
  const u = new URL(origin);
  u.hostname = u.hostname.startsWith("www.") ? u.hostname.slice(4) : `www.${u.hostname}`;
  return u.origin;
}
