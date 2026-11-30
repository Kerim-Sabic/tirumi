/**
 * Which webhook addresses the dispatcher will call (docs/connectors/pos-api.md, "Webhook addresses").
 *
 * A restaurant manager types the address; the dispatcher must not be a way to reach the function runtime's
 * own loopback, the venue's private network, or a link-local metadata service. This file refuses a target
 * by its text (scheme, host name, IP literal). It does NOT resolve names: a public DNS name that resolves to
 * a private address is not caught here (the operators section says so).
 *
 * Refused unless the caller allows local targets (CONNECTOR_ALLOW_LOCAL=1, for development and tests):
 *  - any scheme but https
 *  - localhost, *.localhost, *.local, *.internal, *.localdomain, and a single-label host (no dot)
 *  - IPv4: 0/8, 10/8, 100.64/10, 127/8, 169.254/16, 172.16/12, 192.0.0/24, 192.0.2/24, 192.168/16,
 *    198.18/15, 198.51.100/24, 203.0.113/24, and 224/4 and up (multicast, reserved, broadcast)
 *  - IPv6: ::, ::1, IPv4-mapped / IPv4-compatible / NAT64 addresses whose IPv4 part is refused, fc00::/7,
 *    fe80::/10, fec0::/10, ff00::/8, 2001:db8::/32
 *
 * Host names are compared lower-case, with a trailing dot removed. The WHATWG URL parser already turns
 * forms such as 0x7f.1 or 2130706433 into dotted decimal, so the IPv4 check sees the canonical address.
 */

export const TARGET_REFUSED = 'The webhook address is not a public https address';

function isPrivateV4(a: number, b: number, c: number): boolean {
  if (a === 0 || a === 10 || a === 127) return true;               // 0/8, 10/8, 127/8
  if (a === 100 && (b & 0xc0) === 64) return true;                  // 100.64/10 shared address space
  if (a === 169 && b === 254) return true;                          // 169.254/16 link-local (metadata)
  if (a === 172 && (b & 0xf0) === 16) return true;                  // 172.16/12
  if (a === 192 && b === 168) return true;                          // 192.168/16
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;    // 192.0.0/24, 192.0.2/24 (TEST-NET-1)
  if (a === 198 && (b & 0xfe) === 18) return true;                  // 198.18/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true;              // 198.51.100/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true;               // 203.0.113/24 (TEST-NET-3)
  if (a >= 224) return true;                                        // multicast, reserved, broadcast
  return false;
}

/** Parses an IPv6 literal (without brackets) into eight 16-bit groups, or null. */
export function parseIPv6(input: string): number[] | null {
  let s = input.toLowerCase();
  // An IPv4 tail (::ffff:1.2.3.4) becomes two hex groups.
  const tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (tail) {
    const o = tail[2].split('.').map(Number);
    if (o.some((x) => x > 255)) return null;
    s = `${tail[1]}${((o[0] << 8) | o[1]).toString(16)}:${((o[2] << 8) | o[3]).toString(16)}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const groups = (x: string) => (x === '' ? [] : x.split(':'));
  const head = groups(halves[0]);
  const rest = halves.length === 2 ? groups(halves[1]) : [];
  let all: string[];
  if (halves.length === 2) {
    const fill = 8 - head.length - rest.length;
    if (fill < 1) return null;
    all = [...head, ...Array<string>(fill).fill('0'), ...rest];
  } else {
    all = head;
  }
  if (all.length !== 8) return null;
  const nums = all.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  return nums.some((n) => Number.isNaN(n)) ? null : nums;
}

function ipv6Refused(g: number[]): boolean {
  const zeros = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);
  const v4 = () => isPrivateV4(g[6] >> 8, g[6] & 0xff, g[7] >> 8);
  if (zeros(0, 8)) return true;                                     // ::
  if (zeros(0, 7) && g[7] === 1) return true;                       // ::1
  if (zeros(0, 5) && g[5] === 0xffff) return v4();                  // ::ffff:a.b.c.d (IPv4-mapped)
  if (zeros(0, 6)) return v4();                                     // ::a.b.c.d (IPv4-compatible, old)
  if (g[0] === 0x64 && g[1] === 0xff9b && zeros(2, 6)) return v4(); // 64:ff9b::/96 (NAT64)
  if ((g[0] & 0xfe00) === 0xfc00) return true;                      // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true;                      // fe80::/10 link-local
  if ((g[0] & 0xffc0) === 0xfec0) return true;                      // fec0::/10 site-local (old)
  if ((g[0] & 0xff00) === 0xff00) return true;                      // ff00::/8 multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true;              // 2001:db8::/32 documentation
  return false;
}

/** null when the address may be called; otherwise TARGET_REFUSED. */
export function webhookTargetProblem(raw: string, allowLocal = false): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return TARGET_REFUSED;
  }
  if (allowLocal) {
    return u.protocol === 'https:' || u.protocol === 'http:' ? null : TARGET_REFUSED;
  }
  if (u.protocol !== 'https:') return TARGET_REFUSED;
  let host = u.hostname.toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (host.endsWith('.')) host = host.slice(0, -1);
  if (!host) return TARGET_REFUSED;

  if (host.includes(':')) {
    const g = parseIPv6(host);
    return !g || ipv6Refused(g) ? TARGET_REFUSED : null;
  }
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (v4) {
    const o = v4.slice(1).map(Number);
    if (o.some((x) => x > 255)) return TARGET_REFUSED;
    return isPrivateV4(o[0], o[1], o[2]) ? TARGET_REFUSED : null;
  }
  if (host === 'localhost' || /(^|\.)localhost$/.test(host)) return TARGET_REFUSED;
  if (/\.(local|internal|localdomain)$/.test(host)) return TARGET_REFUSED;
  if (!host.includes('.')) return TARGET_REFUSED;                   // a single label is not a public name
  return null;
}
