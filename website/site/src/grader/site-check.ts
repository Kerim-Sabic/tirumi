/**
 * runSiteCheck(): fetch a restaurant's page plus robots.txt, the sitemap and llms.txt
 * through the guard, then run the checks. No caching or rate limiting here (service.ts).
 */
import { gunzipSync } from 'node:zlib';
import type { SiteReport } from './contract.ts';
import { runSiteChecks } from './checks.ts';
import { GraderError } from './errors.ts';
import { decodeBody, safeFetch, SIDE_MAX_BYTES, type SafeResponse } from './safe-fetch.ts';
import { normaliseUrl, type GuardOptions } from './ssrf.ts';
import { parseRobots } from './robots.ts';

export interface SiteCheckOptions extends GuardOptions {
  /** per-fetch deadline for the page (default 10 s) */
  timeoutMs?: number;
  /** per-fetch deadline for robots.txt, sitemap and llms.txt (default 8 s) */
  sideTimeoutMs?: number;
}

const header = (r: SafeResponse, name: string) => {
  const v = r.headers[name];
  return Array.isArray(v) ? v.join(', ') : (v ?? '');
};
const isHtmlType = (ct: string) => /\b(text\/html|application\/xhtml\+xml)\b/i.test(ct);

async function sideFetch(url: string, opts: SiteCheckOptions, extra: { accept: string; truncate?: boolean }) {
  try {
    const r = await safeFetch(url, {
      allowPrivate: opts.allowPrivate,
      resolver: opts.resolver,
      connectOverride: opts.connectOverride,
      maxBytes: SIDE_MAX_BYTES,
      timeoutMs: opts.sideTimeoutMs ?? 8_000,
      accept: extra.accept,
      truncate: extra.truncate,
    });
    return r.status === 200 ? r : null;
  } catch {
    return null; // missing, refused or broken counts as "not there"
  }
}

async function fetchRobots(origin: string, opts: SiteCheckOptions): Promise<string | null> {
  const r = await sideFetch(origin + '/robots.txt', opts, { accept: 'text/plain,*/*;q=0.5' });
  if (!r) return null;
  const text = decodeBody(r.body, header(r, 'content-type'));
  // a soft 404 (the home page served for every path) is not a robots.txt
  if (isHtmlType(header(r, 'content-type')) || /^\s*<(!doctype|html)/i.test(text)) return null;
  return text;
}

export function isSitemapXml(body: Buffer): boolean {
  let b = body;
  if (b[0] === 0x1f && b[1] === 0x8b) {
    try {
      b = gunzipSync(b, { finishFlush: 2 /* Z_SYNC_FLUSH: tolerate a truncated file */ });
    } catch {
      return false;
    }
  }
  const head = b.subarray(0, 64 * 1024).toString('utf8');
  return /<(?:[\w-]+:)?(urlset|sitemapindex)[\s>]/i.test(head);
}

async function findSitemap(origin: string, robotsTxt: string | null, opts: SiteCheckOptions): Promise<boolean> {
  const declared = robotsTxt ? parseRobots(robotsTxt).sitemaps : [];
  // the robots.txt Sitemap: lines first (at most 2), else the usual locations
  const candidates = declared.length ? declared.slice(0, 2) : [origin + '/sitemap.xml', origin + '/sitemap_index.xml'];
  for (const c of candidates) {
    const r = await sideFetch(c, opts, { accept: 'application/xml,text/xml,*/*;q=0.5', truncate: true });
    if (r && isSitemapXml(r.body)) return true;
  }
  return false;
}

async function findLlmsTxt(origin: string, opts: SiteCheckOptions): Promise<boolean> {
  const r = await sideFetch(origin + '/llms.txt', opts, { accept: 'text/plain,text/markdown,*/*;q=0.5' });
  if (!r) return false;
  const ct = header(r, 'content-type');
  const text = decodeBody(r.body, ct).trim();
  if (!text || isHtmlType(ct) || /^<(!doctype|html)/i.test(text)) return false;
  return true;
}

export async function runSiteCheck(input: string, opts: SiteCheckOptions = {}): Promise<SiteReport> {
  const start = normaliseUrl(input, opts);
  const page = await safeFetch(start, {
    allowPrivate: opts.allowPrivate,
    resolver: opts.resolver,
    connectOverride: opts.connectOverride,
    timeoutMs: opts.timeoutMs,
  });
  if (page.status < 200 || page.status >= 300) throw new GraderError('http_error', page.status);
  const ct = header(page, 'content-type');
  const html = decodeBody(page.body, ct);
  // no Content-Type at all: accept it if it looks like HTML
  if (ct ? !isHtmlType(ct) : !/<html|<!doctype html|<head|<body/i.test(html.slice(0, 4096))) {
    throw new GraderError('not_html');
  }
  const final = new URL(page.url);
  const origin = final.origin;
  const robotsTxt = await fetchRobots(origin, opts);
  const [sitemapFound, llmsTxtFound] = await Promise.all([findSitemap(origin, robotsTxt, opts), findLlmsTxt(origin, opts)]);
  const checks = runSiteChecks({
    url: final.href,
    html,
    xRobotsTag: header(page, 'x-robots-tag'),
    robotsTxt,
    sitemapFound,
    llmsTxtFound,
  });
  return { kind: 'site', url: start.href, finalUrl: final.href, checkedAt: new Date().toISOString(), cached: false, checks };
}
