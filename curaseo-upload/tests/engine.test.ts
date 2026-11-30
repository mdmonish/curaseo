import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { crawlSite } from "@/lib/scanner/crawl";
import { analyze } from "@/lib/scanner/analyze";
import { writeAlt, writeTitle, fitWords } from "@/lib/fixes/copy";
import { parseRobots, isAllowed, disallowsEverything } from "@/lib/scanner/robots";
import type { ScanResult } from "@/lib/scanner/types";
import { startFixtureSite } from "./fixture-site";

describe("end to end: crawl, check, fix", () => {
  let site: Awaited<ReturnType<typeof startFixtureSite>>;
  let result: ScanResult;
  beforeAll(async () => {
    site = await startFixtureSite();
    const facts = await crawlSite(new URL(site.origin), { maxPages: 10, allowPrivate: true });
    result = analyze(facts);
  }, 30_000);
  afterAll(() => site.close());

  const issue = (id: string) => result.issues.find((i) => i.id === id);

  it("reads every linked page and finds the broken link", () => {
    expect(result.facts.pageCount).toBe(3);
    expect(result.facts.brokenLinks.map((b) => new URL(b.url).pathname)).toEqual(["/missing"]);
  });

  it("finds the SEO problems", () => {
    expect(issue("seo.title.weak")?.affected).toEqual(expect.arrayContaining(["/", "/about"]));
    expect(issue("seo.description.missing")?.affected).toEqual(expect.arrayContaining(["/", "/about"]));
    expect(issue("seo.h1.multiple")?.affected).toEqual(["/"]);
    expect(issue("seo.robots.missing")).toBeDefined();
    expect(issue("seo.sitemap.missing")).toBeDefined();
    expect(issue("seo.schema.business")).toBeDefined();
    expect(issue("seo.content.thin")?.affected).toEqual(["/about"]);
    expect(issue("seo.viewport.missing")?.affected).toEqual(["/"]);
  });

  it("finds the security problems", () => {
    expect(issue("sec.exposed-files")?.severity).toBe("critical");
    expect(issue("sec.headers.leak")?.found).toContain("Apache/2.4.29");
    expect(issue("sec.cookies.flags")).toBeDefined();
    expect(issue("sec.libs.jquery")?.found).toContain("1.12.4");
    expect(issue("sec.generator.version")).toBeDefined();
    expect(result.scores.security).toBeLessThanOrEqual(40); // critical caps the score
  });

  it("does not flag what is already fine", () => {
    // /cakes has a long enough body and its own h1; it must not be called thin.
    expect(issue("seo.content.thin")?.affected).not.toContain("/cakes");
  });

  it("infers the business profile from the site", () => {
    expect(result.profile.schemaType).toBe("Bakery");
    expect(result.profile.phone).toBe("+919812345678");
    expect(result.profile.sameAs).toContain("https://instagram.com/sharmabakery");
  });

  it("generates fixes that only add or narrowly replace", () => {
    const kinds = new Set(result.fixes.map((f) => f.kind));
    expect(kinds).toContain("set-title");
    expect(kinds).toContain("serve-file");
    expect(kinds).toContain("block-path");
    const homeTitle = result.fixes.find((f) => f.kind === "set-title" && f.path === "/");
    expect(homeTitle?.kind === "set-title" ? homeTitle.value.length : 99).toBeLessThanOrEqual(60);
    // Every auto-fix issue except ones that need judgment has at least one fix
    for (const i of result.issues.filter((x) => x.autoFix)) {
      if (["seo.images.alt"].includes(i.id)) continue;
      expect(result.fixes.some((f) => f.issueId === i.id), i.id).toBe(true);
    }
    // Owner-only issues never get a fix applied silently
    for (const i of result.issues.filter((x) => !x.autoFix)) {
      expect(result.fixes.some((f) => f.issueId === i.id), i.id).toBe(false);
    }
  });

  it("writes structured data that cannot break out of its script tag", () => {
    const schema = result.fixes.find((f) => f.issueId === "seo.schema.business");
    expect(schema && "html" in schema ? schema.html : "").not.toMatch(/<\/script>[\s\S]*<\/script>/);
  });

  it("keeps alt text honest: skips meaningless names, empties icons", () => {
    const alts = result.fixes.filter((f) => f.issueId === "seo.images.alt").map((f) => ("value" in f ? f.value : null));
    expect(alts).toContain("Chocolate truffle cake");
    expect(alts).toContain(""); // the 16px icon is decorative
    expect(alts.some((a) => a?.toLowerCase().includes("img"))).toBe(false);
  });
});

describe("copy rules", () => {
  it("fits words without cutting mid-word", () => {
    expect(fitWords("Chocolate truffle cakes and pastries in Delhi", 20)).toBe("Chocolate truffle");
  });
  it("returns null for camera file names", () => {
    expect(writeAlt("https://x.com/IMG_2034.jpg", null, null)).toBeNull();
    expect(writeAlt("https://x.com/DSC-0001-scaled.jpeg", null, null)).toBeNull();
  });
  it("builds a homepage title from brand and category", () => {
    const page = { path: "/", h1s: ["Welcome"], headings: [], og: {} } as never;
    expect(writeTitle(page, { name: "Sharma Bakery", category: "bakery" } as never)).toBe("Sharma Bakery – Bakery");
  });
});

describe("robots.txt", () => {
  it("applies the * group and longest-match rule", () => {
    const r = parseRobots("User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin\nAllow: /admin/public\nSitemap: https://x.com/s.xml");
    expect(isAllowed(r, "/admin/secret")).toBe(false);
    expect(isAllowed(r, "/admin/public/a")).toBe(true);
    expect(isAllowed(r, "/")).toBe(true);
    expect(r.sitemaps).toEqual(["https://x.com/s.xml"]);
    expect(disallowsEverything(parseRobots("User-agent: *\nDisallow: /"))).toBe(true);
  });
});
