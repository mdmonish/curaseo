import ipaddr from "ipaddr.js";

/**
 * True only for globally routable unicast addresses. Everything else
 * (loopback, private, link-local, cloud metadata 169.254.x, CGNAT,
 * multicast, reserved, documentation, NAT64, IPv4-mapped private) is refused.
 */
export function isPublicIp(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  let ip = ipaddr.parse(address);
  if (ip.kind() === "ipv6") {
    const v6 = ip as ipaddr.IPv6;
    if (v6.isIPv4MappedAddress()) ip = v6.toIPv4Address();
  }
  return ip.range() === "unicast";
}
