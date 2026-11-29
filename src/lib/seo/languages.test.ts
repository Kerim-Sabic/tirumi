/**
 * @vitest-environment node
 *
 * Every public page in three languages, each at its own address
 * (./locale-path.ts): English at the address it always had, Bosnian under
 * /bs/, Arabic under /ar/. Each names all three and x-default with hreflang,
 * is its own canonical, is written in its language, and the app ends with the
 * same head the HTML at that address has (headFor in ./page-meta.ts).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { pageModules, renderPage } from '../../../scripts/seo-prerender';
import { hostingRules } from '../../../scripts/pack/site-plugin';
import { VENUES } from '../venues';
import { addressLocale, languageAlternates, localePath, unprefixed } from './locale-path';
import { buildSeoMenu } from './menu-data';
import { menuFaq, parseSiteFacts, setSiteFacts } from './menu-faq';
import { headFor } from './page-meta';
import { POSTER_PATHS } from './poster';
import { privacyPageBody, privacyPageGraph } from './privacy-page';
import { SITE_URL } from './site-url';
import { dishGraph, dishPath, homeGraph, LOCALES, menuGraph, menuPath, sitePath, venueFaq } from './structured-data';
import { appRedirects, dishBody, dishMeta, factsHomeBody, headTags, homeBody, llmsTxt, menuBody, sitemapXml } from './static-pages';

const venue = VENUES['zelena-basta'];
const root = path.resolve(__dirname, '../../..');
const template = '<!doctype html><html lang="en"><head><title>x</title></head><body><div id="root"></div></body></html>';

const menu = buildSeoMenu(
  [{ id: 'c1', name: 'Food', name_bs: 'Hrana', name_ar: 'مأكولات', sort_order: 0 },
    { id: 'c2', name: 'Desserts', name_bs: 'Deserti', name_ar: 'حلويات', sort_order: 1 }],
  [{ id: 's1', category_id: 'c1', name: 'Burgers', name_bs: 'Burgeri', name_ar: 'برجر', sort_order: 0 },
    { id: 's2', category_id: 'c1', name: 'Breakfast', name_bs: 'Doručak', name_ar: 'فطور', sort_order: 1 },
    { id: 's3', category_id: 'c2', name: 'Desserts', name_bs: 'Deserti', name_ar: 'حلويات', sort_order: 0 }],
  [{ id: 'b', subcategory_id: 's1', name: 'Zelena Bašta Burger', name_bs: 'Zelena Bašta burger', name_ar: 'برجر Zelena Bašta', description: 'Beef & cheddar', description_bs: 'Junetina i čedar', description_ar: null, price: '15.5', sort_order: 0, allergens: ['gluten', 'dairy'] },
    { id: 'c', subcategory_id: 's1', name: 'Classic', name_bs: null, name_ar: null, description: null, description_bs: null, description_ar: null, price: 12, sort_order: 1 },
    { id: 'e', subcategory_id: 's2', name: 'Eggs Benedict', name_bs: 'Jaja Benedikt', name_ar: 'بيض بنديكت', description: null, description_bs: null, description_ar: null, price: 11, sort_order: 0, dietary_tags: ['vegetarian'] },
    { id: 'k', subcategory_id: 's3', name: 'Lava Cake', name_bs: 'Lava kolač', name_ar: 'لافا كيك', description: null, description_bs: null, description_ar: null, price: 8, sort_order: 0 }],
  (id) => (id === 'b' ? '/menu/b/768.webp?v=1' : null),
  (id) => (id === 'b' ? '/menu/b/sq-240.webp?v=1' : null),
);
const food = menu.categories[0];
const burgers = food.sections[0];
const burger = burgers.items[0];

/** The <link rel="alternate"> set of a page's head, as hreflang → absolute address. */
const alternatesIn = (html: string) => Object.fromEntries(
  [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)" \/>/g)].map((m) => [m[1], m[2]]),
);
const canonicalIn = (html: string) => /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];

/** A dish's page in a language, as the build writes it (scripts/seo-prerender.ts). */
const dishPage = (locale: 'en' | 'bs' | 'ar') => {
  const p = localePath(dishPath('zelena-basta', burger), locale);
  return renderPage(template, headTags({
    path: p, locale, venue, image: burger.image, alternates: languageAlternates(dishPath('zelena-basta', burger)),
    ...dishMeta(burger.names[locale], burger.price, burger.descriptions[locale], locale),
    jsonLd: dishGraph(venue, food, burgers, burger, locale),
  }), dishBody(venue, food, burgers, burger, locale), locale);
};

describe('the addresses', () => {
  it('put Bosnian under /bs/ and Arabic under /ar/, with the same path after the prefix', () => {
    expect(localePath('/menu/zelena-basta/dish/zelena-basta-burger/', 'bs')).toBe('/bs/menu/zelena-basta/dish/zelena-basta-burger/');
    expect(localePath('/menu/zelena-basta/', 'ar')).toBe('/ar/menu/zelena-basta/');
    expect(localePath('/bs/menu/zelena-basta/', 'en')).toBe('/menu/zelena-basta/');
    expect(localePath('/bs/reserve/', 'ar')).toBe('/ar/reserve/');
    expect(localePath('/', 'bs')).toBe('/bs/');
    expect(sitePath('ar')).toBe('/ar/');
    expect(unprefixed('/ar/')).toBe('/');
    expect(unprefixed('/bs')).toBe('/');
    expect(addressLocale('/bs/menu/zelena-basta/')).toBe('bs');
    expect(addressLocale('/ar')).toBe('ar');
    // A word that starts with the letters is no prefix.
    expect(addressLocale('/bsomething/')).toBe('en');
    expect(addressLocale('/menu/zelena-basta/')).toBe('en');
  });

  it('name each family with all three and x-default, the same set from every member', () => {
    const family = languageAlternates('/bs/menu/zelena-basta/food/');
    expect(family).toEqual({ en: '/menu/zelena-basta/food/', bs: '/bs/menu/zelena-basta/food/', ar: '/ar/menu/zelena-basta/food/', 'x-default': '/menu/zelena-basta/food/' });
    expect(languageAlternates('/menu/zelena-basta/food/')).toEqual(family);
    expect(languageAlternates('/ar/menu/zelena-basta/food/')).toEqual(family);
  });

  it('are reciprocal and complete on the pages themselves, each its own canonical', () => {
    const pages = Object.fromEntries((['en', 'bs', 'ar'] as const).map((l) => [l, dishPage(l)]));
    const urls = { en: `${SITE_URL}/menu/zelena-basta/dish/zelena-basta-burger/`, bs: `${SITE_URL}/bs/menu/zelena-basta/dish/zelena-basta-burger/`, ar: `${SITE_URL}/ar/menu/zelena-basta/dish/zelena-basta-burger/` };
    for (const l of ['en', 'bs', 'ar'] as const) {
      expect(canonicalIn(pages[l])).toBe(urls[l]);
      // Every page names every other one, and itself, and the same x-default.
      expect(alternatesIn(pages[l])).toEqual({ ...urls, 'x-default': urls.en });
    }
    expect(pages.en).toContain('<html lang="en">');
    expect(pages.bs).toContain('<html lang="bs">');
    expect(pages.ar).toContain('<html lang="ar" dir="rtl">');
    expect(pages.bs).toContain('<meta property="og:locale" content="bs_BA" />');
    expect(pages.ar).toContain('<meta property="og:locale" content="ar_AR" />');
  });
});

describe('a dish’s page in Bosnian and in Arabic', () => {
  it('is written in its language: title, description, heading, the words around it, and its other names as one line', () => {
    const bs = dishPage('bs');
    expect(bs).toContain('<title>Zelena Bašta burger — 15,50 KM · Zelena Bašta, Mostar</title>');
    expect(bs).toContain('<meta name="description" content="Zelena Bašta burger — Zelena Bašta, Mostar, 15,50 KM. Junetina i čedar. Naručite sa svog stola.');
    expect(bs).toContain('<h1>Zelena Bašta burger</h1>');
    expect(bs).toContain('Alergeni: gluten, mlijeko i mliječni proizvodi.');
    expect(bs).toContain('<p>Junetina i čedar</p>');
    expect(bs).toContain('Poznato i kao: <span lang="en">Zelena Bašta Burger</span> · <span lang="ar" dir="rtl">برجر Zelena Bašta</span>');
    expect(bs).toContain('<a href="/bs/menu/zelena-basta/">Meni</a>');
    expect(bs).toContain('alt="Zelena Bašta burger — Zelena Bašta, Mostar"');
    // Links to the other two versions of the same page.
    expect(bs).toContain('<a href="/ar/menu/zelena-basta/dish/zelena-basta-burger/" hreflang="ar" lang="ar">العربية</a>');

    const ar = dishPage('ar');
    expect(ar).toContain('<h1>برجر Zelena Bašta</h1>');
    expect(ar).toContain('مسببات الحساسية: الغلوتين، الحليب ومشتقاته'.replace('، ', ', '));
    // No Arabic description: the English one, never an empty field.
    expect(ar).toContain('<p>Beef &amp; cheddar</p>');
    expect(ar).toContain('<a href="/ar/menu/zelena-basta/food/">');
  });

  it('says the same in its structured data: names, addresses, language and the one restaurant', () => {
    const graph = dishGraph(venue, food, burgers, burger, 'ar')['@graph'] as Record<string, unknown>[];
    const type = (t: string) => graph.find((n) => n['@type'] === t || (Array.isArray(n['@type']) && (n['@type'] as string[]).includes(t)))!;
    const dish = type('MenuItem');
    expect(dish).toMatchObject({
      name: 'برجر Zelena Bašta', url: `${SITE_URL}/ar/menu/zelena-basta/dish/zelena-basta-burger/`,
      // One dish, one @id, whichever language names it.
      '@id': `${SITE_URL}/menu/zelena-basta/dish/zelena-basta-burger/#dish`,
      offers: { price: '15.50', priceCurrency: 'BAM', offeredBy: { '@id': `${SITE_URL}/#restaurant` } },
    });
    const page = type('WebPage');
    expect(page).toMatchObject({
      url: `${SITE_URL}/ar/menu/zelena-basta/dish/zelena-basta-burger/`, inLanguage: 'ar', about: { '@id': `${SITE_URL}/#restaurant` },
      primaryImageOfPage: { '@type': 'ImageObject', url: `${SITE_URL}/menu/b/768.webp?v=1` },
    });
    expect(type('Restaurant')['@id']).toBe(`${SITE_URL}/#restaurant`);
    const crumbs = (type('BreadcrumbList').itemListElement as { item: string; name: string }[]);
    expect(crumbs.map((c) => c.item)).toEqual([`${SITE_URL}/ar/`, `${SITE_URL}/ar/menu/zelena-basta/`, `${SITE_URL}/ar/menu/zelena-basta/food/`, `${SITE_URL}/ar/menu/zelena-basta/dish/zelena-basta-burger/`]);
    expect(crumbs[1].name).toBe('القائمة');
    expect(() => JSON.parse(JSON.stringify(graph))).not.toThrow();
  });

  it('marks a dish vegetarian only where the menu does', () => {
    const graph = menuGraph(venue, menu, 'bs')['@graph'] as Record<string, unknown>[];
    const sections = (graph[1].hasMenuSection as { hasMenuItem: { name: string; suitableForDiet: unknown }[] }[]);
    const items = sections.flatMap((s) => s.hasMenuItem);
    expect(items.find((i) => i.name === 'Jaja Benedikt')!.suitableForDiet).toBe('https://schema.org/VegetarianDiet');
    // The fixture's pack names no diet every dish suits, so a dish the menu does not mark has none.
    expect(items.find((i) => i.name === 'Lava kolač')!.suitableForDiet).toBeUndefined();
  });
});

describe('the menu and the home page in a language', () => {
  it('list every dish in that language with a small photo by address, lazy (hidden HTML never fetches it)', () => {
    const html = menuBody(venue, menu, 'bs');
    expect(html).toContain('<h1>Zelena Bašta — Meni</h1>');
    expect(html).toContain('<a href="/bs/menu/zelena-basta/dish/zelena-basta-burger/">Zelena Bašta burger</a></strong> — 15,50 KM');
    expect(html).toContain('<img src="/menu/b/sq-240.webp?v=1" alt="Zelena Bašta burger — Zelena Bašta, Mostar" width="240" height="240" loading="lazy" decoding="async" />');
    expect(html).toContain('Cijene su u KM (BAM)');
    expect(html).not.toMatch(/data:image/);
  });

  it('draw a home page with no photographs of its own without an image, and link the menu in its language', () => {
    // A pack with no website of its own gets the home page written from its facts (restaurants/_base/seo.ts, home: 'facts').
    const html = factsHomeBody(venue, 'ar');
    // Every image there is is lazy: an eager one would be fetched by every visitor, whose app hides this HTML.
    expect((html.match(/<img /g) ?? []).length).toBe((html.match(/<img [^>]*loading="lazy"/g) ?? []).length);
    expect(html).not.toContain('/site/hero-wide');
    expect(html).toContain('<a href="/ar/menu/zelena-basta/">');
  });

  it('keep the home page’s photograph to the home page in each language', () => {
    const poster = new RegExp(POSTER_PATHS.slice(1, -1));
    expect(['/', '/bs/', '/ar/', '/bs', '/ar'].every((p) => poster.test(p))).toBe(true);
    expect(['/bs/menu/zelena-basta/', '/ar/reserve/', '/menu/zelena-basta/'].some((p) => poster.test(p))).toBe(false);
  });

  it('preload the same screen at every language’s address', () => {
    expect(pageModules('/bs/menu/zelena-basta/', 'zelena-basta')).toEqual(pageModules('/menu/zelena-basta/', 'zelena-basta'));
    expect(pageModules('/ar/menu/zelena-basta/dish/x/', 'zelena-basta')).toEqual(pageModules('/menu/zelena-basta/dish/x/', 'zelena-basta'));
    expect(pageModules('/ar/menu/zelena-basta/food/', 'zelena-basta')).toEqual(pageModules('/menu/zelena-basta/food/', 'zelena-basta'));
    expect(pageModules('/bs/reserve/', 'zelena-basta')).toEqual(['src/pages/ReservePage.tsx']);
    expect(pageModules('/ar/privacy/', 'zelena-basta')).toEqual(pageModules('/privacy/', 'zelena-basta'));
    expect(pageModules('/bs/', 'zelena-basta')).toEqual(pageModules('/', 'zelena-basta'));
  });

  it('write the privacy notice in each language at its own address', () => {
    expect(privacyPageBody(venue, 'bs')).toContain('<a href="/bs/menu/zelena-basta/">Meni</a>');
    expect(privacyPageGraph(venue, 'ar')).toMatchObject({ url: `${SITE_URL}/ar/privacy/`, inLanguage: 'ar' });
  });
});

describe('the sitemap and llms.txt', () => {
  it('list each language’s page with all its alternates', () => {
    const family = languageAlternates(menuPath('zelena-basta'));
    const xml = sitemapXml(LOCALES.map((l) => ({ path: localePath(menuPath('zelena-basta'), l), priority: 0.9, alternates: family })), '2026-11-16');
    for (const l of LOCALES) {
      expect(xml).toContain(`<loc>${SITE_URL}${localePath('/menu/zelena-basta/', l)}</loc>`);
    }
    // Three entries, each naming four alternates.
    expect(xml.match(/<xhtml:link rel="alternate" hreflang="bs" href="[^"]+\/bs\/menu\/zelena-basta\/" \/>/g)).toHaveLength(3);
    expect(xml.match(/hreflang="x-default"/g)).toHaveLength(3);
  });

  it('say once which languages every page is in, and give the main pages’ three addresses', () => {
    const txt = llmsTxt(venue, menu);
    expect(txt).toContain('Every page is in English, Bosnian and Arabic');
    expect(txt).toContain(`- Full menu with prices: [English](${SITE_URL}/menu/zelena-basta/) · [Bosanski](${SITE_URL}/bs/menu/zelena-basta/) · [العربية](${SITE_URL}/ar/menu/zelena-basta/)`);
  });
});

describe('Netlify’s rules', () => {
  const rules = (text: string) => text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split(/\s+/));
  const zelenaBasta = rules(hostingRules().redirects);
  const at = (from: string) => zelenaBasta.findIndex(([f]) => f === from);

  it('answer a dish address with no page "404" with the app, before the menu’s own rule answers 200', () => {
    for (const p of ['', '/bs', '/ar']) {
      expect(zelenaBasta[at(`${p}/menu/:venue/dish/*`)]).toEqual([`${p}/menu/:venue/dish/*`, '/index.html', '404']);
    }
    // Not forced ("404", not "404!"): a dish page the build wrote is a file, and a file wins (shadowing).
    expect(at('/menu/:venue/dish/*')).toBeLessThan(at('/menu/*'));
    expect(at('/bs/menu/:venue/dish/*')).toBeLessThan(at('/bs/menu/*'));
    expect(appRedirects().join('\n')).toContain('/ar/menu/:venue/dish/*');
  });

  it('serve the app at the Bosnian and Arabic addresses the build may not have written', () => {
    for (const from of ['/bs/menu/*', '/ar/menu/*', '/bs/reserve', '/ar/reserve', '/bs/privacy', '/ar/privacy']) {
      expect(zelenaBasta[at(from)]).toEqual([from, '/index.html', '200']);
    }
  });

  it('match routes in the app for every prefixed address', () => {
    const app = readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
    for (const route of ['/bs/menu/:venue', '/bs/menu/:venue/:type', '/bs/menu/:venue/dish/:dishSlug', '/bs/reserve', '/bs/privacy',
      '/ar/menu/:venue', '/ar/menu/:venue/:type', '/ar/menu/:venue/dish/:dishSlug', '/ar/reserve', '/ar/privacy']) {
      expect(app).toContain(`<Route path="${route}"`);
    }
  });
});

describe('the app’s head, by address (usePageMeta)', () => {
  it('ends with the canonical and hreflang the HTML at that address has', () => {
    // The menu, opened at /bs/menu/zelena-basta/ (the app runs it in Bosnian): the Bosnian address.
    expect(headFor('/menu/zelena-basta/', 'bs')).toEqual({ canonical: '/bs/menu/zelena-basta/', alternates: languageAlternates('/menu/zelena-basta/') });
    expect(headFor('/menu/zelena-basta/', 'en').canonical).toBe('/menu/zelena-basta/');
    // A dish's page, its address carried in from DishLink.
    expect(headFor('/menu/zelena-basta/dish/zelena-basta-burger/', 'ar').canonical).toBe('/ar/menu/zelena-basta/dish/zelena-basta-burger/');
    // The home page passes its own; a page in one language only passes null.
    expect(headFor('/bs/', 'bs', languageAlternates('/'))).toEqual({ canonical: '/bs/', alternates: languageAlternates('/') });
    expect(headFor('/stari-mlin/', 'bs', null)).toEqual({ canonical: '/stari-mlin/', alternates: {} });
  });
});

describe('questions the live menu answers (menu-faq.ts)', () => {
  afterEach(() => setSiteFacts(null));

  it('are asked only of what the menu has, with real prices, in all three languages', () => {
    const faq = menuFaq(menu);
    expect(faq.en.map((e) => e.q)).toEqual([
      'Does Zelena Bašta serve breakfast?', 'How much is a burger at Zelena Bašta?', 'How much is a dessert at Zelena Bašta?', 'Are there vegetarian dishes at Zelena Bašta?',
    ]);
    expect(faq.en[1].a).toBe('The 2 burgers on the menu cost 12.00–15.50 KM, among them Zelena Bašta Burger and Classic.');
    expect(faq.bs[1].a).toBe('Burgeri na meniju koštaju 12,00–15,50 KM, među njima Zelena Bašta burger i Classic.');
    expect(faq.ar.length).toBe(faq.en.length);
    expect(menuFaq(null)).toEqual({ en: [], bs: [], ar: [] });
  });

  it('are the same words on the page and in its FAQPage data, and in the file the live page reads', () => {
    const facts = menuFaq(menu);
    const fromFile = parseSiteFacts(JSON.parse(JSON.stringify(facts)));
    expect(fromFile).toEqual(facts);
    for (const l of LOCALES) {
      const entries = venueFaq(venue, l, true, false, fromFile);
      expect(entries).toEqual(expect.arrayContaining(facts[l]));
      const data = (homeGraph(venue, l, true, false, fromFile)['@graph'].find((n) => (n as { '@type': string })['@type'] === 'FAQPage') as
        { mainEntity: { name: string; acceptedAnswer: { text: string } }[] }).mainEntity.map((q) => ({ q: q.name, a: q.acceptedAnswer.text }));
      expect(data).toEqual(entries);
    }
    // The prerendered page: set by the build, then read by default.
    setSiteFacts(facts);
    expect(homeBody(venue, 'bs')).toContain(facts.bs[0].q);
    expect(parseSiteFacts({ en: [{ q: 1 }] })).toBeNull();
  });
});
