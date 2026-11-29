/**
 * The site checks: pure functions from what we fetched to CheckResult[].
 * No network here (site-check.ts fetches), so every check is tested on fixture HTML.
 * Thresholds are documented next to each check.
 */
import { parse, type HTMLElement, type Node } from 'node-html-parser';
import { CHECKS, type CheckId, type CheckResult } from './contract.ts';
import { blockedBots, isAllowed, parseRobots } from './robots.ts';

export interface SiteInput {
  /** final URL after redirects */
  url: string;
  html: string;
  /** X-Robots-Tag response header(s), joined */
  xRobotsTag?: string;
  /** robots.txt body, or null when missing/unreachable */
  robotsTxt: string | null;
  /** a valid urlset/sitemapindex was found */
  sitemapFound: boolean;
  /** /llms.txt answered 200 with non-empty text */
  llmsTxtFound: boolean;
}

export const SITE_CHECK_IDS = (Object.keys(CHECKS) as CheckId[]).filter((id) => CHECKS[id].source === 'site');

const attr = (el: HTMLElement, name: string) => (el.getAttribute(name) ?? '').trim();
const relOf = (el: HTMLElement) => attr(el, 'rel').toLowerCase().split(/\s+/);
const charLen = (s: string) => [...s].length;
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

function metaContent(root: HTMLElement, name: string): string | null {
  for (const m of root.querySelectorAll('meta')) {
    if (attr(m, 'name').toLowerCase() === name) return attr(m, 'content');
  }
  return null;
}

const SKIP_TEXT = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG']);
/** Visible text: text nodes outside script/style/noscript/template/svg. */
export function visibleText(el: HTMLElement | null): string {
  if (!el) return '';
  const out: string[] = [];
  const walk = (n: Node) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) out.push(c.text);
      else if (c.nodeType === 1 && !SKIP_TEXT.has((c as HTMLElement).tagName)) walk(c);
    }
  };
  walk(el);
  return clean(out.join(' '));
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

// ---------------------------------------------------------------- JSON-LD

/** schema.org types that count as "this is a restaurant/café/bar" (pass). */
export const BUSINESS_TYPES = new Set([
  'Restaurant', 'FoodEstablishment', 'LocalBusiness',
  // FoodEstablishment subtypes
  'CafeOrCoffeeShop', 'BarOrPub', 'Bakery', 'Brewery', 'FastFoodRestaurant', 'IceCreamShop', 'Winery', 'Distillery',
  // LocalBusiness subtypes a hotel restaurant may use
  'LodgingBusiness', 'Hotel', 'Resort', 'BedAndBreakfast',
]);
const ORG_TYPES = new Set(['Organization', 'Corporation']);

export const SCHEMA_FIELDS = ['name', 'address', 'telephone', 'openingHours', 'hasMenu', 'servesCuisine'] as const;
/** each reported field and the properties that satisfy it */
const FIELD_ALIASES: Record<(typeof SCHEMA_FIELDS)[number], string[]> = {
  name: ['name'],
  address: ['address'],
  telephone: ['telephone'],
  openingHours: ['openingHours', 'openingHoursSpecification'],
  hasMenu: ['hasMenu', 'menu'],
  servesCuisine: ['servesCuisine'],
};

type Json = Record<string, unknown>;

const typeName = (t: string) => t.replace(/^https?:\/\/schema\.org\//i, '').replace(/^schema:/i, '');
function typesOf(node: Json): string[] {
  const t = node['@type'];
  return (Array.isArray(t) ? t : t ? [t] : []).filter((x): x is string => typeof x === 'string').map(typeName);
}

/** Every object node in the JSON-LD blocks, including @graph members, arrays and nested objects. */
export function jsonLdNodes(root: HTMLElement): Json[] {
  const nodes: Json[] = [];
  const visit = (v: unknown, depth: number) => {
    if (depth > 12 || v === null || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      for (const x of v) visit(x, depth + 1);
      return;
    }
    nodes.push(v as Json);
    for (const x of Object.values(v as Json)) visit(x, depth + 1);
  };
  for (const s of root.querySelectorAll('script')) {
    if (attr(s, 'type').toLowerCase().split(';')[0].trim() !== 'application/ld+json') continue;
    const raw = s.rawText.replace(/^\s*<!--|-->\s*$/g, '').replace(/^\s*\/\/<!\[CDATA\[|\/\/\]\]>\s*$/g, '').trim();
    try {
      visit(JSON.parse(raw), 0);
    } catch {
      // broken JSON-LD counts as none
    }
  }
  return nodes;
}

const filled = (v: unknown) =>
  v !== undefined && v !== null && !(typeof v === 'string' && !v.trim()) && !(Array.isArray(v) && !v.length);

// ---------------------------------------------------------------- menu

/**
 * Prices in visible text: a currency sign or code next to a number ("€12", "12 €",
 * "12,50 KM", "$9", "£8.50", "12 EUR"), or a bare decimal price ("12.50", "8,90")
 * that is not part of a date or a time range ("08.00 - 23.00", "12.05.2024").
 */
const CURRENCY_PRICE =
  /(?:[€$£]\s?\d{1,5}(?:[.,]\d{1,2})?)|(?:\b\d{1,5}(?:[.,]\d{1,2})?\s?(?:€|£|\$|eur\b|euro\b|km\b|bam\b|kn\b|chf\b|usd\b|gbp\b|rsd\b|din\b|zł|kč|ft\b|lei\b|dkk\b|sek\b|nok\b))/giu;
const BARE_DECIMAL = /(?<![\d.,:\-–]\s?)\b\d{1,4}[.,]\d{2}\b(?![.,]?\d)(?!\s?(?:[-–]|h\b|do\b|to\b|bis\b|uhr\b|am\b|pm\b))/giu;

export function countPrices(text: string): number {
  const withCurrency = text.match(CURRENCY_PRICE)?.length ?? 0;
  const stripped = text.replace(CURRENCY_PRICE, ' ');
  const bare = stripped.match(BARE_DECIMAL)?.length ?? 0;
  return withCurrency + bare;
}

/** href or link text that names a menu, in the languages our visitors' sites use */
const MENU_WORDS = /(?<![\p{L}\p{N}])(menu|menus|menü|menue|meni|jelovnik|cjenovnik|cjenik|karta|carta|carte|speisekarte|getränkekarte|food|drinks|pića|pice|hrana)(?![\p{L}\p{N}])/iu;
const PDF = /\.pdf(?:$|[?#])/i;
const IMAGE = /\.(?:jpe?g|png|webp|gif|avif|heic)(?:$|[?#])/i;

export type MenuKind = 'text' | 'html' | 'pdf' | 'image' | null;

export function findMenu(root: HTMLElement, bodyText: string): { kind: MenuKind; prices: number } {
  const prices = countPrices(bodyText);
  // >= 5 prices on the page itself: the menu (or a good part of it) is readable text
  if (prices >= 5) return { kind: 'text', prices };
  let pdf = false;
  let image = false;
  let html = false;
  for (const a of root.querySelectorAll('a')) {
    const href = attr(a, 'href');
    if (!href || href.startsWith('#') || /^(javascript|mailto|tel):/i.test(href)) continue;
    let path = href;
    try {
      path = decodeURIComponent(new URL(href, 'https://x.invalid/').pathname);
    } catch {
      // keep the raw href
    }
    const label = clean(a.text + ' ' + attr(a, 'title') + ' ' + attr(a, 'aria-label'));
    const named = MENU_WORDS.test(label) || MENU_WORDS.test(path.replace(/[-_/.]+/g, ' '));
    if (!named) continue;
    if (PDF.test(href)) pdf = true;
    else if (IMAGE.test(href)) image = true;
    else html = true;
  }
  // a menu shown as an image on the page itself
  for (const img of root.querySelectorAll('img')) {
    const label = attr(img, 'alt') + ' ' + attr(img, 'src').replace(/[-_/.]+/g, ' ');
    if (MENU_WORDS.test(label)) image = true;
  }
  if (html) return { kind: 'html', prices };
  if (pdf) return { kind: 'pdf', prices };
  if (image) return { kind: 'image', prices };
  return { kind: null, prices };
}

// ---------------------------------------------------------------- links

const MAP_HREF =
  /^(?:https?:)?\/\/(?:(?:www\.|maps\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|goo\.gl\/maps|maps\.app\.goo\.gl|maps\.apple\.com|(?:www\.)?openstreetmap\.org|(?:www\.)?bing\.com\/maps|(?:www\.)?waze\.com|waze\.com|ul\.waze\.com)/i;
const MAP_SCHEME = /^(?:geo:|maps:|comgooglemaps:)/i;

/** words and services that mean "reserve a table" or "order" */
const BOOKING_TEXT = /(?:^|[^\p{L}])(reserv|r[ée]serv|rezerv|book|order|naru[čc]|narud[žz]b|prenot|bestell)/iu;
const BOOKING_HOSTS =
  /(opentable\.|thefork\.|lafourchette\.|resy\.com|sevenrooms\.|quandoo\.|exploretock\.|tock\.com|bookatable\.|wolt\.com|glovo|ubereats\.|deliveroo\.|doordash\.|just-eat|lieferando|foodpanda)/i;

function hostOf(href: string, base: string): string | null {
  try {
    return new URL(href, base).hostname.toLowerCase();
  } catch {
    return null;
  }
}
const siteKey = (h: string) => h.replace(/^www\./, '');

// ---------------------------------------------------------------- the checks

export function runSiteChecks(input: SiteInput): CheckResult[] {
  const root = parse(input.html, { comment: false, blockTextElements: { script: true, style: true, noscript: true, pre: true } });
  const head = root.querySelector('head') ?? root;
  const body = root.querySelector('body') ?? root;
  const final = new URL(input.url);
  const out: CheckResult[] = [];
  const add = (r: CheckResult) => out.push(r);

  // title: 10-65 characters pass (Google shows ~60); present but outside improve; missing fail
  const titleEl = head.querySelector('title') ?? root.querySelector('title');
  const title = titleEl ? clean(titleEl.text) : '';
  if (!title) add({ id: 'title', status: 'fail', value: 0, unit: 'chars' });
  else {
    const n = charLen(title);
    add({ id: 'title', status: n >= 10 && n <= 65 ? 'pass' : 'improve', value: n, unit: 'chars' });
  }

  // description: 50-170 characters pass; outside improve; missing/empty fail
  const desc = clean(metaContent(root, 'description') ?? '');
  if (!desc) add({ id: 'description', status: 'fail', value: 0, unit: 'chars' });
  else {
    const n = charLen(desc);
    add({ id: 'description', status: n >= 50 && n <= 170 ? 'pass' : 'improve', value: n, unit: 'chars' });
  }

  // h1: exactly one pass; more than one improve; none fail
  const h1 = root.querySelectorAll('h1').length;
  add({ id: 'h1', status: h1 === 1 ? 'pass' : h1 > 1 ? 'improve' : 'fail', value: h1, unit: 'count' });

  // canonical: present and on the same site pass (a relative href is resolved; Google accepts it);
  // missing improve; pointing at another host improve with items=[host]
  const canonEl = root.querySelectorAll('link').find((l) => relOf(l).includes('canonical') && attr(l, 'href'));
  if (!canonEl) add({ id: 'canonical', status: 'improve' });
  else {
    const h = hostOf(attr(canonEl, 'href'), final.href);
    if (h && siteKey(h) === siteKey(final.hostname)) add({ id: 'canonical', status: 'pass' });
    else add({ id: 'canonical', status: 'improve', items: h ? [h] : [] });
  }

  // indexable: fail on noindex/none in meta robots, meta googlebot or X-Robots-Tag (unless the
  // header line is addressed to another named crawler)
  const noindex = (s: string) => /\b(noindex|none)\b/i.test(s);
  const metaNoindex = ['robots', 'googlebot'].some((n) => noindex(metaContent(root, n) ?? ''));
  const headerNoindex = (input.xRobotsTag ?? '')
    .split(/,(?=\s*[\w-]+\s*:)|\n/)
    .some((part) => {
      const m = /^\s*([\w-]+)\s*:\s*(.*)$/.exec(part);
      if (m && !/^(noindex|none|nofollow|noarchive|nosnippet|unavailable_after|max-|noimageindex|notranslate|indexifembedded)/i.test(m[1])) {
        return /^googlebot$/i.test(m[1]) && noindex(m[2]);
      }
      return noindex(part);
    });
  add({ id: 'indexable', status: metaNoindex || headerNoindex ? 'fail' : 'pass' });

  // sitemap: valid urlset/sitemapindex pass; else improve
  add({ id: 'sitemap', status: input.sitemapFound ? 'pass' : 'improve' });

  // robots: present and not blocking "/" for * pass; missing improve; blocks all fail
  const robots = input.robotsTxt !== null ? parseRobots(input.robotsTxt) : null;
  if (!robots) add({ id: 'robots', status: 'improve' });
  else add({ id: 'robots', status: isAllowed(robots, '*', '/') ? 'pass' : 'fail' });

  // schema: a restaurant/food/local business type pass; Organization only improve; none fail
  const nodes = jsonLdNodes(root);
  const allTypes = [...new Set(nodes.flatMap(typesOf))];
  const businessNodes = nodes.filter((n) => typesOf(n).some((t) => BUSINESS_TYPES.has(t)));
  const schemaItems = allTypes.slice(0, 8);
  if (businessNodes.length) add({ id: 'schema', status: 'pass', items: schemaItems });
  else if (allTypes.some((t) => ORG_TYPES.has(t))) add({ id: 'schema', status: 'improve', items: schemaItems });
  else add({ id: 'schema', status: 'fail', items: schemaItems });

  // schema-fields: on the most complete business node; all 6 pass, >=3 improve, else fail;
  // items = missing fields (openingHours also satisfied by openingHoursSpecification, hasMenu by menu)
  let missing: string[] = [...SCHEMA_FIELDS];
  for (const n of businessNodes) {
    const m = SCHEMA_FIELDS.filter((f) => !FIELD_ALIASES[f].some((p) => filled(n[p])));
    if (m.length < missing.length) missing = m;
  }
  const have = SCHEMA_FIELDS.length - missing.length;
  add({
    id: 'schema-fields',
    status: have === SCHEMA_FIELDS.length ? 'pass' : have >= 3 ? 'improve' : 'fail',
    value: have,
    unit: 'count',
    ...(missing.length ? { items: missing } : {}),
  });

  // menu-text: >=5 prices in the page text or a link to an HTML menu page pass;
  // menu only as PDF or image improve (items ['pdf'] / ['image']); nothing fail
  const text = visibleText(body);
  const menu = findMenu(root, text);
  // value = prices counted, only when the prices are what passed it
  if (menu.kind === 'text') add({ id: 'menu-text', status: 'pass', value: menu.prices, unit: 'count' });
  else if (menu.kind === 'html') add({ id: 'menu-text', status: 'pass' });
  else if (menu.kind === 'pdf' || menu.kind === 'image') add({ id: 'menu-text', status: 'improve', items: [menu.kind] });
  else add({ id: 'menu-text', status: 'fail' });

  const anchors = root.querySelectorAll('a');

  // call-link: a tel: link pass; else improve
  add({ id: 'call-link', status: anchors.some((a) => /^tel:/i.test(attr(a, 'href'))) ? 'pass' : 'improve' });

  // map-link: a link or embedded map from Google/Apple/OpenStreetMap/Bing/Waze pass; else improve
  const mapSrcs = [
    ...anchors.map((a) => attr(a, 'href')),
    ...root.querySelectorAll('iframe').map((f) => attr(f, 'src') || attr(f, 'data-src')),
  ];
  add({ id: 'map-link', status: mapSrcs.some((h) => MAP_HREF.test(h) || MAP_SCHEME.test(h)) ? 'pass' : 'improve' });

  // booking-link: a reservation/ordering link (words in several languages or a known service) pass; else improve
  const booking = anchors.some((a) => {
    const href = attr(a, 'href');
    if (!href || /^(mailto|tel|javascript):/i.test(href)) return false;
    if (BOOKING_HOSTS.test(href)) return true;
    let path = '';
    try {
      path = decodeURIComponent(new URL(href, final.href).pathname);
    } catch {
      path = href;
    }
    return BOOKING_TEXT.test(clean(a.text)) || BOOKING_TEXT.test(path.replace(/[-_/.]+/g, ' '));
  });
  add({ id: 'booking-link', status: booking ? 'pass' : 'improve' });

  // viewport: width=device-width pass; missing fail; zoom disabled (user-scalable=no or
  // maximum-scale <= 1) or no device width improve
  const vp = metaContent(root, 'viewport');
  if (vp === null) add({ id: 'viewport', status: 'fail' });
  else {
    const v = vp.toLowerCase().replace(/\s+/g, '');
    const deviceWidth = /(^|[,;])width=device-width/.test(v);
    const noZoom = /user-scalable=(no|0)/.test(v) || (() => {
      const m = /maximum-scale=([\d.]+)/.exec(v);
      return m ? parseFloat(m[1]) <= 1 : false;
    })();
    add({ id: 'viewport', status: deviceWidth && !noZoom ? 'pass' : 'improve' });
  }

  // lang-attr: <html lang="..."> pass; else improve
  const htmlEl = root.querySelector('html');
  add({ id: 'lang-attr', status: htmlEl && attr(htmlEl, 'lang') ? 'pass' : 'improve' });

  // alternates: <link rel="alternate" hreflang> or >=2 distinct hreflang values on links pass; else improve
  const altLinks = root.querySelectorAll('link').filter((l) => relOf(l).includes('alternate') && attr(l, 'hreflang'));
  const hreflangs = new Set(
    [...altLinks, ...anchors.filter((a) => attr(a, 'hreflang'))].map((e) => attr(e, 'hreflang').toLowerCase()),
  );
  add({ id: 'alternates', status: altLinks.length > 0 || hreflangs.size >= 2 ? 'pass' : 'improve' });

  // ai-bots: any of the AI search / search engine crawlers blocked from "/" fail (items = names);
  // robots.txt missing pass
  if (!robots) add({ id: 'ai-bots', status: 'pass' });
  else {
    const blocked = blockedBots(robots);
    add(blocked.length ? { id: 'ai-bots', status: 'fail', items: blocked } : { id: 'ai-bots', status: 'pass' });
  }

  // raw-content: words of visible text in the HTML as served (what AI crawlers without
  // JavaScript see): >=150 pass, 50-149 improve, <50 fail
  const words = countWords(text);
  add({ id: 'raw-content', status: words >= 150 ? 'pass' : words >= 50 ? 'improve' : 'fail', value: words, unit: 'words' });

  // llms-txt: present pass; else improve (weighs almost nothing)
  add({ id: 'llms-txt', status: input.llmsTxtFound ? 'pass' : 'improve' });

  // https: final URL on https pass; http fail
  const isHttps = final.protocol === 'https:';
  add({ id: 'https', status: isHttps ? 'pass' : 'fail' });

  // mixed-content: on an https page, http:// subresources improve (items = up to 5 hosts); http page skip
  if (!isHttps) add({ id: 'mixed-content', status: 'skip' });
  else {
    const urls: string[] = [];
    const take = (v: string) => {
      for (const part of v.split(',')) {
        const u = part.trim().split(/\s+/)[0];
        if (/^http:\/\//i.test(u)) urls.push(u);
      }
    };
    for (const el of root.querySelectorAll('img, script, iframe, source, video, audio, embed')) {
      take(attr(el, 'src'));
      take(attr(el, 'srcset'));
      if (el.tagName === 'VIDEO') take(attr(el, 'poster'));
    }
    for (const l of root.querySelectorAll('link')) if (relOf(l).includes('stylesheet')) take(attr(l, 'href'));
    const hosts = [...new Set(urls.map((u) => hostOf(u, final.href)).filter((h): h is string => !!h))].slice(0, 5);
    add(hosts.length ? { id: 'mixed-content', status: 'improve', items: hosts } : { id: 'mixed-content', status: 'pass' });
  }

  return out;
}
