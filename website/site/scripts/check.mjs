// Build checks for the static site in dist/. Fails (exit 1) on:
// non-reciprocal hreflang, bad canonicals, missing or duplicate h1/title/description,
// invalid JSON-LD, broken internal links, images without width/height or alt,
// stray noindex, sitemap mismatches, and more than 50 KB of JavaScript on a page.
// Usage: npm run build && npm run check
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'node-html-parser';

const DIST = path.resolve('dist');
const SITE = 'https://tirumi.app'; // keep in sync with src/brand.ts
const JS_BUDGET = 50 * 1024;
const DATA_BUDGET = 40 * 1024;
const errors = [];
const warnings = [];
const err = (page, msg) => errors.push(`${page}: ${msg}`);

if (!fs.existsSync(DIST)) {
  console.error('dist/ not found. Run npm run build first.');
  process.exit(1);
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : [p];
  });
}
const files = walk(DIST);
const htmlFiles = files.filter((f) => f.endsWith('.html'));
const toUrlPath = (f) => {
  const rel = path.relative(DIST, f).split(path.sep).join('/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return `/${rel.slice(0, -'index.html'.length)}`;
  return `/${rel}`;
};

const pages = new Map(); // urlPath -> info
for (const f of htmlFiles) {
  const urlPath = toUrlPath(f);
  const html = fs.readFileSync(f, 'utf8');
  const root = parse(html, { comment: false });
  pages.set(urlPath, { file: f, html, root, urlPath });
}
const fileExists = (p) => {
  const clean = decodeURIComponent(p.split('#')[0].split('?')[0]);
  if (pages.has(clean)) return true;
  const fsPath = path.join(DIST, clean);
  return fs.existsSync(fsPath) && fs.statSync(fsPath).isFile();
};

// ---- sitemap
const sitemapXml = fs.existsSync(path.join(DIST, 'sitemap.xml')) ? fs.readFileSync(path.join(DIST, 'sitemap.xml'), 'utf8') : '';
if (!sitemapXml) err('sitemap.xml', 'missing');
const sitemap = new Map(); // loc -> Set of "hreflang href"
for (const block of sitemapXml.split('<url>').slice(1)) {
  const loc = (block.match(/<loc>([^<]+)<\/loc>/) || [])[1];
  const alts = [...block.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`);
  if (loc) sitemap.set(loc, new Set(alts));
}

// ---- per page
const titles = new Map();
const descs = new Map();
const hreflangOf = new Map(); // abs url -> Set
let jsMax = 0;

for (const [urlPath, pg] of pages) {
  const { root } = pg;
  const is404 = urlPath === '/404.html';
  const absUrl = `${SITE}${urlPath}`;
  const robots = root.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '';
  const noindex = /noindex/i.test(robots);
  pg.noindex = noindex;

  const lang = root.querySelector('html')?.getAttribute('lang');
  if (!lang) err(urlPath, 'missing <html lang>');
  for (const [prefix, want] of [['/bs/', 'bs'], ['/hr/', 'hr'], ['/sr/', 'sr-Latn']]) {
    if (urlPath.startsWith(prefix) && lang !== want) err(urlPath, `html lang is "${lang}", expected "${want}"`);
  }

  // h1, title, description
  const h1s = root.querySelectorAll('h1');
  if (h1s.length !== 1) err(urlPath, `expected exactly one <h1>, found ${h1s.length}`);
  else if (!h1s[0].text.trim()) err(urlPath, 'empty <h1>');
  pg.h1 = h1s[0]?.text.trim();
  const titleEls = root.querySelectorAll('head title');
  if (titleEls.length !== 1) err(urlPath, `expected one <title>, found ${titleEls.length}`);
  const title = titleEls[0]?.text.trim() ?? '';
  if (!title) err(urlPath, 'empty <title>');
  else if (title.length > 65 || title.length < 15) err(urlPath, `title length ${title.length} (want 15-65): "${title}"`);
  const descEls = root.querySelectorAll('meta[name="description"]');
  if (descEls.length !== 1) err(urlPath, `expected one meta description, found ${descEls.length}`);
  const desc = descEls[0]?.getAttribute('content')?.trim() ?? '';
  if (!desc) err(urlPath, 'empty meta description');
  else if (desc.length > 170 || desc.length < 70) err(urlPath, `description length ${desc.length} (want 70-170)`);
  if (!is404) {
    if (titles.has(title)) err(urlPath, `duplicate title with ${titles.get(title)}`);
    titles.set(title, urlPath);
    if (descs.has(desc)) err(urlPath, `duplicate description with ${descs.get(desc)}`);
    descs.set(desc, urlPath);
  }

  // canonical, noindex, sitemap
  const canon = root.querySelectorAll('link[rel="canonical"]');
  if (!is404 && !noindex) {
    if (canon.length !== 1) err(urlPath, `expected one canonical, found ${canon.length}`);
    const href = canon[0]?.getAttribute('href');
    if (href && href !== absUrl) err(urlPath, `canonical ${href} is not the page's own absolute URL ${absUrl}`);
    if (!sitemap.has(absUrl)) err(urlPath, 'indexable page missing from sitemap.xml');
  }
  if (noindex && sitemap.has(absUrl)) err(urlPath, 'noindex page is listed in sitemap.xml (stray noindex?)');
  if (noindex && (canon.length || root.querySelectorAll('link[rel="alternate"][hreflang]').length))
    err(urlPath, 'noindex page carries canonical or hreflang');

  // hreflang
  if (!is404 && !noindex) {
    const alts = root.querySelectorAll('link[rel="alternate"][hreflang]').map((l) => `${l.getAttribute('hreflang')} ${l.getAttribute('href')}`);
    const set = new Set(alts);
    if (set.size !== alts.length) err(urlPath, 'duplicate hreflang entries');
    hreflangOf.set(absUrl, set);
    const selfEntry = alts.find((a) => a.split(' ')[1] === absUrl && !a.startsWith('x-default'));
    if (!selfEntry) err(urlPath, 'hreflang cluster does not include the page itself');
    else if (selfEntry.split(' ')[0].split('-')[0] !== lang.split('-')[0]) err(urlPath, `self hreflang ${selfEntry} does not match html lang ${lang}`);
    if (!alts.some((a) => a.startsWith('x-default '))) err(urlPath, 'no x-default hreflang');
    for (const a of alts) {
      const href = a.split(' ')[1];
      if (!href.startsWith(`${SITE}/`)) err(urlPath, `hreflang href not absolute on ${SITE}: ${href}`);
      else if (!pages.has(href.slice(SITE.length))) err(urlPath, `hreflang target does not exist: ${href}`);
    }
    const sm = sitemap.get(absUrl);
    if (sm && [...set].sort().join('|') !== [...sm].sort().join('|')) err(urlPath, 'sitemap alternates differ from page hreflang');
  }

  // JSON-LD
  const lds = root.querySelectorAll('script[type="application/ld+json"]');
  const visible = root.querySelector('main')?.text.replace(/\s+/g, ' ') ?? '';
  for (const s of lds) {
    let data;
    try {
      data = JSON.parse(s.textContent);
    } catch (e) {
      err(urlPath, `JSON-LD does not parse: ${e.message}`);
      continue;
    }
    if (!/schema\.org/.test(String(data['@context'] ?? ''))) err(urlPath, 'JSON-LD without schema.org @context');
    const nodes = data['@graph'] ?? [data];
    for (const n of nodes) {
      if (!n['@type']) err(urlPath, 'JSON-LD node without @type');
      if (n['@type'] === 'FAQPage') {
        for (const q of n.mainEntity ?? []) {
          if (!q.name || !q.acceptedAnswer?.text) err(urlPath, 'FAQPage question without name or answer');
          else {
            const norm = (x) => x.replace(/\s+/g, ' ').trim();
            if (!visible.includes(norm(q.name))) err(urlPath, `FAQ question not visible on page: "${q.name}"`);
            if (!visible.includes(norm(q.acceptedAnswer.text))) err(urlPath, `FAQ answer not visible on page: "${q.name}"`);
          }
        }
      }
      // guides: author and both dates must be visible on the page (SEO plan 4.4)
      if (n['@type'] === 'Article' || n['@type'] === 'TechArticle') {
        if (!n.author?.name || !visible.includes(n.author.name)) err(urlPath, `article author not visible: ${n.author?.name}`);
        const times = new Set(root.querySelectorAll('time[datetime]').map((t) => t.getAttribute('datetime')));
        for (const k of ['datePublished', 'dateModified']) if (!n[k] || !times.has(n[k])) err(urlPath, `article ${k} ${n[k]} has no visible <time datetime>`);
        if (!n.inLanguage || n.inLanguage.split('-')[0] !== lang.split('-')[0]) err(urlPath, `article inLanguage ${n.inLanguage} does not match html lang ${lang}`);
      }
      if (n['@type'] === 'BreadcrumbList') {
        for (const it of n.itemListElement ?? []) {
          if (!it.item?.startsWith(`${SITE}/`) || !pages.has(it.item.slice(SITE.length))) err(urlPath, `breadcrumb item does not exist: ${it.item}`);
        }
      }
    }
    if (/aggregateRating|"review"/i.test(s.textContent)) err(urlPath, 'JSON-LD contains rating or review markup (no real reviews exist)');
  }
  if (!is404 && !noindex && lds.length === 0) err(urlPath, 'no JSON-LD');

  // links
  for (const a of root.querySelectorAll('a[href]')) {
    let href = a.getAttribute('href');
    if (/^(mailto:|tel:)/.test(href)) continue;
    if (href.startsWith(SITE)) href = href.slice(SITE.length) || '/';
    if (/^https?:/.test(href)) continue; // external: not fetched here
    if (href.startsWith('#')) {
      if (href.length > 1 && !root.getElementById(href.slice(1))) err(urlPath, `anchor ${href} has no target`);
      continue;
    }
    if (!href.startsWith('/')) {
      err(urlPath, `relative link ${href}`);
      continue;
    }
    const [p, hash] = href.split('#');
    const clean = p.split('?')[0];
    if (!fileExists(clean)) err(urlPath, `broken internal link ${href}`);
    else if (!/\.[a-z0-9]+$/i.test(clean) && !clean.endsWith('/')) err(urlPath, `link without trailing slash ${href}`);
    else if (hash && pages.has(clean) && !pages.get(clean).root.getElementById(hash)) err(urlPath, `anchor #${hash} missing on ${clean}`);
  }
  // forms post to an existing page
  for (const f of root.querySelectorAll('form[action]')) {
    if (!fileExists(f.getAttribute('action'))) err(urlPath, `form action ${f.getAttribute('action')} does not exist`);
  }

  // images
  for (const img of root.querySelectorAll('img')) {
    const src = img.getAttribute('src') ?? '';
    if (!img.getAttribute('width') || !img.getAttribute('height')) err(urlPath, `image without width/height: ${src}`);
    if (!img.hasAttribute('alt')) err(urlPath, `image without alt: ${src}`);
    else if (!img.getAttribute('alt').trim() && img.getAttribute('aria-hidden') !== 'true' && img.getAttribute('role') !== 'presentation')
      err(urlPath, `image with empty alt that is not marked decorative: ${src}`);
    if (src.startsWith('/') && !fileExists(src)) err(urlPath, `image file missing: ${src}`);
    for (const cand of (img.getAttribute('srcset') ?? '').split(',').map((x) => x.trim().split(' ')[0]).filter(Boolean)) {
      if (cand.startsWith('/') && !fileExists(cand)) err(urlPath, `srcset file missing: ${cand}`);
    }
  }
  for (const s of root.querySelectorAll('source[srcset]')) {
    for (const cand of s.getAttribute('srcset').split(',').map((x) => x.trim().split(' ')[0]).filter(Boolean)) {
      if (cand.startsWith('/') && !fileExists(cand)) err(urlPath, `source srcset file missing: ${cand}`);
    }
  }

  // og:image exists
  const og = root.querySelector('meta[property="og:image"]')?.getAttribute('content');
  if (!og) err(urlPath, 'missing og:image');
  else if (og.startsWith(SITE) && !fileExists(og.slice(SITE.length))) err(urlPath, `og:image file missing: ${og}`);

  // JavaScript budget
  let js = 0;
  for (const s of root.querySelectorAll('script')) {
    const type = s.getAttribute('type') ?? '';
    if (type === 'application/ld+json') continue;
    // inert data for an island (e.g. the website check's copy): not executed, so not JavaScript; capped on its own
    if (type === 'application/json') {
      const n = Buffer.byteLength(s.textContent);
      if (n > DATA_BUDGET) err(urlPath, `JSON data block ${n} bytes over the ${DATA_BUDGET} byte budget`);
      continue;
    }
    const src = s.getAttribute('src');
    if (src) {
      if (src.startsWith('/') && fileExists(src)) js += fs.statSync(path.join(DIST, src)).size;
      else if (/^https?:/.test(src)) err(urlPath, `third-party script ${src}`);
    } else js += Buffer.byteLength(s.textContent);
  }
  jsMax = Math.max(jsMax, js);
  if (js > JS_BUDGET) err(urlPath, `JavaScript ${js} bytes over the ${JS_BUDGET} byte budget`);
}

// reciprocity
for (const [abs, set] of hreflangOf) {
  for (const entry of set) {
    if (entry.startsWith('x-default ')) continue;
    const target = entry.split(' ')[1];
    const tset = hreflangOf.get(target);
    if (!tset) {
      err(abs.slice(SITE.length), `hreflang target ${target} has no hreflang cluster`);
      continue;
    }
    if ([...tset].sort().join('|') !== [...set].sort().join('|')) err(abs.slice(SITE.length), `hreflang not reciprocal with ${target}`);
  }
}

// translated pages must not show the English h1 (catches a missing language file)
for (const [urlPath, pg] of pages) {
  if (!/^\/(bs|hr|sr)\//.test(urlPath) || pg.noindex) continue;
  const enAlt = pg.root.querySelector('link[rel="alternate"][hreflang="en"]')?.getAttribute('href');
  const enPage = enAlt && pages.get(enAlt.slice(SITE.length));
  if (enPage && enPage.h1 === pg.h1) err(urlPath, `h1 is the same as the English page ("${pg.h1}"): not translated?`);
}

// sitemap entries all exist and are indexable
for (const loc of sitemap.keys()) {
  const p = loc.slice(SITE.length);
  if (!loc.startsWith(SITE) || !pages.has(p)) err('sitemap.xml', `URL does not exist: ${loc}`);
  else if (pages.get(p).noindex) err('sitemap.xml', `URL is noindex: ${loc}`);
}

// robots.txt and llms.txt
const robots = fs.existsSync(path.join(DIST, 'robots.txt')) ? fs.readFileSync(path.join(DIST, 'robots.txt'), 'utf8') : '';
if (!robots) err('robots.txt', 'missing');
else {
  if (!robots.includes(`Sitemap: ${SITE}/sitemap.xml`)) err('robots.txt', 'no Sitemap line');
  for (const bot of ['Googlebot', 'Bingbot', 'OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot', 'Applebot', 'ChatGPT-User', 'Claude-User', 'Perplexity-User', 'GPTBot', 'ClaudeBot', 'Google-Extended'])
    if (!new RegExp(`User-agent: ${bot}\\b`).test(robots)) err('robots.txt', `no group for ${bot}`);
  if (/^Disallow: \/\s*$/m.test(robots)) err('robots.txt', 'disallows the whole site');
}
if (!fs.existsSync(path.join(DIST, 'llms.txt'))) err('llms.txt', 'missing');
else {
  // every URL in llms.txt exists, and no noindex page is listed
  const llms = fs.readFileSync(path.join(DIST, 'llms.txt'), 'utf8');
  for (const m of llms.matchAll(new RegExp(SITE.replace(/[.]/g, '\\.') + '(/[^)\\s]*)', 'g'))) {
    const p = m[1];
    if (!fileExists(p)) err('llms.txt', `lists a missing URL ${SITE}${p}`);
    else if (pages.get(p)?.noindex) err('llms.txt', `lists a noindex page ${SITE}${p}`);
  }
}

const indexable = [...pages.values()].filter((p) => !p.noindex && p.urlPath !== '/404.html').length;
console.log(`Checked ${pages.size} HTML pages (${indexable} indexable, ${sitemap.size} in sitemap). Largest JS on a page: ${jsMax} bytes.`);
for (const w of warnings) console.log(`warning: ${w}`);
if (errors.length) {
  console.error(`\n${errors.length} problem(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('All checks passed.');
