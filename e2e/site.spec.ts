import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';

/**
 * The website at `/` (zelenabasta.example): the fixture pack's first
 * restaurant, Zelena Bašta. The pack brings no website of its own, so this is
 * restaurants/_base's 'classic' template written from the restaurant's facts
 * alone (restaurants/_base/site/defaults.ts). The menu lives at
 * /menu/zelena-basta; the site must get a visitor there in one tap, in their
 * language, without errors.
 */

const setLocale = async (page: Page, locale: 'en' | 'bs' | 'ar') => {
  await page.addInitScript((l) => localStorage.setItem('zb-lang', l as string), locale);
};

/** Console errors and uncaught exceptions while the page is open. */
const collectErrors = (page: Page) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
};

const LANGUAGE_BUTTON = /^(Change language|Promijeni jezik|تغيير اللغة):/;

test.describe('website', () => {
  test('renders the home page with a working "View the menu" link', async ({ page }) => {
    const errors = collectErrors(page);
    await setLocale(page, 'en');
    await page.goto('/');

    // The name is the headline; what it is and where, under it.
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Zelena Bašta');
    await expect(page.getByText('Garden Grill & Wine · Mostar')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Questions, answered' })).toBeAttached();
    await expect(page.getByRole('heading', { name: 'Come and find us' })).toBeAttached();

    const cta = page.getByRole('link', { name: 'View the menu', exact: true }).first();
    await expect(cta).toHaveAttribute('href', '/menu/zelena-basta/');
    await cta.click();
    await expect(page).toHaveURL(/\/menu\/zelena-basta\/$/);
    await expect(page.getByRole('button', { name: /Food/ }).first()).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('every link to the menu leads to this restaurant’s menu', async ({ page }) => {
    await setLocale(page, 'en');
    await page.goto('/');
    const links = page.getByRole('link', { name: 'View the menu', exact: true });
    await expect(links.first()).toBeVisible();
    const hrefs = await links.evaluateAll((all) => all.map((a) => a.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThanOrEqual(2);
    expect(new Set(hrefs)).toEqual(new Set(['/menu/zelena-basta/']));
  });

  test('switches to Bosnian, then to Arabic right-to-left', async ({ page }) => {
    const errors = collectErrors(page);
    await setLocale(page, 'en');
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    await page.getByRole('button', { name: LANGUAGE_BUTTON }).click();
    await page.getByRole('menuitem', { name: 'Bosanski' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Zelena Bašta');
    await expect(page.locator('html')).toHaveAttribute('lang', 'bs');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByRole('link', { name: 'Pogledajte meni', exact: true }).first()).toHaveAttribute('href', '/menu/zelena-basta/');
    // Each language has its own address.
    await expect(page).toHaveURL(/\/bs\/$/);

    await page.getByRole('button', { name: LANGUAGE_BUTTON }).click();
    await page.getByRole('menuitem', { name: 'العربية' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await expect(page.getByRole('link', { name: 'تصفّح القائمة', exact: true }).first()).toHaveAttribute('href', '/menu/zelena-basta/');
    await expect(page).toHaveTitle('Zelena Bašta — Garden Grill & Wine، Mostar');
    await expect(page).toHaveURL(/\/ar\/$/);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('shows the facts it has, and nothing for the ones it lacks', async ({ page }) => {
    await setLocale(page, 'en');
    await page.goto('/');
    const visit = page.locator('#visit');
    await expect(visit.getByText('Ulica Lipa 7')).toBeAttached();
    await expect(visit.getByRole('link', { name: '+387 36 555 010' })).toHaveAttribute('href', 'tel:+38736555010');
    await expect(visit.getByText('Monday – Thursday')).toBeAttached();
    await expect(visit.getByText('10:00 – 22:00')).toBeAttached();
    await expect(visit.getByText('Friday – Sunday')).toBeAttached();
    // The fixture restaurant has no map link, no Instagram and no Facebook (pack.ts): no link to any of them.
    await expect(visit.getByRole('link', { name: /Directions/ })).toHaveCount(0);
    await expect(visit.getByRole('link', { name: /Instagram/ })).toHaveCount(0);
    await expect(visit.getByText(/TBD|Facebook/)).toHaveCount(0);
  });

  test('answers the questions guests ask, on the page and as FAQ data', async ({ page }) => {
    await setLocale(page, 'en');
    await page.goto('/');
    const faq = page.locator('#faq');
    await expect(faq.getByText('Where is Zelena Bašta?')).toBeVisible();
    await expect(faq.getByText('Zelena Bašta is at Ulica Lipa 7, Mostar, Bosnia and Herzegovina.')).toBeVisible();
    await faq.getByText('Can I order from my table?').click();
    await expect(faq.getByText(/your order goes straight to the kitchen/)).toBeVisible();
    const graphs = await page.locator('script[type="application/ld+json"]').allTextContents();
    const nodes = graphs.flatMap((g) => JSON.parse(g)['@graph'] ?? []);
    const faqNode = nodes.find((n: { '@type': string }) => n['@type'] === 'FAQPage');
    expect(faqNode.mainEntity.length).toBeGreaterThanOrEqual(5);
  });

  test('describes the restaurant to search engines', async ({ page }) => {
    await setLocale(page, 'en');
    await page.goto('/');
    await expect(page).toHaveTitle('Zelena Bašta — Garden Grill & Wine, Mostar');
    const graphs = await page.locator('script[type="application/ld+json"]').allTextContents();
    const place = graphs.flatMap((g) => JSON.parse(g)['@graph'] ?? [])
      .find((n: { '@type': unknown }) => Array.isArray(n['@type']) && (n['@type'] as string[]).includes('Restaurant'));
    expect(place.telephone).toBe('+38736555010');
    expect(place.address).toMatchObject({ streetAddress: 'Ulica Lipa 7', postalCode: '88000', addressLocality: 'Mostar' });
    // No pin in pack.ts, so none is made up.
    expect(place.geo).toBeUndefined();
    expect(place.openingHoursSpecification[0]).toMatchObject({ opens: '10:00', closes: '22:00' });
    expect(place.openingHoursSpecification[1]).toMatchObject({ opens: '10:00', closes: '24:00' });
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/$/);
    await expect(page.locator('link[rel="alternate"][hreflang="bs"]')).toHaveAttribute('href', /\/bs\/$/);
    // No photographs in the pack: a link preview without an image, never someone else's.
    await expect(page.locator('meta[property="og:image"]')).toHaveCount(0);
  });

  test('opens in the language of its address', async ({ page }) => {
    await setLocale(page, 'en');
    // Typed without the slash, it still lands on the page's own address.
    await page.goto('/bs');
    await expect(page.getByRole('link', { name: 'Pogledajte meni', exact: true }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/bs\/$/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/bs\/$/);
    await page.goto('/ar/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('link', { name: 'تصفّح القائمة', exact: true }).first()).toBeVisible();
  });

  // Most AI answer engines read the HTML and run no JavaScript.
  test('serves real words to crawlers that run no JavaScript', async ({ page }) => {
    const html = await (await page.request.get('/')).text();
    expect(html).toContain('<div data-prerender>');
    expect(html).toContain('<h1>Zelena Bašta</h1>');
    expect(html).toContain('Where is Zelena Bašta?');
    expect(html).toMatch(/<script type="application\/ld\+json">.*"FAQPage"/);
    expect(html).toMatch(/<link rel="alternate" hreflang="ar" href="[^"]+\/ar\/" \/>/);
    // Canonical addresses end in "/", the form the host serves every page at.
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/[^"]+\/" \/>/);
  });

  test('publishes robots.txt, a sitemap and llms.txt', async ({ page }) => {
    const robots = await (await page.request.get('/robots.txt')).text();
    expect(robots).toContain('User-agent: GPTBot');
    expect(robots).toContain('Disallow: /admin');
    expect(robots).toMatch(/Sitemap: https:\/\/.+\/sitemap\.xml/);
    const sitemap = await (await page.request.get('/sitemap.xml')).text();
    expect(sitemap).toMatch(/<loc>https:\/\/.+\/bs\/<\/loc>/);
    expect(sitemap).toMatch(/<loc>https:\/\/.+\/menu\/zelena-basta\/<\/loc>/);
    const llms = await (await page.request.get('/llms.txt')).text();
    expect(llms).toMatch(/^# Zelena Bašta/);
    expect(llms).toContain('- Address: Ulica Lipa 7, Mostar, Bosnia and Herzegovina');
  });

  test('a dish’s link opens that dish on the menu', async ({ page }) => {
    await setLocale(page, 'en');
    await page.goto('/menu/zelena-basta/food/?dish=item-burger');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Garden Burger' })).toBeVisible();
  });

  test('a dish opened from its own address keeps that address as its canonical while it is open', async ({ page }) => {
    // The rows DishLink reads its slugs from (the fixture's menu has no categories joined in).
    await page.route((url) => url.pathname.endsWith('/rest/v1/menu_items') && (url.searchParams.get('select') ?? '').includes('subcategories('), (route) =>
      route.fulfill({
        status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify([{ id: 'item-burger', name: 'Garden Burger', subcategories: { name: 'Burgers', categories: { name: 'Food' } } }]),
      }));
    await setLocale(page, 'en');
    await page.goto('/menu/zelena-basta/dish/garden-burger/');
    await expect(page).toHaveURL(/\/menu\/zelena-basta\/food\/\?section=burgers&dish=item-burger$/);
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Garden Burger' })).toBeVisible();
    // What the dish's prerendered page says (scripts/seo-prerender.ts), not the category's.
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/menu\/zelena-basta\/dish\/garden-burger\/$/);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', /\/menu\/zelena-basta\/dish\/garden-burger\/$/);
    await expect(page).toHaveTitle('Garden Burger — 18.00 KM · Zelena Bašta, Mostar');

    // Closed, the page is the category again.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/menu\/zelena-basta\/food\/$/);
    await expect(page).toHaveTitle('Food — Zelena Bašta menu, Mostar');
  });

  test('a dish tapped on the menu leaves the category its canonical', async ({ page }) => {
    await setLocale(page, 'en');
    await page.goto('/menu/zelena-basta/food/?dish=item-burger');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/menu\/zelena-basta\/food\/$/);
  });

  test('the privacy notice is a page of its own, before and after the app runs', async ({ page }) => {
    // What a crawler that runs no JavaScript reads at /privacy/.
    const html = await (await page.request.get('/privacy/')).text();
    expect(html).toContain('<title>Trust, Privacy &amp; Terms — Zelena Bašta</title>');
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/[^"]+\/privacy\/" \/>/);
    expect(html).toContain('<h1>Trust, Privacy &amp; Terms</h1>');
    expect(html).toContain('Card payments are PCI-safe');
    expect(html).not.toContain('<h1>Zelena Bašta</h1>');

    await setLocale(page, 'en');
    await page.goto('/');
    await page.getByRole('link', { name: 'Privacy', exact: true }).click();
    await expect(page).toHaveURL(/\/privacy\/$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Trust, Privacy & Terms' })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/privacy\/$/);
  });

  // Every public page is in three languages, each at its own address (src/lib/seo/locale-path.ts).
  const FAMILY = (path: string) => [['en', path], ['bs', `/bs${path}`], ['ar', `/ar${path}`], ['x-default', path]];

  test('the menu is in three languages, each at its own address naming the other two', async ({ page }) => {
    for (const [lang, address] of FAMILY('/menu/zelena-basta/').slice(0, 3)) {
      const html = await (await page.request.get(address)).text();
      expect(html).toContain(`<link rel="canonical" href="https://zelenabasta.example${address}" />`);
      for (const [other, href] of FAMILY('/menu/zelena-basta/')) {
        expect(html).toContain(`<link rel="alternate" hreflang="${other}" href="https://zelenabasta.example${href}" />`);
      }
      expect(html).toMatch(new RegExp(`<html lang="${lang}"${lang === 'ar' ? ' dir="rtl"' : ''}>`));
    }
    const bs = await (await page.request.get('/bs/menu/zelena-basta/')).text();
    expect(bs).toContain('<title>Meni — Zelena Bašta, Mostar</title>');
    expect(bs).toContain('<h1>Zelena Bašta — Meni</h1>');
    expect(bs).toContain('<meta property="og:locale" content="bs_BA" />');
  });

  test('a Bosnian address opens in Bosnian whatever the phone saved, with the head its HTML had, and follows a change of language', async ({ page }) => {
    await setLocale(page, 'en');
    await page.goto('/bs/menu/zelena-basta/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'bs');
    await expect(page.getByRole('button', { name: /Hrana/ }).first()).toBeVisible();
    await expect(page).toHaveTitle('Meni — Zelena Bašta, Mostar');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://zelenabasta.example/bs/menu/zelena-basta/');
    await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(4);
    await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveAttribute('href', 'https://zelenabasta.example/ar/menu/zelena-basta/');
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'bs_BA');

    // Arabic: the address follows, query kept, the page turns right-to-left.
    await page.goto('/bs/menu/zelena-basta/?from=test');
    await page.getByRole('button', { name: LANGUAGE_BUTTON }).first().click();
    await page.getByRole('menuitem', { name: 'العربية' }).click();
    await expect(page).toHaveURL(/\/ar\/menu\/zelena-basta\/\?from=test$/);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://zelenabasta.example/ar/menu/zelena-basta/');
    // English: the address without a prefix.
    await page.getByRole('button', { name: LANGUAGE_BUTTON }).first().click();
    await page.getByRole('menuitem', { name: 'English' }).click();
    await expect(page).toHaveURL(/\/menu\/zelena-basta\/\?from=test$/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://zelenabasta.example/menu/zelena-basta/');
  });

  test('the booking page and the privacy notice are in three languages too', async ({ page }) => {
    for (const path of ['/privacy/', '/reserve/']) {
      for (const [lang, address] of FAMILY(path).slice(0, 3)) {
        const html = await (await page.request.get(address)).text();
        expect(html).toMatch(new RegExp(`<html lang="${lang}"`));
      }
    }
    const privacy = await (await page.request.get('/ar/privacy/')).text();
    expect(privacy).toContain('<link rel="canonical" href="https://zelenabasta.example/ar/privacy/" />');
    expect(privacy).toContain('<link rel="alternate" hreflang="bs" href="https://zelenabasta.example/bs/privacy/" />');
    await setLocale(page, 'en');
    await page.goto('/bs/privacy/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'bs');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://zelenabasta.example/bs/privacy/');
  });

  test('a dish opened from its Bosnian address opens in Bosnian on the Bosnian category page, its own address canonical', async ({ page }) => {
    await page.route((url) => url.pathname.endsWith('/rest/v1/menu_items') && (url.searchParams.get('select') ?? '').includes('subcategories('), (route) =>
      route.fulfill({
        status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify([{ id: 'item-burger', name: 'Garden Burger', subcategories: { name: 'Burgers', categories: { name: 'Food' } } }]),
      }));
    await setLocale(page, 'en');
    await page.goto('/bs/menu/zelena-basta/dish/garden-burger/');
    await expect(page).toHaveURL(/\/bs\/menu\/zelena-basta\/food\/\?section=burgers&dish=item-burger$/);
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'bs');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://zelenabasta.example/bs/menu/zelena-basta/dish/garden-burger/');
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute('href', 'https://zelenabasta.example/menu/zelena-basta/dish/garden-burger/');
  });

  test('an address that is no page says so to search engines', async ({ page }) => {
    await setLocale(page, 'en');
    await page.goto('/this-page-does-not-exist');
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    // Nor the home page's title on the tab.
    await expect(page).toHaveTitle('Page not found — Zelena Bašta');
    // Not the home page's canonical, nor its language alternates.
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(0);

    // A page found again says what it is.
    await page.getByRole('link', { name: 'Back to Menu' }).click();
    await expect(page).toHaveURL(/\/menu\/zelena-basta\/$/);
    await expect(page).not.toHaveTitle(/Page not found/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /^index/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/menu\/zelena-basta\/$/);
  });

  test('a staff sign-in screen is nobody’s search result', async ({ page }) => {
    for (const path of ['/admin/login', '/waiter/login']) {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
      await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    }
  });
});
