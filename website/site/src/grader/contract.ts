/**
 * The website check (free tool, /tools/website-check/): what the server returns and how
 * the page turns it into a score. Shared by the Netlify functions (netlify/functions/)
 * and the page's island (src/components/WebsiteCheck.astro). Pure data and arithmetic:
 * no Node, no DOM, so both sides import it.
 *
 * Two reports, fetched in parallel because Google PageSpeed Insights takes 10-30 s:
 *   GET /api/website-check?url=...        -> SiteReport  (our own checks on the HTML, robots.txt, sitemap.xml, llms.txt)
 *   GET /api/website-check/speed?url=...  -> SpeedReport (PageSpeed Insights, mobile)
 * Each is cached 24 h per normalised URL. Results carry ids and values only; the
 * page has the words for each id in both languages, so one cached result serves
 * English and Bosnian visitors alike.
 */

export type Status = 'pass' | 'improve' | 'fail' | 'skip';

export type CategoryId = 'speed' | 'google' | 'restaurant' | 'phones' | 'languages' | 'ai' | 'security';

/** Points per category out of 100. Shown in the page's "How we grade" section. */
export const CATEGORY_WEIGHTS: Record<CategoryId, number> = {
  speed: 25,
  google: 20,
  restaurant: 25,
  phones: 10,
  languages: 5,
  ai: 10,
  security: 5,
};

export const CATEGORY_ORDER: CategoryId[] = ['restaurant', 'speed', 'google', 'phones', 'ai', 'languages', 'security'];

export type CheckId =
  // speed (SpeedReport)
  | 'speed-score' | 'speed-lcp' | 'speed-cls' | 'speed-responsiveness'
  // Google basics (SiteReport)
  | 'title' | 'description' | 'h1' | 'canonical' | 'indexable' | 'sitemap' | 'robots'
  // restaurant info for Google and AI (SiteReport)
  | 'schema' | 'schema-fields' | 'menu-text' | 'call-link' | 'map-link' | 'booking-link'
  // phones
  | 'viewport' /* SiteReport */ | 'accessibility' /* SpeedReport */
  // languages for tourists (SiteReport)
  | 'lang-attr' | 'alternates'
  // AI assistants (SiteReport)
  | 'ai-bots' | 'raw-content' | 'llms-txt'
  // security
  | 'https' | 'mixed-content' /* SiteReport */ | 'best-practices' /* SpeedReport */;

export interface CheckDef { category: CategoryId; weight: number; source: 'site' | 'speed' }

/** Every check, its category and its weight inside the category. */
export const CHECKS: Record<CheckId, CheckDef> = {
  'speed-score': { category: 'speed', weight: 2, source: 'speed' },
  'speed-lcp': { category: 'speed', weight: 1, source: 'speed' },
  'speed-cls': { category: 'speed', weight: 1, source: 'speed' },
  'speed-responsiveness': { category: 'speed', weight: 1, source: 'speed' },

  title: { category: 'google', weight: 1, source: 'site' },
  description: { category: 'google', weight: 1, source: 'site' },
  h1: { category: 'google', weight: 1, source: 'site' },
  canonical: { category: 'google', weight: 1, source: 'site' },
  indexable: { category: 'google', weight: 2, source: 'site' },
  sitemap: { category: 'google', weight: 1, source: 'site' },
  robots: { category: 'google', weight: 1, source: 'site' },

  schema: { category: 'restaurant', weight: 2, source: 'site' },
  'schema-fields': { category: 'restaurant', weight: 2, source: 'site' },
  'menu-text': { category: 'restaurant', weight: 2, source: 'site' },
  'call-link': { category: 'restaurant', weight: 1, source: 'site' },
  'map-link': { category: 'restaurant', weight: 1, source: 'site' },
  'booking-link': { category: 'restaurant', weight: 1, source: 'site' },

  viewport: { category: 'phones', weight: 2, source: 'site' },
  accessibility: { category: 'phones', weight: 2, source: 'speed' },

  'lang-attr': { category: 'languages', weight: 1, source: 'site' },
  alternates: { category: 'languages', weight: 1, source: 'site' },

  'ai-bots': { category: 'ai', weight: 3, source: 'site' },
  'raw-content': { category: 'ai', weight: 2, source: 'site' },
  'llms-txt': { category: 'ai', weight: 0.25, source: 'site' },

  https: { category: 'security', weight: 2, source: 'site' },
  'mixed-content': { category: 'security', weight: 1, source: 'site' },
  'best-practices': { category: 'security', weight: 1, source: 'speed' },
};

/**
 * One check's outcome. `value` is a display value in neutral form (a number with
 * its unit); `items` lists names the words refer to (missing JSON-LD fields,
 * blocked bots, http:// resources). Never free text in a language.
 */
export interface CheckResult {
  id: CheckId;
  status: Status;
  /** e.g. 3.4 with unit 's', 0.12 (CLS, no unit), 61 with unit 'score', 2 with unit 'count' */
  value?: number;
  unit?: 's' | 'ms' | 'score' | 'count' | 'chars' | 'words';
  items?: string[];
}

export interface SiteReport {
  kind: 'site';
  /** the address as normalised from what the visitor typed */
  url: string;
  /** after redirects */
  finalUrl: string;
  checkedAt: string; // ISO 8601
  cached: boolean;
  checks: CheckResult[];
}

export interface SpeedReport {
  kind: 'speed';
  url: string;
  checkedAt: string;
  cached: boolean;
  /** PageSpeed Insights category scores, 0-100 */
  scores: { performance: number; accessibility: number; bestPractices: number; seo: number };
  /** true when the Core Web Vitals come from real Chrome users (CrUX field data), false when only from the lab run */
  fieldData: boolean;
  checks: CheckResult[];
}

export type ErrorCode =
  | 'invalid_url'        // not http(s), no host, credentials in the URL, a port other than 80/443
  | 'blocked_address'    // resolves to a private, loopback, link-local, CGNAT or metadata address
  | 'unreachable'        // DNS failure, connection refused, TLS error
  | 'timeout'            // 10 s
  | 'too_large'          // over 2 MB
  | 'not_html'           // the page is not HTML
  | 'http_error'         // the page answered 4xx/5xx (code in `status`)
  | 'too_many_redirects' // more than 3
  | 'rate_limited'       // this visitor, try again later (`retryAfter` seconds)
  | 'daily_cap'          // the tool's daily limit is reached
  | 'speed_unavailable'  // PageSpeed Insights failed or is over quota; the site report still stands
  | 'server_error';

export interface ErrorBody { error: ErrorCode; status?: number; retryAfter?: number }

const POINTS: Record<Exclude<Status, 'skip'>, number> = { pass: 1, improve: 0.5, fail: 0 };

export interface Score {
  /** 0-100 */
  total: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  /** 0-100 per category; absent when nothing in it was measured */
  categories: Partial<Record<CategoryId, number>>;
  /** categories left out (nothing measured); their weight is shared out over the rest */
  missing: CategoryId[];
}

export function gradeOf(total: number): Score['grade'] {
  if (total >= 90) return 'A';
  if (total >= 80) return 'B';
  if (total >= 65) return 'C';
  if (total >= 50) return 'D';
  return 'F';
}

/**
 * Pass 1 point, improve 1/2, fail 0, weighted inside each category; categories
 * weighted by CATEGORY_WEIGHTS. A category with no measured check is left out
 * and the total is scaled over the categories that were measured.
 */
export function scoreOf(checks: CheckResult[]): Score {
  const sums = {} as Record<CategoryId, { got: number; max: number }>;
  for (const c of checks) {
    if (c.status === 'skip') continue;
    const def = CHECKS[c.id];
    const s = (sums[def.category] ??= { got: 0, max: 0 });
    s.got += POINTS[c.status] * def.weight;
    s.max += def.weight;
  }
  const categories: Score['categories'] = {};
  const missing: CategoryId[] = [];
  let got = 0;
  let max = 0;
  for (const cat of CATEGORY_ORDER) {
    const s = sums[cat];
    if (!s || s.max === 0) { missing.push(cat); continue; }
    const pct = s.got / s.max;
    categories[cat] = Math.round(pct * 100);
    got += pct * CATEGORY_WEIGHTS[cat];
    max += CATEGORY_WEIGHTS[cat];
  }
  const total = max === 0 ? 0 : Math.round((got / max) * 100);
  return { total, grade: gradeOf(total), categories, missing };
}
