/**
 * The only way the website check talks to other people's servers.
 *
 * - node:http/https, not global fetch, so we choose the address: a custom `lookup`
 *   hands the socket the IP that resolvePublic() validated (no DNS rebinding);
 *   SNI and the Host header stay the hostname.
 * - Redirects followed by hand (max 3), every hop re-normalised and re-validated.
 * - One deadline for the whole fetch including redirects (10 s by default).
 * - Byte cap on the decompressed body (gzip, br, deflate), checked while streaming.
 */
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import { isIP } from 'node:net';
import type { Readable } from 'node:stream';
import { GraderError } from './errors.ts';
import { normaliseUrl, resolvePublic, type GuardOptions, type ResolvedAddress } from './ssrf.ts';

export const USER_AGENT = 'tirumi-site-check (+https://tirumi.app/tools/website-check/)';
export const PAGE_MAX_BYTES = 2 * 1024 * 1024;
export const SIDE_MAX_BYTES = 512 * 1024;
export const FETCH_TIMEOUT_MS = 10_000;
export const MAX_REDIRECTS = 3;

export interface SafeFetchOptions extends GuardOptions {
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  accept?: string;
  /** over maxBytes: keep the first maxBytes and stop, instead of failing with too_large */
  truncate?: boolean;
}

export interface SafeResponse {
  url: string;
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  redirects: number;
  truncated?: boolean;
}

const REDIRECT = new Set([301, 302, 303, 307, 308]);

function decoderFor(encoding: string | undefined): zlib.Gunzip | zlib.BrotliDecompress | zlib.Inflate | null {
  const e = (encoding ?? '').trim().toLowerCase();
  if (e === 'gzip' || e === 'x-gzip') return zlib.createGunzip();
  if (e === 'br') return zlib.createBrotliDecompress();
  if (e === 'deflate') return zlib.createInflate();
  return null; // identity or unknown: take the bytes as they are
}

/** One request to one validated address; no redirect handling. */
function requestOnce(
  u: URL,
  addr: ResolvedAddress,
  opts: Required<Pick<SafeFetchOptions, 'maxBytes' | 'accept' | 'truncate'>> & Pick<SafeFetchOptions, 'connectOverride'>,
  signal: AbortSignal,
): Promise<SafeResponse> {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === 'https:' ? https : http;
    if (opts.connectOverride) addr = { address: opts.connectOverride.address, family: isIP(opts.connectOverride.address) === 6 ? 6 : 4 };
    const pinnedLookup = (_host: string, o: unknown, cb: (...args: unknown[]) => void) => {
      const all = typeof o === 'object' && o !== null && (o as { all?: boolean }).all;
      if (all) cb(null, [{ address: addr.address, family: addr.family }]);
      else cb(null, addr.address, addr.family);
    };
    let settled = false;
    const fail = (e: unknown) => {
      if (settled) return;
      settled = true;
      reject(e);
    };
    const req = mod.request(
      u,
      {
        method: 'GET',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: opts.accept,
          'Accept-Encoding': 'gzip, br, deflate',
          'Accept-Language': 'en,bs;q=0.8,*;q=0.5',
        },
        lookup: pinnedLookup as never,
        agent: false,
        ...(opts.connectOverride ? { port: opts.connectOverride.port } : {}),
        signal,
        // keep SNI as the hostname even though we connect to an IP
        ...(u.protocol === 'https:' && !isIP(u.hostname.replace(/^\[|\]$/g, '')) ? { servername: u.hostname } : {}),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (REDIRECT.has(status) || status < 200 || status >= 300) {
          // headers are all we need; do not read error or redirect bodies
          res.destroy();
          settled = true;
          resolve({ url: u.href, status, headers: res.headers, body: Buffer.alloc(0), redirects: 0 });
          return;
        }
        let stream: Readable = res;
        const dec = decoderFor(res.headers['content-encoding'] as string | undefined);
        if (dec) {
          res.on('error', (e) => dec.destroy(e));
          stream = res.pipe(dec);
        }
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on('data', (c: Buffer) => {
          size += c.length;
          if (size > opts.maxBytes) {
            // settle first: destroying the stream emits abort/error events synchronously
            if (opts.truncate && !settled) {
              chunks.push(c.subarray(0, c.length - (size - opts.maxBytes)));
              settled = true;
              resolve({ url: u.href, status, headers: res.headers, body: Buffer.concat(chunks), redirects: 0, truncated: true });
            } else fail(new GraderError('too_large'));
            res.destroy();
            stream.destroy();
            return;
          }
          chunks.push(c);
        });
        stream.on('end', () => {
          if (settled) return;
          settled = true;
          resolve({ url: u.href, status, headers: res.headers, body: Buffer.concat(chunks), redirects: 0 });
        });
        stream.on('error', (e) => fail(e));
        res.on('aborted', () => fail(new GraderError('unreachable')));
      },
    );
    req.on('error', (e) => fail(e));
    req.end();
  });
}

/**
 * GET a URL through the guard. Returns the final non-redirect response (any status:
 * callers decide what a 404 means). Throws GraderError: invalid_url, blocked_address,
 * unreachable, timeout, too_large, too_many_redirects.
 */
export async function safeFetch(input: string | URL, options: SafeFetchOptions = {}): Promise<SafeResponse> {
  const maxBytes = options.maxBytes ?? PAGE_MAX_BYTES;
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? MAX_REDIRECTS;
  const accept = options.accept ?? 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5';
  const guard: GuardOptions = { allowPrivate: options.allowPrivate, resolver: options.resolver };
  // (connectOverride is test-only; see GuardOptions)

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    let u = normaliseUrl(typeof input === 'string' ? input : input.href, guard);
    for (let hop = 0; ; hop++) {
      const addr = await resolvePublic(u, guard);
      if (timedOut) throw new GraderError('timeout');
      let res: SafeResponse;
      try {
        res = await requestOnce(u, addr, { maxBytes, accept, truncate: !!options.truncate, connectOverride: options.connectOverride }, controller.signal);
      } catch (e) {
        if (timedOut) throw new GraderError('timeout');
        if (e instanceof GraderError) throw e;
        throw new GraderError('unreachable');
      }
      if (REDIRECT.has(res.status) && res.headers.location) {
        if (hop >= maxRedirects) throw new GraderError('too_many_redirects');
        let next: URL;
        try {
          next = new URL(String(res.headers.location), u);
        } catch {
          throw new GraderError('unreachable');
        }
        u = normaliseUrl(next.href, guard); // re-validated on the next loop turn
        continue;
      }
      return { ...res, redirects: hop };
    }
  } finally {
    clearTimeout(timer);
  }
}

/** Charset from Content-Type, else from <meta charset> in the first 2 KB; utf-8 fallback. */
export function decodeBody(body: Buffer, contentType?: string): string {
  let label = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType ?? '')?.[1];
  if (!label) {
    const head = body.subarray(0, 2048).toString('latin1');
    label = /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(head)?.[1];
  }
  try {
    return new TextDecoder(label ?? 'utf-8').decode(body);
  } catch {
    return new TextDecoder('utf-8').decode(body);
  }
}
