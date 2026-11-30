import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword, passwordProblem } from "@/lib/auth/password";
import { safeNext } from "@/lib/auth/redirect";
import { matchTxt, matchMeta, matchFile, newVerifyToken } from "@/lib/verify";
import { ProfileInput } from "@/lib/profile-schema";
import { generateFixes } from "@/lib/fixes/generate";
import type { SiteFacts, Issue, BusinessProfile } from "@/lib/scanner/types";

describe("passwords", () => {
  it("hashes with a random salt and verifies", async () => {
    const a = await hashPassword("correct horse battery");
    const b = await hashPassword("correct horse battery");
    expect(a).not.toBe(b);
    expect(a.startsWith("scrypt$32768$8$1$")).toBe(true);
    expect(await verifyPassword("correct horse battery", a)).toBe(true);
    expect(await verifyPassword("correct horse batterY", a)).toBe(false);
    expect(await verifyPassword("x", "garbage")).toBe(false);
  });
  it("rejects weak passwords", () => {
    expect(passwordProblem("short")).toMatch(/10 characters/);
    expect(passwordProblem("password123")).toMatch(/common/);
    expect(passwordProblem("aaaaaaaaaaaa")).toMatch(/easy/);
    expect(passwordProblem("rahulmehta-bakery", "rahulmehta@x.com")).toMatch(/email/);
    expect(passwordProblem("a long phrase with words")).toBeNull();
  });
});

describe("safeNext (open redirect protection)", () => {
  it.each([
    ["https://evil.com", "/sites"], ["//evil.com", "/sites"], ["/\\evil.com", "/sites"], ["javascript:alert(1)", "/sites"],
    ["/sites/abc?x=1", "/sites/abc?x=1"], ["/?url=a.com", "/?url=a.com"], [undefined, "/sites"], ["/a\r\nSet-Cookie: x", "/sites"],
  ])("%s -> %s", (input, out) => expect(safeNext(input as string | undefined)).toBe(out));
});

describe("ownership verification matching", () => {
  const t = newVerifyToken();
  it("makes unguessable tokens", () => expect(t).toMatch(/^spv-[0-9a-f]{32}$/));
  it("matches only the exact DNS value", () => {
    expect(matchTxt([["seo-platform-verify=", t]], t)).toBe(true); // long TXT records arrive split
    expect(matchTxt([[`seo-platform-verify=${t}x`]], t)).toBe(false);
    expect(matchTxt([[t]], t)).toBe(false);
  });
  it("matches the meta tag by name and exact content", () => {
    expect(matchMeta(`<head><meta name="seo-platform-verify" content=" ${t} "></head>`, t)).toBe(true);
    expect(matchMeta(`<head><meta name="description" content="${t}"></head>`, t)).toBe(false);
    expect(matchMeta(`<body>${t}</body>`, t)).toBe(false); // token in page text doesn't count
  });
  it("matches the file by whole line", () => {
    expect(matchFile(`${t}\n`, t)).toBe(true);
    expect(matchFile(`prefix ${t}`, t)).toBe(false);
  });
});

describe("business profile input", () => {
  it("accepts a valid profile and turns blanks into null", () => {
    const r = ProfileInput.parse({ name: " Sharma Bakery ", schemaType: "Bakery", phone: "+91 98123 45678", email: "", address: "", city: "New Delhi" });
    expect(r).toEqual({ name: "Sharma Bakery", schemaType: "Bakery", phone: "+91 98123 45678", email: null, address: null, city: "New Delhi" });
  });
  it("rejects bad values and unknown fields", () => {
    expect(ProfileInput.safeParse({ name: "", schemaType: "Bakery" }).success).toBe(false);
    expect(ProfileInput.safeParse({ name: "X", schemaType: "Spaceship" }).success).toBe(false);
    expect(ProfileInput.safeParse({ name: "X", schemaType: "Bakery", phone: "<script>" }).success).toBe(false);
    expect(ProfileInput.safeParse({ name: "X", schemaType: "Bakery", ownerId: "someone-else" }).success).toBe(false);
  });
});

describe("confirmed profile flows into structured data", () => {
  it("includes the confirmed address and escapes script-breaking text", () => {
    const facts = { preferredOrigin: "https://a.in", finalUrl: "https://a.in/", pages: [], headers: {}, redirectChain: [], robots: { exists: true, body: null, disallowAll: false, sitemaps: [] }, sitemap: { exists: true, url: null, urlCount: 0 } } as unknown as SiteFacts;
    const issues = [{ id: "seo.schema.business", autoFix: true, affected: ["*"] }] as Issue[];
    const profile: BusinessProfile = { name: "Sharma </script><script>alert(1)</script>", schemaType: "Bakery", category: "bakery", phone: null, email: null, address: "12 Central Market", city: "New Delhi", logo: null, sameAs: [] };
    const fix = generateFixes(facts, issues, profile).find((f) => f.kind === "head-tag");
    const html = fix && fix.kind === "head-tag" ? fix.html : "";
    expect(html).toContain('"addressLocality": "New Delhi"');
    expect(html.match(/<\/script>/g)?.length).toBe(1); // only the real closing tag
  });
});
