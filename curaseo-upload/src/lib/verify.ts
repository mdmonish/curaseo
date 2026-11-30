import dns from "node:dns/promises";
import { randomBytes } from "node:crypto";
import * as cheerio from "cheerio";
import { safeFetch } from "@/lib/security/safe-fetch";
import { siteKey } from "@/lib/url";

/**
 * Domain ownership verification, the same three ways Google Search Console
 * offers. Any one is enough. Proof must come from the site's own host: a
 * homepage that redirects to another domain doesn't count.
 */

export const VERIFY_META = "seo-platform-verify";
export const VERIFY_FILE = "/.well-known/seo-platform-verify.txt";
export const verifyDnsName = (host: string) => `_seo-platform-verify.${host}`;

export type VerifyMethod = "dns" | "meta" | "file";

export function newVerifyToken(): string {
  return `spv-${randomBytes(16).toString("hex")}`;
}

export function matchTxt(records: string[][], token: string): boolean {
  return records.some((parts) => parts.join("").trim() === `${VERIFY_META}=${token}`);
}

export function matchMeta(html: string, token: string): boolean {
  const $ = cheerio.load(html);
  return $(`meta[name="${VERIFY_META}"]`).toArray().some((el) => ($(el).attr("content") ?? "").trim() === token);
}

export function matchFile(body: string, token: string): boolean {
  return body.split(/\r?\n/).some((line) => line.trim() === token);
}

export async function checkOwnership(
  siteUrl: string,
  token: string,
  allowPrivate = false,
): Promise<{ method: VerifyMethod | null; tried: { method: VerifyMethod; result: string }[] }> {
  const url = new URL(siteUrl);
  const host = siteKey(url);
  const tried: { method: VerifyMethod; result: string }[] = [];
  const sameSite = (u: string) => siteKey(new URL(u)) === host;

  // 1. DNS TXT record
  try {
    const records = await dns.resolveTxt(verifyDnsName(host));
    if (matchTxt(records, token)) return { method: "dns", tried: [...tried, { method: "dns", result: "Found" }] };
    tried.push({ method: "dns", result: "Record found, but the value doesn't match" });
  } catch {
    tried.push({ method: "dns", result: "No TXT record yet (new records can take up to an hour to appear)" });
  }

  // 2. File in /.well-known
  try {
    const res = await safeFetch(new URL(VERIFY_FILE, url.origin), { allowPrivate, maxBytes: 4096, timeoutMs: 10_000 });
    if (res.status === 200 && sameSite(res.url) && matchFile(res.body, token)) {
      return { method: "file", tried: [...tried, { method: "file", result: "Found" }] };
    }
    tried.push({ method: "file", result: res.status === 200 ? "File found, but it doesn't contain the code" : `File not found (HTTP ${res.status})` });
  } catch {
    tried.push({ method: "file", result: "Couldn't reach the file" });
  }

  // 3. Meta tag on the homepage
  try {
    const res = await safeFetch(new URL("/", url.origin), { allowPrivate, timeoutMs: 15_000 });
    if (res.status === 200 && sameSite(res.url) && matchMeta(res.body, token)) {
      return { method: "meta", tried: [...tried, { method: "meta", result: "Found" }] };
    }
    tried.push({ method: "meta", result: sameSite(res.url) ? "Tag not found on the homepage" : "Homepage redirects to a different domain" });
  } catch {
    tried.push({ method: "meta", result: "Couldn't load the homepage" });
  }

  return { method: null, tried };
}
