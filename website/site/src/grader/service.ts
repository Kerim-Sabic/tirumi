/**
 * The request flow shared by both Netlify functions:
 *   validate the URL -> serve from the 24 h cache -> per-visitor and daily limits ->
 *   run the check -> cache the report.
 *
 * Limits (fresh checks only; cache hits are free because they fetch nothing):
 *   - per visitor: PER_IP_HOURLY fresh checks per clock hour (UTC);
 *   - for the whole tool: GRADER_DAILY_CAP fresh checks per UTC day (default 500).
 * The site and speed reports have separate counters with the same limits, so one
 * page visit (which asks for both) costs one of each. A failed check still counts.
 * Counters are read-modify-write on Blobs, so two requests in the same instant can
 * both pass: the limits are approximate by a request or two, which is fine here.
 *
 * Logging: error codes only, never a URL together with an IP.
 *
 * Retention (the website's privacy notice states it): once a UTC day, the first
 * fresh check deletes rate-limit counters, day salts and daily caps older than
 * 2 days and cached reports older than 30 days (purgeOld below).
 */
import type { ErrorBody, ErrorCode, SiteReport, SpeedReport } from './contract.ts';
import { GraderError, HTTP_STATUS } from './errors.ts';
import { normaliseUrl } from './ssrf.ts';
import { daySalt, ipKey, sha256, utcDay, type KV } from './store.ts';

export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Counters, day salts and caps are deleted after this. */
export const COUNTER_RETENTION_MS = 2 * DAY_MS;
/** Cached reports (the checked address and its grades) are deleted after this. */
export const REPORT_RETENTION_MS = 30 * DAY_MS;
export const PER_IP_HOURLY = 10;
export const DEFAULT_DAILY_CAP = 500;

export type Kind = 'site' | 'speed';
type Report = SiteReport | SpeedReport;

export interface ServiceDeps {
  store: KV;
  run: (url: string) => Promise<Report>;
  now?: () => Date;
  dailyCap?: number;
  perIpHourly?: number;
  salt?: string;
  /** test-only: passed through to the URL check (see GuardOptions in ssrf.ts). Never set by the Netlify handlers. */
  allowPrivate?: boolean;
  log?: (msg: string) => void;
}

export interface ServiceResult {
  status: number;
  body: Report | ErrorBody;
  retryAfter?: number;
}

const errorResult = (code: ErrorCode, extra: Partial<ErrorBody> = {}): ServiceResult => ({
  status: HTTP_STATUS[code],
  body: { error: code, ...extra },
  ...(extra.retryAfter !== undefined ? { retryAfter: extra.retryAfter } : {}),
});

export function dailyCapFromEnv(v: string | undefined): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_DAILY_CAP;
}

export async function handleCheck(kind: Kind, rawUrl: string | null, ip: string, deps: ServiceDeps): Promise<ServiceResult> {
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? ((m: string) => console.log(m));
  let url: string;
  try {
    url = normaliseUrl(rawUrl ?? '', { allowPrivate: deps.allowPrivate }).href;
  } catch (e) {
    return errorResult(e instanceof GraderError && e.code === 'blocked_address' ? 'blocked_address' : 'invalid_url');
  }

  const t = now();
  try {
    // 1. cache
    const cacheKey = `cache/${kind}/${sha256(url)}`;
    const hit = await deps.store.get<{ expires: number; report: Report }>(cacheKey).catch(() => null);
    if (hit && hit.expires > t.getTime()) return { status: 200, body: { ...hit.report, cached: true } };

    // 2. limits
    const hour = Math.floor(t.getTime() / 3_600_000);
    const salt = `${await daySalt(deps.store, t)}|${deps.salt ?? ''}`;
    const visitorKey = `rl/${kind}/${ipKey(ip, t, salt)}/${hour}`;
    const capKey = `cap/${kind}/${utcDay(t)}`;
    const [visitor, cap] = await Promise.all([
      deps.store.get<{ n: number }>(visitorKey).catch(() => null),
      deps.store.get<{ n: number }>(capKey).catch(() => null),
    ]);
    const perIp = deps.perIpHourly ?? PER_IP_HOURLY;
    const daily = deps.dailyCap ?? DEFAULT_DAILY_CAP;
    if ((visitor?.n ?? 0) >= perIp) {
      return errorResult('rate_limited', { retryAfter: Math.max(1, Math.ceil(((hour + 1) * 3_600_000 - t.getTime()) / 1000)) });
    }
    if ((cap?.n ?? 0) >= daily) {
      const midnight = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1);
      return errorResult('daily_cap', { retryAfter: Math.max(1, Math.ceil((midnight - t.getTime()) / 1000)) });
    }
    await Promise.all([
      deps.store.set(visitorKey, { n: (visitor?.n ?? 0) + 1 }),
      deps.store.set(capKey, { n: (cap?.n ?? 0) + 1 }),
    ]).catch(() => log(`website-check ${kind}: store_write_failed`));

    // 3. run and cache
    const report = await deps.run(url);
    await deps.store
      .set(cacheKey, { expires: now().getTime() + CACHE_TTL_MS, report })
      .catch(() => log(`website-check ${kind}: cache_write_failed`));
    await purgeOld(deps.store, now()).catch(() => log(`website-check ${kind}: purge_failed`));
    return { status: 200, body: report };
  } catch (e) {
    if (e instanceof GraderError) {
      if (kind === 'speed' && e.code !== 'invalid_url' && e.code !== 'blocked_address') {
        // the speed report has one failure the page needs to know: it is not available
        return errorResult('speed_unavailable');
      }
      return errorResult(e.code, e.code === 'http_error' && e.status ? { status: e.status } : {});
    }
    log(`website-check ${kind}: server_error`);
    return errorResult('server_error');
  }
}

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

/**
 * Delete what is past its retention, at most once per UTC day (marker purge/<day>).
 * Keys: rl/<kind>/<hash>/<hour>, cap/<kind>/<day>, salt/<day>, purge/<day>, cache/<kind>/<hash>.
 */
export async function purgeOld(store: KV, now: Date): Promise<number> {
  const marker = `purge/${utcDay(now)}`;
  if (await store.get(marker).catch(() => null)) return 0;
  await store.set(marker, { at: now.toISOString() });
  const t = now.getTime();
  const old: string[] = [];
  for (const k of await store.list('rl/')) {
    const hour = Number(k.split('/').pop());
    if (Number.isFinite(hour) && t - hour * 3_600_000 > COUNTER_RETENTION_MS) old.push(k);
  }
  for (const prefix of ['cap/', 'salt/', 'purge/']) {
    for (const k of await store.list(prefix)) {
      const day = k.split('/').pop() ?? '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && t - dayMs(day) > COUNTER_RETENTION_MS) old.push(k);
    }
  }
  for (const k of await store.list('cache/')) {
    const v = await store.get<{ expires?: number }>(k).catch(() => null);
    // A report is cached for CACHE_TTL_MS from when it was made.
    const madeAt = (v?.expires ?? 0) - CACHE_TTL_MS;
    if (t - madeAt > REPORT_RETENTION_MS) old.push(k);
  }
  for (const k of old) await store.delete(k);
  return old.length;
}

/** The Response a Netlify function returns. */
export function toResponse(r: ServiceResult): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (r.retryAfter !== undefined) headers['Retry-After'] = String(r.retryAfter);
  return new Response(JSON.stringify(r.body), { status: r.status, headers });
}

/** Visitor IP as Netlify reports it (context.ip), else the client-IP headers. */
export function clientIp(req: Request, contextIp?: string): string {
  return (
    contextIp ||
    req.headers.get('x-nf-client-connection-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    'unknown'
  );
}

export function methodNotAllowed(): Response {
  return new Response(JSON.stringify({ error: 'invalid_url' } satisfies ErrorBody), {
    status: 405,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Allow: 'GET' },
  });
}
