import dns from "node:dns";
import type { LookupAddress } from "node:dns";
import { Agent, fetch as undiciFetch } from "undici";
import { isPublicIp } from "./ip";

/**
 * SSRF-safe HTTP client for fetching user-supplied URLs.
 *
 * Defences:
 *  1. Only http/https, only ports 80/443.
 *  2. IP literals in the URL are checked before connecting.
 *  3. DNS is resolved inside the connection itself (custom lookup) and every
 *     resolved address must be public. Because the check happens at connect
 *     time on the address actually used, DNS rebinding cannot swap in an
 *     internal IP between "check" and "use".
 *  4. Redirects are followed manually and each hop is re-validated.
 *  5. Hard limits on time, response size and number of redirects.
 */

export class BlockedTargetError extends Error {}

export interface SafeFetchOptions {
  allowPrivate?: boolean;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  method?: "GET" | "HEAD";
  userAgent?: string;
}

export interface SafeResponse {
  url: string;
  status: number;
  headers: Record<string, string>;
  setCookies: string[];
  body: string;
  bytes: number;
  truncated: boolean;
  redirects: { url: string; status: number }[];
  ttfbMs: number;
  totalMs: number;
}

export const USER_AGENT = "SEOPlatformBot/0.1 (+https://example.com/bot)";

function makeAgent(allowPrivate: boolean): Agent {
  const lookup = (
    hostname: string,
    options: dns.LookupOptions,
    callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
  ) => {
    dns.lookup(hostname, { all: true }, (err, addresses) => {
      if (err) return callback(err, "", 0);
      const list = addresses as LookupAddress[];
      const bad = list.find((a) => !isPublicIp(a.address));
      if (bad && !allowPrivate) {
        return callback(new BlockedTargetError(`Refused to connect to a private address for ${hostname}`), "", 0);
      }
      if (options?.all) return callback(null, list);
      const first = list[0];
      if (!first) return callback(new Error(`No address for ${hostname}`), "", 0);
      callback(null, first.address, first.family);
    });
  };
  return new Agent({
    connect: { lookup: lookup as never, timeout: 10_000 },
    headersTimeout: 15_000,
    bodyTimeout: 15_000,
  });
}

const agents = new Map<boolean, Agent>();
function agentFor(allowPrivate: boolean): Agent {
  let a = agents.get(allowPrivate);
  if (!a) agents.set(allowPrivate, (a = makeAgent(allowPrivate)));
  return a;
}

export function assertAllowedUrl(url: URL, allowPrivate = false): void {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BlockedTargetError(`Protocol ${url.protocol} is not allowed`);
  }
  if (url.username || url.password) throw new BlockedTargetError("Credentials in URLs are not allowed");
  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  if (!allowPrivate && port !== 80 && port !== 443) {
    throw new BlockedTargetError(`Port ${port} is not allowed`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIpLiteral(host) && !allowPrivate && !isPublicIp(host)) {
    throw new BlockedTargetError("Private or reserved IP addresses are not allowed");
  }
  if (!allowPrivate && (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local"))) {
    throw new BlockedTargetError("Local hostnames are not allowed");
  }
}

function isIpLiteral(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");
}

export async function safeFetch(input: string | URL, opts: SafeFetchOptions = {}): Promise<SafeResponse> {
  const {
    allowPrivate = false,
    timeoutMs = 15_000,
    maxBytes = 5 * 1024 * 1024,
    maxRedirects = 5,
    method = "GET",
    userAgent = USER_AGENT,
  } = opts;

  const started = performance.now();
  const signal = AbortSignal.timeout(timeoutMs);
  const redirects: { url: string; status: number }[] = [];
  let current = new URL(input);

  for (let hop = 0; ; hop++) {
    assertAllowedUrl(current, allowPrivate);
    const res = await undiciFetch(current, {
      method,
      redirect: "manual",
      signal,
      dispatcher: agentFor(allowPrivate),
      headers: {
        "user-agent": userAgent,
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "en",
      },
    }).catch((e: unknown) => {
      // undici wraps connect errors as "fetch failed"; surface our block reason.
      const cause = (e as { cause?: unknown })?.cause;
      throw cause instanceof BlockedTargetError ? cause : e;
    });
    const ttfbMs = Math.round(performance.now() - started);

    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await res.body?.cancel();
      if (hop >= maxRedirects) throw new BlockedTargetError("Too many redirects");
      redirects.push({ url: current.toString(), status: res.status });
      current = new URL(res.headers.get("location")!, current);
      continue;
    }

    // Read the body with a hard size cap.
    let bytes = 0;
    let truncated = false;
    const chunks: Uint8Array[] = [];
    if (method === "GET" && res.body) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > maxBytes) {
          truncated = true;
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    }
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      if (k !== "set-cookie") headers[k] = v;
    });
    return {
      url: current.toString(),
      status: res.status,
      headers,
      setCookies: res.headers.getSetCookie?.() ?? [],
      body: Buffer.concat(chunks).toString("utf8"),
      bytes,
      truncated,
      redirects,
      ttfbMs,
      totalMs: Math.round(performance.now() - started),
    };
  }
}
