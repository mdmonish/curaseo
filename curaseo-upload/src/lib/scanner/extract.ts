import * as cheerio from "cheerio";
import { createHash } from "node:crypto";
import type { PageFacts } from "./types";
import { sameSite } from "@/lib/url";

const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim();
const num = (s: string | undefined) => {
  const n = s ? parseInt(s, 10) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** Parses one HTML page into the facts every check and fix works from. */
export function extractPage(html: string, pageUrl: string, status: number, lastModified: string | null): PageFacts {
  const $ = cheerio.load(html);
  const base = new URL(pageUrl);
  const abs = (href: string | undefined) => {
    if (!href) return null;
    try {
      return new URL(href, base).toString();
    } catch {
      return null;
    }
  };

  const meta = (sel: string) => {
    const v = $(sel).first().attr("content");
    return v === undefined ? null : clean(v);
  };

  const og: Record<string, string> = {};
  $('meta[property^="og:"]').each((_, el) => {
    const p = $(el).attr("property");
    const c = $(el).attr("content");
    if (p && c) og[p] = clean(c);
  });

  const jsonLdTypes: string[] = [];
  let jsonLdInvalid = 0;
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const data = JSON.parse($(el).text());
      const collect = (node: unknown): void => {
        if (Array.isArray(node)) return node.forEach(collect);
        if (node && typeof node === "object") {
          const t = (node as Record<string, unknown>)["@type"];
          if (typeof t === "string") jsonLdTypes.push(t);
          else if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && jsonLdTypes.push(x));
          const graph = (node as Record<string, unknown>)["@graph"];
          if (graph) collect(graph);
        }
      };
      collect(data);
    } catch {
      jsonLdInvalid++;
    }
  });

  const images = $("img")
    .toArray()
    .map((el) => {
      const $el = $(el);
      const alt = $el.attr("alt");
      return {
        src: abs($el.attr("src") ?? $el.attr("data-src")) ?? "",
        alt: alt === undefined ? null : clean(alt),
        width: num($el.attr("width")),
        height: num($el.attr("height")),
        loading: $el.attr("loading") ?? null,
      };
    })
    .filter((i) => i.src);

  const links = $("a[href]")
    .toArray()
    .map((el) => {
      const href = abs($(el).attr("href"));
      if (!href || !/^https?:/.test(href)) return null;
      return { href, text: clean($(el).text()).slice(0, 120), internal: sameSite(new URL(href), base) };
    })
    .filter((l): l is NonNullable<typeof l> => l !== null);

  const scripts = $("script[src]").toArray().map((el) => abs($(el).attr("src"))).filter((s): s is string => !!s);

  const mixedContent =
    base.protocol === "https:"
      ? $("img[src], script[src], link[rel=stylesheet][href], iframe[src], video[src], audio[src], source[src]")
          .toArray()
          .map((el) => $(el).attr("src") ?? $(el).attr("href") ?? "")
          .filter((u) => u.startsWith("http://"))
      : [];

  const insecureFormActions = $("form[action]")
    .toArray()
    .map((el) => abs($(el).attr("action")) ?? "")
    .filter((a) => a.startsWith("http://"));

  const headings = $("h1, h2, h3")
    .toArray()
    .map((el) => ({ level: Number(el.tagName.slice(1)), text: clean($(el).text()).slice(0, 200) }))
    .filter((h) => h.text);

  // Visible text: drop non-content elements before counting.
  const body = $("body").clone();
  body.find("script, style, noscript, svg, template, iframe").remove();
  const text = clean(body.text());
  const wordCount = text ? text.split(" ").filter((w) => /\p{L}/u.test(w)).length : 0;

  // First real paragraph: long enough to be content, not navigation.
  let summary = "";
  $("main p, article p, p").each((_, el) => {
    const t = clean($(el).text());
    if (!summary && t.length >= 60 && t.split(" ").length >= 10) summary = t;
  });

  const title = $("head title").first().text();
  return {
    url: pageUrl,
    path: base.pathname + base.search,
    status,
    lastModified,
    title: title ? clean(title) : null,
    metaDescription: meta('meta[name="description" i]'),
    metaRobots: meta('meta[name="robots" i]'),
    canonical: abs($('link[rel="canonical" i]').first().attr("href")),
    lang: $("html").attr("lang") ?? null,
    hasViewport: $('meta[name="viewport" i]').length > 0,
    hasCharset: $("meta[charset]").length > 0 || /charset=/i.test($('meta[http-equiv="Content-Type" i]').attr("content") ?? ""),
    h1s: $("h1").toArray().map((el) => clean($(el).text())).filter(Boolean),
    headings,
    og,
    twitterCard: meta('meta[name="twitter:card" i]'),
    jsonLdTypes,
    jsonLdInvalid,
    images,
    links,
    wordCount,
    summary,
    scripts,
    generator: meta('meta[name="generator" i]'),
    mixedContent,
    insecureFormActions,
    favicon: abs($('link[rel~="icon" i]').first().attr("href")),
    telLinks: $('a[href^="tel:" i]').toArray().map((el) => $(el).attr("href") ?? "").filter(Boolean),
    mailLinks: $('a[href^="mailto:" i]').toArray().map((el) => $(el).attr("href") ?? "").filter(Boolean),
    contentHash: createHash("sha256").update(text).digest("hex").slice(0, 16),
  };
}
