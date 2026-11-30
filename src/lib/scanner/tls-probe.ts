import tls from "node:tls";
import dns from "node:dns/promises";
import { isPublicIp } from "@/lib/security/ip";

/** Reads the certificate of host:443. Connects only to a verified public IP. */
export async function probeTls(host: string, allowPrivate = false) {
  try {
    const addrs = await dns.lookup(host, { all: true });
    const target = addrs.find((a) => allowPrivate || isPublicIp(a.address));
    if (!target) return { ok: false, daysLeft: null, protocol: null, error: "No public address" };
    return await new Promise<{ ok: boolean; daysLeft: number | null; protocol: string | null; error: string | null }>((resolve) => {
      const socket = tls.connect({ host: target.address, port: 443, servername: host, timeout: 8000 }, () => {
        const cert = socket.getPeerCertificate();
        const daysLeft = cert?.valid_to ? Math.floor((new Date(cert.valid_to).getTime() - Date.now()) / 86_400_000) : null;
        resolve({
          ok: socket.authorized,
          daysLeft,
          protocol: socket.getProtocol(),
          error: socket.authorized ? null : String(socket.authorizationError ?? "Certificate not trusted"),
        });
        socket.end();
      });
      socket.on("timeout", () => {
        socket.destroy();
        resolve({ ok: false, daysLeft: null, protocol: null, error: "TLS connection timed out" });
      });
      socket.on("error", (e) => resolve({ ok: false, daysLeft: null, protocol: null, error: e.message }));
    });
  } catch (e) {
    return { ok: false, daysLeft: null, protocol: null, error: (e as Error).message };
  }
}

/** SPF / DMARC presence, only meaningful when the domain receives email (has MX). */
export async function probeEmailDns(domain: string) {
  try {
    const mx = await dns.resolveMx(domain).catch(() => []);
    if (mx.length === 0) return { hasMx: false, spf: false, dmarc: false };
    const txt = (await dns.resolveTxt(domain).catch(() => [])).map((r) => r.join(""));
    const dmarc = (await dns.resolveTxt(`_dmarc.${domain}`).catch(() => [])).map((r) => r.join(""));
    return {
      hasMx: true,
      spf: txt.some((t) => t.toLowerCase().startsWith("v=spf1")),
      dmarc: dmarc.some((t) => t.toLowerCase().startsWith("v=dmarc1")),
    };
  } catch {
    return null;
  }
}
