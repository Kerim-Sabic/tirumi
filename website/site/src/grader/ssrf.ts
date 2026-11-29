/**
 * URL validation and the address guard (SSRF protection) for the website check.
 *
 * Every outbound request the check makes (the page, every redirect hop, robots.txt,
 * sitemap.xml, llms.txt, the PageSpeed call's target) goes through normaliseUrl()
 * and resolvePublic() first. safe-fetch.ts then connects to the exact address
 * resolvePublic() approved, so a second DNS answer (DNS rebinding) cannot sneak in.
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { GraderError } from './errors.ts';

export const MAX_URL_LENGTH = 2048;

export interface ResolvedAddress { address: string; family: 4 | 6 }
/** Returns every A and AAAA address of a hostname. Injected in tests. */
export type Resolver = (hostname: string) => Promise<ResolvedAddress[]>;

export interface GuardOptions {
  /** Test/local-runner only: allow loopback and private addresses and any port. The Netlify handlers never set it. */
  allowPrivate?: boolean;
  resolver?: Resolver;
  /**
   * Test-only: after an address passes the guard, open the socket to this host/port
   * instead (lets a test treat a hop as public yet serve it from a local server).
   * The Netlify handlers never set it.
   */
  connectOverride?: { address: string; port: number };
}

export const systemResolver: Resolver = async (hostname) => {
  try {
    const all = await lookup(hostname, { all: true, verbatim: true });
    return all.map((a) => ({ address: a.address, family: a.family === 6 ? 6 : 4 }));
  } catch {
    throw new GraderError('unreachable');
  }
};

/** Hostnames that never point at the public internet. */
const BLOCKED_NAMES = ['localhost', 'localdomain'];
const BLOCKED_SUFFIXES = ['.localhost', '.localdomain', '.internal', '.local', '.home.arpa'];

export function isBlockedHostname(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (BLOCKED_NAMES.includes(h)) return true;
  return BLOCKED_SUFFIXES.some((s) => h.endsWith(s));
}

/**
 * Accepts what a visitor types ("example.com", "https://Example.com/menu#top") and
 * returns the normalised address: http/https only, no credentials, default port only,
 * lowercase host without a trailing dot, no fragment, path at least "/".
 * Throws GraderError('invalid_url').
 */
export function normaliseUrl(input: string, opts: GuardOptions = {}): URL {
  if (typeof input !== 'string') throw new GraderError('invalid_url');
  let s = input.trim();
  if (!s || s.length > MAX_URL_LENGTH) throw new GraderError('invalid_url');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    // a bare domain; but refuse "mailto:x", "javascript:x" and the like outright
    if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) && !/^[^:/]+:\d+(\/|$)/.test(s)) throw new GraderError('invalid_url');
    s = 'https://' + s;
  }
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new GraderError('invalid_url');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new GraderError('invalid_url');
  if (u.username || u.password) throw new GraderError('invalid_url');
  // the URL parser drops a default port (80 for http, 443 for https); anything left is non-default
  if (u.port !== '' && !opts.allowPrivate) throw new GraderError('invalid_url');
  let host = u.hostname.replace(/\.$/, '');
  if (!host) throw new GraderError('invalid_url');
  u.hostname = host;
  host = u.hostname;
  const bare = host.startsWith('[') ? host.slice(1, -1) : host;
  // one-label names ("router", "intranet") are never public websites
  if (!opts.allowPrivate && !isIP(bare) && isBlockedHostname(host)) throw new GraderError('blocked_address');
  if (!isIP(bare) && !host.includes('.') && !opts.allowPrivate) throw new GraderError('invalid_url');
  u.hash = '';
  if (!u.pathname) u.pathname = '/';
  if (u.href.length > MAX_URL_LENGTH) throw new GraderError('invalid_url');
  return u;
}

// ---------------------------------------------------------------- IPv4

function v4ToInt(ip: string): number {
  const p = ip.split('.').map(Number);
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

/** [network, prefix length] */
const V4_BLOCKED: Array<[string, number]> = [
  ['0.0.0.0', 8], // "this network"
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, incl. 169.254.169.254 cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // TEST-NET-1
  ['192.88.99.0', 24], // 6to4 relay anycast (deprecated)
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // TEST-NET-2
  ['203.0.113.0', 24], // TEST-NET-3
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved, incl. 255.255.255.255 broadcast
];
const V4_RANGES = V4_BLOCKED.map(([net, len]) => {
  const mask = len === 0 ? 0 : (0xffffffff << (32 - len)) >>> 0;
  return { net: (v4ToInt(net) & mask) >>> 0, mask };
});

export function isBlockedIPv4(ip: string): boolean {
  const n = v4ToInt(ip);
  return V4_RANGES.some((r) => ((n & r.mask) >>> 0) === r.net);
}

// ---------------------------------------------------------------- IPv6

/** 16 bytes, or null if not a valid IPv6 address. Accepts an embedded IPv4 tail and a %zone. */
export function parseIPv6(input: string): number[] | null {
  let s = input.replace(/^\[|\]$/g, '');
  const zone = s.indexOf('%');
  if (zone >= 0) s = s.slice(0, zone);
  if (isIP(s) !== 6) return null;
  let tail: number[] = [];
  const lastColon = s.lastIndexOf(':');
  const last = s.slice(lastColon + 1);
  if (last.includes('.')) {
    tail = last.split('.').map(Number);
    s = s.slice(0, lastColon + 1) + '0:0';
  }
  const [head, rest] = s.includes('::') ? s.split('::') : [s, null];
  const h = head ? head.split(':') : [];
  const r = rest !== null && rest ? rest.split(':') : [];
  const fill = rest === null ? 0 : 8 - h.length - r.length;
  const groups = [...h, ...Array(fill).fill('0'), ...r].map((g) => parseInt(g, 16));
  if (groups.length !== 8 || groups.some((g) => Number.isNaN(g))) return null;
  const bytes = groups.flatMap((g) => [g >> 8, g & 0xff]);
  if (tail.length === 4) bytes.splice(12, 4, ...tail);
  return bytes;
}

const v4Of = (b: number[], at: number) => `${b[at]}.${b[at + 1]}.${b[at + 2]}.${b[at + 3]}`;
const zero = (b: number[], from: number, to: number) => b.slice(from, to).every((x) => x === 0);

export function isBlockedIPv6(ip: string): boolean {
  const b = parseIPv6(ip);
  if (!b) return true; // unparseable: refuse
  // ::/96 covers :: (unspecified), ::1 (loopback) and the deprecated IPv4-compatible form
  if (zero(b, 0, 12)) return true;
  // ::ffff:0:0/96 IPv4-mapped: judge the embedded IPv4
  if (zero(b, 0, 10) && b[10] === 0xff && b[11] === 0xff) return isBlockedIPv4(v4Of(b, 12));
  // 64:ff9b::/96 NAT64: judge the embedded IPv4; 64:ff9b:1::/48 local-use NAT64: refuse
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b) {
    if (zero(b, 4, 12)) return isBlockedIPv4(v4Of(b, 12));
    return true;
  }
  // 2002::/16 6to4: judge the embedded IPv4
  if (b[0] === 0x20 && b[1] === 0x02) return isBlockedIPv4(v4Of(b, 2));
  // 2001:0::/32 Teredo (tunnels to arbitrary IPv4): refuse
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x00 && b[3] === 0x00) return true;
  // 2001:db8::/32 documentation
  if (b[0] === 0x20 && b[1] === 0x01 && b[2] === 0x0d && b[3] === 0xb8) return true;
  // 100::/64 discard-only
  if (b[0] === 0x01 && b[1] === 0x00 && zero(b, 2, 8)) return true;
  // fc00::/7 unique local (incl. fd00:ec2::254, the AWS metadata address)
  if ((b[0] & 0xfe) === 0xfc) return true;
  // fe80::/10 link-local (and the old fec0::/10 site-local)
  if (b[0] === 0xfe && (b[1] & 0x80) === 0x80) return true;
  // ff00::/8 multicast
  if (b[0] === 0xff) return true;
  return false;
}

/** True for any IP literal in a private, loopback, link-local, reserved or metadata range. */
export function isBlockedIp(ip: string): boolean {
  const bare = ip.replace(/^\[|\]$/g, '');
  const v = isIP(bare.split('%')[0]);
  if (v === 4) return isBlockedIPv4(bare);
  if (v === 6) return isBlockedIPv6(bare);
  return true;
}

/**
 * Resolves the host of an already normalised URL and returns the address to connect to.
 * Refuses (blocked_address) if the host is a blocked name, a blocked IP literal, or if ANY
 * of its A/AAAA records is blocked. DNS failure or no records: unreachable.
 */
export async function resolvePublic(u: URL, opts: GuardOptions = {}): Promise<ResolvedAddress> {
  const host = u.hostname.startsWith('[') ? u.hostname.slice(1, -1) : u.hostname;
  const literal = isIP(host);
  if (literal) {
    if (!opts.allowPrivate && isBlockedIp(host)) throw new GraderError('blocked_address');
    return { address: host, family: literal === 6 ? 6 : 4 };
  }
  if (!opts.allowPrivate && isBlockedHostname(host)) throw new GraderError('blocked_address');
  const resolver = opts.resolver ?? systemResolver;
  let addrs: ResolvedAddress[];
  try {
    addrs = await resolver(host);
  } catch (e) {
    if (e instanceof GraderError) throw e;
    throw new GraderError('unreachable');
  }
  if (!addrs.length) throw new GraderError('unreachable');
  for (const a of addrs) {
    if (!isIP(a.address)) throw new GraderError('blocked_address');
    if (!opts.allowPrivate && isBlockedIp(a.address)) throw new GraderError('blocked_address');
  }
  // prefer IPv4: Lambda-style hosts often have no IPv6 route
  return addrs.find((a) => a.family === 4) ?? addrs[0];
}
