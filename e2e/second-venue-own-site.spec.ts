import { test, expect } from './fixtures';
import { installSecondVenueStubs } from './second-venue-fixtures';

/**
 * The fixture pack's second restaurant on its own site, starimlin.example:
 * this code built with VITE_HOME_VENUE=stari-mlin (src/lib/home-venue.ts).
 * Its website is restaurants/_base's 'ristorante' template written from its
 * facts. Runs against that build only, and is skipped in the normal run
 * against the first restaurant's:
 *
 *   RESTAURANT=fixture VITE_HOME_VENUE=stari-mlin npx vite build --mode e2e --outDir dist-e2e-stari-mlin
 *   npx vite preview --outDir dist-e2e-stari-mlin --port 4184
 *   E2E_HOME_VENUE=stari-mlin E2E_BASE_URL=http://localhost:4184 npx playwright test e2e/second-venue-own-site.spec.ts
 *
 * The e2e build has no database, so it writes no dish or course pages, and
 * this file does not check them.
 */
test.skip(process.env.E2E_HOME_VENUE !== 'stari-mlin', 'the second restaurant’s own build only');

test.describe('the second restaurant’s own site', () => {
  test('opens on its own website, with nothing of the first restaurant’s', async ({ page }) => {
    await installSecondVenueStubs(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Stari Mlin' })).toBeVisible();
    // Where it is: the street from pack.ts, as a heading of the visit section.
    await expect(page.getByRole('heading', { level: 2, name: 'Obala Mlinara 3', exact: true })).toBeAttached();
    await expect(page.locator('html')).toHaveAttribute('data-venue', 'stari-mlin');
    await expect(page.getByText('Zelena Bašta')).toHaveCount(0);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest-stari-mlin.webmanifest');
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'Stari Mlin');
  });

  test('a shared link to its menu previews as Stari Mlin, and installs as Stari Mlin', async ({ page }) => {
    // What a link preview or a crawler reads: the HTML as served, before any code runs.
    const html = await (await page.request.get('/menu/stari-mlin/')).text();
    expect(html).toContain('<title>Menu — Stari Mlin, Travnik</title>');
    expect(html).toContain('<h1>Stari Mlin — Menu</h1>');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Stari Mlin" />');
    expect(html).not.toContain('<title>Zelena Bašta');
    for (const manifest of ['/manifest.webmanifest', '/manifest-stari-mlin.webmanifest']) {
      expect(await (await page.request.get(manifest)).json()).toMatchObject({ name: 'Stari Mlin', start_url: '/menu/stari-mlin/' });
    }
  });

  test('tells search engines and link previews it is starimlin.example', async ({ page }) => {
    const home = await (await page.request.get('/')).text();
    expect(home).toContain('<title>Stari Mlin — Cucina di Fiume, Travnik</title>');
    expect(home).toContain('<meta name="geo.placename" content="Travnik" />');
    expect(home).toContain('<link rel="canonical" href="https://starimlin.example/" />');
    expect(home).toContain('<meta property="og:site_name" content="Stari Mlin" />');
    // "Add to Home Screen" names the app before any script runs: this restaurant, on every language's home page.
    expect(home).toContain('<meta name="apple-mobile-web-app-title" content="Stari Mlin" />');
    expect(await (await page.request.get('/bs/')).text()).toContain('<meta name="apple-mobile-web-app-title" content="Stari Mlin" />');
    expect(home).not.toContain('<title>Zelena Bašta');

    expect(await (await page.request.get('/robots.txt')).text()).toContain('Sitemap: https://starimlin.example/sitemap.xml');
    const sitemap = await (await page.request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('<loc>https://starimlin.example/</loc>');
    expect(sitemap).toContain('<loc>https://starimlin.example/menu/stari-mlin/</loc>');
    expect(sitemap).not.toContain('zelena');
    expect(await (await page.request.get('/llms.txt')).text()).toMatch(/^# Stari Mlin/);
  });

  test('forwards the first restaurant’s addresses to the first restaurant’s own site', async ({ page }) => {
    const rules = (await (await page.request.get('/_redirects')).text())
      .split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split(/\s+/));
    expect(rules.slice(0, 4)).toEqual([
      ['/zelena-basta', 'https://zelenabasta.example/', '301!'],
      ['/zelena-basta/*', 'https://zelenabasta.example/', '301!'],
      ['/menu/zelena-basta', 'https://zelenabasta.example/menu/zelena-basta/', '301!'],
      ['/menu/zelena-basta/*', 'https://zelenabasta.example/menu/zelena-basta/:splat', '301!'],
    ]);
  });

  test('its old address lands on its root; /bs/ and /ar/ are its website in Bosnian and Arabic', async ({ page }) => {
    await installSecondVenueStubs(page);
    await page.goto('/stari-mlin');
    await expect(page).toHaveURL(/:\d+\/$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Stari Mlin' })).toBeVisible();

    await page.goto('/bs/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'bs');
    await page.goto('/ar/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

    // What a crawler reads at each: its own language, and the other two linked.
    for (const [path, lang] of [['/', 'en'], ['/bs/', 'bs'], ['/ar/', 'ar']]) {
      const html = await (await page.request.get(path)).text();
      expect(html).toMatch(new RegExp(`<html lang="${lang}"`));
      for (const other of ['/', '/bs/', '/ar/']) expect(html).toContain(`href="https://starimlin.example${other}"`);
    }
  });

  test('the website answers what people ask', async ({ page }) => {
    const home = await (await page.request.get('/')).text();
    const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(home)![1]) as { '@graph': { '@type': string }[] };
    expect(ld['@graph'].map((n) => n['@type'])).toEqual(expect.arrayContaining(['WebSite', 'FAQPage']));
    expect(home).toContain('Where is Stari Mlin?');
  });

  test('its privacy notice is its own, and a page of its own', async ({ page }) => {
    const html = await (await page.request.get('/privacy/')).text();
    expect(html).toContain('<title>Trust, Privacy &amp; Terms — Stari Mlin</title>');
    expect(html).toContain('<link rel="canonical" href="https://starimlin.example/privacy/" />');
    expect(html).toContain('href="/manifest-stari-mlin.webmanifest"');
    expect(html).not.toMatch(/Zelena Bašta/);
    expect(await (await page.request.get('/sitemap.xml')).text()).toContain('<loc>https://starimlin.example/privacy/</loc>');

    await installSecondVenueStubs(page);
    await page.goto('/privacy/');
    await expect(page.getByRole('heading', { level: 1, name: 'Trust, Privacy & Terms' })).toBeVisible();
    await expect(page.getByText(/Zelena Bašta/)).toHaveCount(0);
  });

  test('has its pages in three languages, each at its own address naming the other two', async ({ page }) => {
    expect(await (await page.request.get('/')).text()).toContain('<link rel="alternate" hreflang="bs" href="https://starimlin.example/bs/" />');
    for (const path of ['/menu/stari-mlin/', '/privacy/']) {
      for (const [lang, address] of [['en', path], ['bs', `/bs${path}`], ['ar', `/ar${path}`]]) {
        const html = await (await page.request.get(address)).text();
        expect(html).toMatch(new RegExp(`<html lang="${lang}"`));
        expect(html).toContain(`<link rel="canonical" href="https://starimlin.example${address}" />`);
        expect(html).toContain(`<link rel="alternate" hreflang="ar" href="https://starimlin.example/ar${path}" />`);
        expect(html).toContain(`<link rel="alternate" hreflang="x-default" href="https://starimlin.example${path}" />`);
      }
    }
    await installSecondVenueStubs(page);
    await page.goto('/ar/menu/stari-mlin/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://starimlin.example/ar/menu/stari-mlin/');
  });

  test('an address that is no page, and its staff sign-in, are nobody’s search result', async ({ page }) => {
    await installSecondVenueStubs(page);
    for (const path of ['/this-page-does-not-exist', '/admin/login']) {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
      await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    }
  });

  test('its booking page is its own, and it says a table can be reserved only while one can', async ({ page }) => {
    await installSecondVenueStubs(page);
    const ld = () => page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent ?? '').join('\n'));
    const options = (enabled: boolean) => page.route('**/rest/v1/rpc/guest_reservation_options', (route) => route.fulfill({
      status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(enabled
        ? { enabled, open: '12:00', close: '22:00', max_party: 8, days_ahead: 30, lead_minutes: 60, phone: null, note: null, today: '2026-11-13', now: '10:00' }
        : { enabled }),
    }));

    // This build is made without the database: the page it wrote is not listed, and is Stari Mlin's.
    const built = await (await page.request.get('/reserve/')).text();
    expect(built).toContain('<link rel="canonical" href="https://starimlin.example/reserve/" />');
    expect(built).toContain('<title>Reserve a table · Stari Mlin</title>');
    expect(built).toContain('<meta name="robots" content="noindex, follow" />');
    expect(built).toContain('<meta property="og:site_name" content="Stari Mlin" />');

    await options(false);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'Stari Mlin' })).toBeVisible();
    await expect(page.getByTestId('reserve-link')).toHaveCount(0);
    expect(await ld()).not.toMatch(/ReserveAction|acceptsReservations/);

    await options(true);
    await page.goto('/');
    const reserve = page.locator('main').getByTestId('reserve-link').first();
    await expect(reserve).toHaveAttribute('href', '/reserve/');
    await expect.poll(ld).toContain('"acceptsReservations":"https://starimlin.example/reserve/"');

    await reserve.click();
    await expect(page.getByRole('button', { name: 'Ask for this table' })).toBeVisible();
    await expect(page).toHaveTitle('Reserve a table at Stari Mlin, Travnik');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://starimlin.example/reserve/');
    await expect(page.getByText(/Zelena Bašta/)).toHaveCount(0);
  });

  test('a bare /menu is its menu, and the website leads to it', async ({ page }) => {
    await installSecondVenueStubs(page);
    await page.goto('/menu');
    await expect(page).toHaveURL(/\/menu\/stari-mlin\/$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Primi' })).toBeVisible();

    await page.goto('/');
    await page.getByRole('link', { name: 'View the menu' }).first().click();
    await expect(page).toHaveURL(/\/menu\/stari-mlin\/$/);
  });
});
