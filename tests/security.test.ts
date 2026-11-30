import { describe, it, expect, beforeAll, afterAll } from "vitest";
import os from "node:os";
import { isPublicIp } from "@/lib/security/ip";
import { assertAllowedUrl, safeFetch, BlockedTargetError } from "@/lib/security/safe-fetch";
import { rateLimit } from "@/lib/security/rate-limit";
import { normalizeInputUrl, siteKey, InvalidUrlError } from "@/lib/url";
import { startFixtureSite } from "./fixture-site";

describe("isPublicIp", () => {
  it.each([
    "127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.1.1", "169.254.169.254", "100.64.0.1",
    "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "64:ff9b::7f00:1",
  ])("refuses %s", (ip) => expect(isPublicIp(ip)).toBe(false));
  it.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"])("allows %s", (ip) => expect(isPublicIp(ip)).toBe(true));
  it("refuses garbage", () => expect(isPublicIp("not-an-ip")).toBe(false));
});

describe("assertAllowedUrl", () => {
  const bad = [
    "file:///etc/passwd", "ftp://example.com", "http://127.0.0.1/", "http://[::1]/", "http://169.254.169.254/latest/meta-data",
    "http://localhost/", "http://admin.localhost/", "http://example.com:22/", "http://user:pass@example.com/", "http://metadata.google.internal/",
  ];
  it.each(bad)("blocks %s", (u) => expect(() => assertAllowedUrl(new URL(u))).toThrow(BlockedTargetError));
  it("allows a normal site", () => expect(() => assertAllowedUrl(new URL("https://example.com/page"))).not.toThrow());
});

describe("safeFetch connect-time DNS check", () => {
  let site: Awaited<ReturnType<typeof startFixtureSite>>;
  beforeAll(async () => (site = await startFixtureSite()));
  afterAll(() => site.close());

  it("refuses an IP literal pointing at this machine", async () => {
    await expect(safeFetch(site.origin)).rejects.toThrow(BlockedTargetError);
  });

  it("refuses a hostname that resolves to a private address (checked at connect time)", async () => {
    // The machine's own hostname resolves via /etc/hosts to a private IP.
    // Port 80, so only the DNS check inside the connection can stop it.
    const err = await safeFetch(`http://${os.hostname()}/`).catch((e) => e);
    expect(err).toBeInstanceOf(BlockedTargetError);
    expect(String(err.message)).toMatch(/private address/);
  });

  it("follows redirects but re-checks each hop", async () => {
    const res = await safeFetch(site.origin + "/", { allowPrivate: true });
    expect(res.status).toBe(200);
  });

  it("caps response size", async () => {
    const res = await safeFetch(site.origin + "/cakes", { allowPrivate: true, maxBytes: 100 });
    expect(res.truncated).toBe(true);
  });
});

describe("normalizeInputUrl", () => {
  it("adds https and strips tracking", () => {
    const u = normalizeInputUrl("  SharmaBakery.in/?utm_source=x&id=2#top ");
    expect(u.toString()).toBe("https://sharmabakery.in/?id=2");
    expect(siteKey(new URL("https://www.SharmaBakery.in"))).toBe("sharmabakery.in");
  });
  it.each(["", "javascript:alert(1)", "notadomain", "https://user:pw@x.com"])("rejects %j", (v) =>
    expect(() => normalizeInputUrl(v)).toThrow(InvalidUrlError),
  );
});

describe("rateLimit", () => {
  it("blocks after the limit and recovers after the window", () => {
    const t = 1_000_000;
    expect(rateLimit("k", 2, 60_000, t).ok).toBe(true);
    expect(rateLimit("k", 2, 60_000, t + 1).ok).toBe(true);
    expect(rateLimit("k", 2, 60_000, t + 2).ok).toBe(false);
    expect(rateLimit("k", 2, 60_000, t + 60_001).ok).toBe(true);
  });
});
