/**
 * The speed report from Google PageSpeed Insights API v5 (mobile).
 * https://developers.google.com/speed/docs/insights/v5/get-started
 *
 * The target URL goes through the same validation and address guard as the site
 * check before we ask Google to load it. PSI errors, quota (429) and our 45 s
 * timeout all become speed_unavailable.
 */
import type { CheckResult, SpeedReport, Status } from './contract.ts';
import { GraderError } from './errors.ts';
import { normaliseUrl, resolvePublic, type GuardOptions } from './ssrf.ts';

export const PSI_ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
export const PSI_TIMEOUT_MS = 45_000;

export interface SpeedOptions extends GuardOptions {
  apiKey?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export function psiRequestUrl(target: string, apiKey?: string): string {
  const q = new URLSearchParams({ url: target, strategy: 'mobile' });
  for (const c of ['PERFORMANCE', 'ACCESSIBILITY', 'BEST_PRACTICES', 'SEO']) q.append('category', c);
  if (apiKey) q.set('key', apiKey);
  return `${PSI_ENDPOINT}?${q}`;
}

const band = (v: number, pass: number, improve: number, higherIsBetter: boolean): Status =>
  higherIsBetter ? (v >= pass ? 'pass' : v >= improve ? 'improve' : 'fail') : v <= pass ? 'pass' : v <= improve ? 'improve' : 'fail';

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Turn a PSI v5 response into a SpeedReport. Throws speed_unavailable when the run failed. */
export function parsePsi(json: unknown, url: string): SpeedReport {
  const j = json as {
    lighthouseResult?: {
      runtimeError?: { code?: string };
      categories?: Record<string, { score?: number | null }>;
      audits?: Record<string, { numericValue?: number }>;
    };
    loadingExperience?: { metrics?: Record<string, { percentile?: number }> };
  };
  const lh = j?.lighthouseResult;
  if (!lh || (lh.runtimeError && lh.runtimeError.code && lh.runtimeError.code !== 'NO_ERROR')) {
    throw new GraderError('speed_unavailable');
  }
  const cat = (k: string) => {
    const s = num(lh.categories?.[k]?.score);
    return s === null ? null : Math.round(s * 100);
  };
  const performance = cat('performance');
  const accessibility = cat('accessibility');
  const bestPractices = cat('best-practices');
  const seo = cat('seo');
  if (performance === null) throw new GraderError('speed_unavailable');

  const audit = (k: string) => num(lh.audits?.[k]?.numericValue);
  const field = (k: string) => num(j.loadingExperience?.metrics?.[k]?.percentile);

  const checks: CheckResult[] = [];
  let fieldData = false;

  // speed-score: Lighthouse performance >= 90 pass, >= 50 improve, else fail (Lighthouse's own colour bands)
  checks.push({ id: 'speed-score', status: band(performance, 90, 50, true), value: performance, unit: 'score' });

  // speed-lcp: <= 2.5 s pass, <= 4 s improve (Core Web Vitals thresholds); real-user p75 (CrUX) preferred over lab
  const lcpField = field('LARGEST_CONTENTFUL_PAINT_MS');
  const lcpMs = lcpField ?? audit('largest-contentful-paint');
  if (lcpField !== null) fieldData = true;
  checks.push(
    lcpMs === null
      ? { id: 'speed-lcp', status: 'skip' }
      : { id: 'speed-lcp', status: band(lcpMs / 1000, 2.5, 4, false), value: Math.round(lcpMs / 100) / 10, unit: 's' },
  );

  // speed-cls: <= 0.1 pass, <= 0.25 improve; CrUX reports CLS x 100
  const clsField = field('CUMULATIVE_LAYOUT_SHIFT_SCORE');
  const cls = clsField !== null ? clsField / 100 : audit('cumulative-layout-shift');
  if (clsField !== null) fieldData = true;
  checks.push(
    cls === null ? { id: 'speed-cls', status: 'skip' } : { id: 'speed-cls', status: band(cls, 0.1, 0.25, false), value: Math.round(cls * 100) / 100 },
  );

  // speed-responsiveness: real-user INP <= 200 ms pass, <= 500 improve; without field data the
  // lab Total Blocking Time stands in: <= 200 ms pass, <= 600 improve
  const inp = field('INTERACTION_TO_NEXT_PAINT');
  if (inp !== null) {
    fieldData = true;
    checks.push({ id: 'speed-responsiveness', status: band(inp, 200, 500, false), value: Math.round(inp), unit: 'ms' });
  } else {
    const tbt = audit('total-blocking-time');
    checks.push(
      tbt === null
        ? { id: 'speed-responsiveness', status: 'skip' }
        : { id: 'speed-responsiveness', status: band(tbt, 200, 600, false), value: Math.round(tbt), unit: 'ms' },
    );
  }

  // accessibility and best-practices: >= 90 pass, >= 70 improve
  checks.push(
    accessibility === null
      ? { id: 'accessibility', status: 'skip' }
      : { id: 'accessibility', status: band(accessibility, 90, 70, true), value: accessibility, unit: 'score' },
  );
  checks.push(
    bestPractices === null
      ? { id: 'best-practices', status: 'skip' }
      : { id: 'best-practices', status: band(bestPractices, 90, 70, true), value: bestPractices, unit: 'score' },
  );

  return {
    kind: 'speed',
    url,
    checkedAt: new Date().toISOString(),
    cached: false,
    scores: { performance, accessibility: accessibility ?? 0, bestPractices: bestPractices ?? 0, seo: seo ?? 0 },
    fieldData,
    checks,
  };
}

export async function runSpeedCheck(input: string, opts: SpeedOptions = {}): Promise<SpeedReport> {
  const u = normaliseUrl(input, opts);
  await resolvePublic(u, opts); // invalid_url / blocked_address / unreachable before Google is asked
  const f = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f(psiRequestUrl(u.href, opts.apiKey), { signal: AbortSignal.timeout(opts.timeoutMs ?? PSI_TIMEOUT_MS) });
  } catch {
    throw new GraderError('speed_unavailable');
  }
  if (!res.ok) throw new GraderError('speed_unavailable', res.status);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new GraderError('speed_unavailable');
  }
  return parsePsi(json, u.href);
}
