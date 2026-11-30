// URL normalization. Pure functions, safe to use on client and server.

const TRACKING_PARAMS = /^(utm_[a-z]+|gclid|fbclid|msclkid|mc_cid|mc_eid|_ga|ref)$/i;

export class InvalidUrlError extends Error {}

/**
 * Turns whatever the user typed into a clean absolute URL.
 * "SharmaBakery.in" -> "https://sharmabakery.in/"
 */
export function normalizeInputUrl(raw: string): URL {
  const trimmed = raw.trim();
  if (!trimmed) throw new InvalidUrlError("Enter a website address.");
  if (trimmed.length > 2048) throw new InvalidUrlError("That address is too long.");

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new InvalidUrlError("That doesn't look like a website address.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new InvalidUrlError("Only http and https addresses can be scanned.");
  }
  if (url.username || url.password) {
    throw new InvalidUrlError("Remove the username or password from the address.");
  }
  const host = url.hostname;
  const isIpLiteral = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[");
  if (!isIpLiteral && (!host.includes(".") || host.endsWith("."))) {
    throw new InvalidUrlError("Enter a full domain, like yourbusiness.com.");
  }
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
  }
  return url;
}

/** The identity of a site: lowercase host without a leading "www.". */
export function siteKey(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, "");
}

/** Canonical form of a page URL used for de-duplicating crawled pages. */
export function canonicalPageUrl(url: URL): string {
  const u = new URL(url.toString());
  u.hash = "";
  for (const key of [...u.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(key)) u.searchParams.delete(key);
  }
  u.searchParams.sort();
  if (u.pathname !== "/" && u.pathname.endsWith("/")) u.pathname = u.pathname.slice(0, -1);
  return u.toString();
}

export function sameSite(a: URL, b: URL): boolean {
  return siteKey(a) === siteKey(b);
}
