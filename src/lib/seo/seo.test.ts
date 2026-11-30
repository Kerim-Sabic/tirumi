/**
 * @vitest-environment node
 *
 * What search engines and answer engines are told about Zelena Bašta — the facts,
 * the FAQ, the menu as structured data, the prerendered pages and the crawler
 * files — is true, complete in three languages, and well-formed.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { hostingRules } from '../../../scripts/pack/site-plugin';
import { renderPage } from '../../../scripts/seo-prerender';
import { PRIVACY_PATH, privacyBody, privacyGraph } from '../privacy';
import { VENUES } from '../venues';
import { assignDishSlugs, buildSeoMenu } from './menu-data';
import { SITE_URL } from './site-url';
import { dishGraph, dishPath, homeGraph, LOCALES, menuGraph, sitePath, venueFaq } from './structured-data';
import {
  APP_ROUTES, appRedirects, dishMeta, factsHomeBody, forwardToOwnSite, headTags, jsonForScript, llmsFullTxt, llmsTxt, menuBody,
  ownSiteRedirects, robotsTxt, sitemapXml,
} from './static-pages';
import { offerOrdering } from './ordering';

const venue = VENUES['zelena-basta'];

const menu = buildSeoMenu(
  [{ id: 'c2', name: 'Food', name_bs: 'Hrana', name_ar: 'الطعام', sort_order: 1 },
    { id: 'c1', name: 'Drinks', name_bs: 'Pića', name_ar: 'مشروبات', sort_order: 0 },
    { id: 'c3', name: 'Desserts', name_bs: 'Deserti', name_ar: null, sort_order: 2 }],
  [{ id: 's1', category_id: 'c2', name: 'Burgers', name_bs: 'Burgeri', name_ar: 'برغر', sort_order: 0 },
    { id: 's2', category_id: 'c1', name: 'Coffee', name_bs: 'Kafa', name_ar: 'قهوة', sort_order: 0 }],
  [{ id: 'b', subcategory_id: 's1', name: 'Zelena Bašta Burger', name_bs: null, name_ar: 'برجر Zelena Bašta', description: 'Beef & cheddar', description_bs: null, description_ar: null, price: '15.5', sort_order: 1, allergens: ['gluten'] },
    { id: 'a', subcategory_id: 's1', name: 'Classic', name_bs: null, name_ar: null, description: null, description_bs: null, description_ar: null, price: 12, sort_order: 0 },
    { id: 'e', subcategory_id: 's2', name: 'Espresso', name_bs: null, name_ar: 'إسبريسو', description: null, description_bs: null, description_ar: null, price: 3, sort_order: 0 }],
  (id) => (id === 'b' ? '/menu/b/768.webp' : null),
);

describe('the facts', () => {
  it('describe Zelena Bašta as a restaurant, with its address, hours and confirmed amenities', () => {
    const graph = homeGraph(venue, 'en')['@graph'];
    const place = graph[0] as Record<string, unknown>;
    expect(place['@type']).toEqual(['Restaurant']);
    expect(place).toMatchObject({
      name: 'Zelena Bašta',
      telephone: '+38736555010',
      url: `${SITE_URL}/`,
      hasMenu: `${SITE_URL}/menu/zelena-basta/`,
      address: { streetAddress: 'Ulica Lipa 7', postalCode: '88000', addressLocality: 'Mostar', addressCountry: 'BA' },
      areaServed: { '@type': 'City', name: 'Mostar' },
    });
    expect(place.alternateName).toContain('Restoran Zelena Bašta');
    // No pin, no profiles: the pack has none, so the data claims none.
    expect(place.geo).toBeUndefined();
    expect(place.sameAs).toBeUndefined();
    // What the owner confirmed it has, and does not.
    expect(place.amenityFeature).toContainEqual({ '@type': 'LocationFeatureSpecification', name: 'Parking', value: true });
    expect(place.amenityFeature).toContainEqual({ '@type': 'LocationFeatureSpecification', name: 'Delivery', value: false });
    // One restaurant: every page's graph refers to the same @id.
    expect(place['@id']).toBe(`${SITE_URL}/#restaurant`);
    expect((homeGraph(venue, 'bs')['@graph'][0] as Record<string, unknown>)['@id']).toBe(`${SITE_URL}/#restaurant`);
    expect(place.openingHoursSpecification).toEqual([
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday'].map((d) => `https://schema.org/${d}`), opens: '10:00', closes: '22:00' },
      { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Friday', 'Saturday', 'Sunday'].map((d) => `https://schema.org/${d}`), opens: '10:00', closes: '24:00' },
    ]);
  });

  it('answer the same questions in all three languages, with every placeholder filled', () => {
    const counts = LOCALES.map((l) => venueFaq(venue, l).length);
    expect(new Set(counts).size).toBe(1);
    expect(counts[0]).toBeGreaterThanOrEqual(7);
    for (const l of LOCALES) {
      for (const { q, a } of venueFaq(venue, l)) {
        expect(`${q} ${a}`).not.toMatch(/\{\w+\}/);
      }
    }
    const en = venueFaq(venue, 'en').map((e) => e.a).join(' ');
    expect(en).toContain('10:00');
    expect(en).toContain('24:00');
    expect(en).toContain('Ulica Lipa 7');
    const faq = homeGraph(venue, 'bs')['@graph'].find((n) => (n as { '@type': string })['@type'] === 'FAQPage') as { mainEntity: { name: string; acceptedAnswer: { text: string } }[] };
    expect(faq.mainEntity[0].name).toBe('Gdje se nalazi Zelena Bašta?');
  });
});

describe('the menu', () => {
  it('is grouped in menu order, skips empty categories, and keeps a dish’s three names', () => {
    expect(menu.categories.map((c) => c.slug)).toEqual(['drinks', 'food']);
    expect(menu.categories[1].sections[0].items.map((i) => i.names.en)).toEqual(['Classic', 'Zelena Bašta Burger']);
    const burger = menu.categories[1].sections[0].items[1];
    expect(burger).toMatchObject({ slug: 'zelena-basta-burger', price: 15.5, image: '/menu/b/768.webp', allergens: ['gluten'] });
    expect(burger.names).toEqual({ en: 'Zelena Bašta Burger', bs: 'Zelena Bašta Burger', ar: 'برجر Zelena Bašta' });
  });

  it('gives every dish a stable address, whatever order the menu is in', () => {
    const items = [{ id: 'z', name: 'Iced Latte' }, { id: 'a', name: 'Iced latte' }, { id: 'm', name: 'Čokolada' }];
    const one = assignDishSlugs(items);
    const two = assignDishSlugs([...items].reverse());
    expect(Object.fromEntries(one)).toEqual(Object.fromEntries(two));
    expect(one.get('a')).toBe('iced-latte');
    expect(one.get('z')).toBe('iced-latte-2');
    expect(one.get('m')).toBe('cokolada');
  });

  it('is structured data: dishes priced in BAM, each with its own page', () => {
    const graph = menuGraph(venue, menu, 'en')['@graph'];
    const node = graph[1] as { hasMenuSection: { name: string; hasMenuItem: Record<string, unknown>[] }[] };
    const burger = node.hasMenuSection.find((s) => s.name === 'Burgers')!.hasMenuItem[1];
    expect(burger).toMatchObject({
      '@type': 'MenuItem', name: 'Zelena Bašta Burger', description: 'Beef & cheddar',
      url: `${SITE_URL}/menu/zelena-basta/dish/zelena-basta-burger/`, image: `${SITE_URL}/menu/b/768.webp`,
      offers: { '@type': 'Offer', price: '15.50', priceCurrency: 'BAM' },
    });
    const crumbs = (dishGraph(venue, menu.categories[1], menu.categories[1].sections[0], menu.categories[1].sections[0].items[1], 'en')['@graph']
      .find((n) => (n as { '@type': string })['@type'] === 'BreadcrumbList') as { itemListElement: { name: string; position: number }[] }).itemListElement;
    expect(crumbs.map((c) => c.name)).toEqual(['Zelena Bašta', 'Menu', 'Food', 'Zelena Bašta Burger']);
    expect(crumbs.map((c) => c.position)).toEqual([1, 2, 3, 4]);
  });
});

describe('the prerendered pages', () => {
  it('say who they are in <head>, safely', () => {
    const head = headTags({
      path: sitePath('bs'), locale: 'bs', venue, title: 'A <b> & "c"', description: 'd',
      alternates: { en: '/', bs: '/bs/', 'x-default': '/' }, jsonLd: { x: '</script><script>alert(1)' },
    });
    expect(head).toContain(`<link rel="canonical" href="${SITE_URL}/bs/" />`);
    expect(head).toContain(`<link rel="alternate" hreflang="x-default" href="${SITE_URL}/" />`);
    expect(head).toContain('<title>A &lt;b&gt; &amp; &quot;c&quot;</title>');
    expect(head).not.toContain('</script><script>alert');
    expect(jsonForScript('<')).toBe('"\\u003c"');
    expect(head).toContain('<meta property="og:locale" content="bs_BA" />');
  });

  it('carry the page’s real words, which the app then replaces', () => {
    const template = '<!doctype html><html lang="en"><head><title>x</title><meta name="description" content="x" /><meta property="og:title" content="x" /></head><body><div id="root"></div></body></html>';
    const html = renderPage(template, '<title>T</title>', factsHomeBody(venue, 'ar'), 'ar');
    expect(html).toContain('<html lang="ar" dir="rtl">');
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).not.toContain('content="x"');
    expect(html).toContain('<div id="root"><div data-prerender>');
    expect(html).toContain('<h1>Zelena Bašta</h1>');
    expect(html).toContain(".js [data-prerender]{display:none}");
    const menuHtml = menuBody(venue, menu, 'en');
    expect(menuHtml).toContain('<a href="/menu/zelena-basta/dish/zelena-basta-burger/">Zelena Bašta Burger</a></strong> — 15.50 KM');
    expect(dishPath('zelena-basta', menu.categories[0].sections[0].items[0])).toBe('/menu/zelena-basta/dish/espresso/');
  });

  it('give a dish the same title and description on its page and in the app, in each language', () => {
    // The page's (scripts/seo-prerender.ts) is the English one.
    expect(dishMeta('Zelena Bašta Burger', 15.5, 'Beef & cheddar', 'en')).toEqual({
      title: 'Zelena Bašta Burger — 15.50 KM · Zelena Bašta, Mostar',
      description: 'Zelena Bašta Burger at Zelena Bašta in Mostar, 15.50 KM. Beef & cheddar. Order it from your table.',
    });
    expect(dishMeta('Espresso', 3, null, 'en').description).toBe('Espresso at Zelena Bašta in Mostar, 3.00 KM. Order it from your table.');
    // Prices as they are written in Bosnian.
    expect(dishMeta('Kafa', 3, 'Domaća', 'bs').description).toBe('Kafa — Zelena Bašta, Mostar, 3,00 KM. Domaća. Naručite sa svog stola.');
  });

  it('include the privacy notice and terms, at the address the app shows them', () => {
    expect(PRIVACY_PATH).toBe('/privacy/');
    expect(factsHomeBody(venue, 'en')).toContain('<a href="/privacy/">Privacy</a>');
    const body = privacyBody(venue);
    expect(body).toContain('<h1>Trust, Privacy &amp; Terms</h1>');
    expect(body).toContain('Zelena Bašta respects your privacy');
    expect(body).toContain('<h2>Who is responsible</h2>');
    expect(body).toContain('Zelena Bašta is responsible for your personal data (the controller). Contact: Ulica Lipa 7 · +387 36 555 010.');
    expect(privacyGraph(venue, 'bs')).toMatchObject({
      '@type': 'WebPage', url: `${SITE_URL}/privacy/`, name: 'Povjerenje, privatnost i uslovi — Zelena Bašta', isPartOf: { '@id': `${SITE_URL}/#website` },
    });
  });

  it('give Stari Mlin its own privacy notice: its name and its own address, nothing of Zelena Bašta’s', () => {
    const body = privacyBody(VENUES['stari-mlin']);
    expect(body).toContain('Stari Mlin respects your privacy');
    expect(body).toContain('Stari Mlin is responsible for your personal data (the controller). Contact: Obala Mlinara 3 · +387 30 555 020.');
    expect(body).not.toMatch(/Zelena Bašta|Ulica Lipa|555 010/);
  });

  it('come with robots.txt, a sitemap, and llms.txt for answer engines', () => {
    const robots = robotsTxt();
    for (const bot of ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) expect(robots).toContain(`User-agent: ${bot}\nAllow: /`);
    expect(robots).toContain('Disallow: /admin');
    expect(robots).toContain('Disallow: /kitchen');
    // The TV menu board at the entrance is the menu again, a section at a time: no search result.
    expect(robots).toContain('Disallow: /tv');
    expect(robots).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);

    const sitemap = sitemapXml([{ path: '/', priority: 1, alternates: { bs: '/bs/' }, images: ['/site/a.webp'] }], '2026-10-25');
    expect(sitemap).toContain(`<loc>${SITE_URL}/</loc>`);
    expect(sitemap).toContain(`hreflang="bs" href="${SITE_URL}/bs/"`);
    expect(sitemap).toContain(`<image:image><image:loc>${SITE_URL}/site/a.webp</image:loc></image:image>`);

    const llms = llmsTxt(venue, menu);
    expect(llms).toMatch(/^# Zelena Bašta/);
    expect(llms).toContain('- Address: Ulica Lipa 7, Mostar, Bosnia and Herzegovina');
    expect(llms).toContain(`(${SITE_URL}/menu/zelena-basta/food/): Burgers`);
    expect(llmsFullTxt(venue, menu)).toContain(`[Zelena Bašta Burger](${SITE_URL}/menu/zelena-basta/dish/zelena-basta-burger/) / برجر Zelena Bašta — 15.50 KM. Beef & cheddar`);
  });
});

describe('Stari Mlin on its own site (starimlin.example)', () => {
  const rules = (text: string) => text.split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));

  it('sends its old address to its root and Zelena Bašta’s menu to Zelena Bašta’s site, and serves the app for the rest', () => {
    const own = rules(ownSiteRedirects('stari-mlin', { 'zelena-basta': 'https://zelenabasta.example' }));
    expect(own).toEqual([
      ['/stari-mlin', '/', '301!'],
      ['/stari-mlin/*', '/', '301!'],
      ['/menu/zelena-basta', 'https://zelenabasta.example/menu/zelena-basta/', '301!'],
      ['/menu/zelena-basta/*', 'https://zelenabasta.example/menu/zelena-basta/:splat', '301!'],
      ['/bs/menu/zelena-basta', 'https://zelenabasta.example/bs/menu/zelena-basta/', '301!'],
      ['/bs/menu/zelena-basta/*', 'https://zelenabasta.example/bs/menu/zelena-basta/:splat', '301!'],
      ['/ar/menu/zelena-basta', 'https://zelenabasta.example/ar/menu/zelena-basta/', '301!'],
      ['/ar/menu/zelena-basta/*', 'https://zelenabasta.example/ar/menu/zelena-basta/:splat', '301!'],
      // Last: every rule above must win over the app's addresses and "not found".
      ...appRedirects().map((l) => l.split(/\s+/)),
    ]);
    expect(own[own.length - 1]).toEqual(['/*', '/index.html', '404']);
  });

  it('is where Zelena Bašta’s site forwards its pages once it is up, never to itself', () => {
    const forward = rules(forwardToOwnSite('stari-mlin', 'https://starimlin.example'));
    expect(forward).toEqual([
      ['/stari-mlin', 'https://starimlin.example/', '301!'],
      ['/stari-mlin/*', 'https://starimlin.example/', '301!'],
      ['/menu/stari-mlin', 'https://starimlin.example/menu/stari-mlin/', '301!'],
      ['/menu/stari-mlin/*', 'https://starimlin.example/menu/stari-mlin/:splat', '301!'],
      ['/bs/menu/stari-mlin', 'https://starimlin.example/bs/menu/stari-mlin/', '301!'],
      ['/bs/menu/stari-mlin/*', 'https://starimlin.example/bs/menu/stari-mlin/:splat', '301!'],
      ['/ar/menu/stari-mlin', 'https://starimlin.example/ar/menu/stari-mlin/', '301!'],
      ['/ar/menu/stari-mlin/*', 'https://starimlin.example/ar/menu/stari-mlin/:splat', '301!'],
    ]);
    // Nothing of Zelena Bašta's own is touched.
    expect(forward.some(([from]) => /zelena-basta|^\/\*$|^\/$/.test(from))).toBe(false);
  });
});

describe('an address that is no page', () => {
  const root = path.join(__dirname, '..', '..', '..');
  const rules = (text: string) => text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split(/\s+/));
  const app = appRedirects().map((l) => l.split(/\s+/));

  it('is "not found" on Zelena Bašta’s site too, after the same rules as on Stari Mlin’s', () => {
    const zelenaBasta = rules(hostingRules().redirects);
    expect(zelenaBasta.slice(-app.length)).toEqual(app);
    // The app's addresses are the only ones answered "200"; the old catch-all is gone.
    expect(zelenaBasta.filter(([, , status]) => status === '200')).toEqual(app.filter(([, , status]) => status === '200'));
  });

  it('is never one the app has a page for', () => {
    // Every route in src/App.tsx is served the app; "/" is the build's own page.
    const routes = [...readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8').matchAll(/<Route path="(\/[^"]*)"/g)]
      .map((m) => m[1]).filter((p) => p !== '/');
    expect(routes.length).toBeGreaterThan(15);
    const served = (route: string) => APP_ROUTES.some((r) => (r.endsWith('/*') ? route.startsWith(r.slice(0, -1)) : route === r));
    expect(routes.filter((r) => !served(r))).toEqual([]);
  });
});

describe('while a restaurant shows its menu only (src/lib/seo/ordering.ts)', () => {
  // Zelena Bašta's own address went live before the owner decided to take orders
  // through the app. Nothing a guest, a search engine or an answer engine
  // reads may then promise ordering from the table.
  const ORDERING = /order from (your|my) table|order it from your table|ordered right from your table|your order goes straight|naruči\w* (sa|direktno sa) (svog |vašeg )?stola|narudžba ide pravo|اطلب\S* من طاولتك|تطلبها مباشرةً من طاولتك|يصل طلبك|الطلب من طاولتي/i;

  afterEach(() => offerOrdering(true));

  it('the FAQ asks about the menu on your phone instead, in all three languages', () => {
    for (const l of LOCALES) {
      const offered = venueFaq(venue, l, true);
      const menuOnly = venueFaq(venue, l, false);
      expect(menuOnly.length).toBe(offered.length);
      // The pattern finds the promise in every language when it is made…
      expect(offered.map((e) => `${e.q} ${e.a}`).join(' ')).toMatch(ORDERING);
      expect(factsHomeBody(venue, l)).toMatch(ORDERING);
      // …and finds none of it here.
      expect(menuOnly.map((e) => `${e.q} ${e.a}`).join(' ')).not.toMatch(ORDERING);
    }
    expect(venueFaq(venue, 'en', false).map((e) => e.q)).toContain('Can I see the menu on my phone?');
    expect(venueFaq(venue, 'en', true).map((e) => e.q)).toContain('Can I order from my table?');
  });

  it('search engines are told the same: description and FAQ', () => {
    const json = JSON.stringify(homeGraph(venue, 'bs', false));
    expect(json).not.toMatch(ORDERING);
    expect(json).toContain('cijeli meni s cijenama na vašem telefonu.');
  });

  it('the prerendered page, a dish and both llms files leave ordering out', () => {
    offerOrdering(false);
    for (const l of LOCALES) expect(factsHomeBody(venue, l)).not.toMatch(ORDERING);
    expect(factsHomeBody(venue, 'en')).not.toContain('Order from your table');
    expect(dishMeta('Espresso', 3, null, 'en').description).toBe('Espresso at Zelena Bašta in Mostar, 3.00 KM.');
    expect(llmsTxt(venue, menu)).not.toMatch(ORDERING);
    expect(llmsTxt(venue, menu)).toContain('- Menu: scan the QR code on the table to see the whole menu');
    expect(llmsTxt(venue, menu)).not.toContain('- Ordering:');
    expect(llmsFullTxt(venue, menu)).not.toMatch(ORDERING);
  });

  it('Stari Mlin’s FAQ and llms file too', () => {
    offerOrdering(false);
    const second = VENUES['stari-mlin'];
    for (const l of LOCALES) expect(venueFaq(second, l).map((e) => `${e.q} ${e.a}`).join(' ')).not.toMatch(ORDERING);
    expect(venueFaq(second, 'en').map((e) => e.q)).toContain('Can I see the menu on my phone?');
    expect(llmsTxt(second, null)).not.toContain('- Ordering:');
  });

  it('with ordering on, everything reads as it did', () => {
    expect(factsHomeBody(venue, 'en')).toContain('Order from your table');
    expect(dishMeta('Espresso', 3, null, 'en').description).toMatch(/Order it from your table\.$/);
    expect(llmsTxt(venue, menu)).toContain('- Ordering: scan the QR code on the table');
  });
});
