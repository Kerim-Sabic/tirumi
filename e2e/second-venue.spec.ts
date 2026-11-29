import { test, expect } from './fixtures';
import { installSecondVenueStubs, seatAtSecondVenue } from './second-venue-fixtures';

/**
 * Stari Mlin, the fixture pack's second restaurant: the same app in its own
 * room, on the first restaurant's site. Its menu
 * shows its own dishes, wears its own look ('ristorante'), and tells the
 * database which restaurant every request is about.
 */

test.describe('the second restaurant’s menu', () => {
  test('opens in its own look, with its four courses', async ({ page }) => {
    await installSecondVenueStubs(page);
    await page.goto('/menu/stari-mlin/');

    for (const course of ['Antipasti', 'Primi', 'Dolci', 'Drinks']) {
      await expect(page.getByRole('heading', { level: 2, name: course })).toBeVisible();
    }
    await expect(page.locator('html')).toHaveAttribute('data-venue', 'stari-mlin');
    // Nothing of the first restaurant's: not its name on the page or on the phone.
    await expect(page.getByRole('img', { name: 'Zelena Bašta' })).toHaveCount(0);
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'Stari Mlin');
    // The title and description name this restaurant once the app runs, not the pack's first one.
    await expect(page).toHaveTitle('Menu — Stari Mlin, Travnik');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', 'The whole Stari Mlin menu in Travnik, with prices.');
  });

  test('a course opens with its sections and dishes, every request naming Stari Mlin', async ({ page }) => {
    const seen: (string | undefined)[] = [];
    await installSecondVenueStubs(page, seen);
    await page.goto('/menu/stari-mlin/');
    await page.getByRole('heading', { level: 2, name: 'Primi' }).click();

    await expect(page).toHaveURL(/\/menu\/stari-mlin\/primi\//);
    await expect(page).toHaveTitle('Primi — Stari Mlin menu, Travnik');
    await expect(page.getByRole('heading', { level: 2, name: 'Pasta and Risotto' })).toBeVisible();
    await expect(page.getByText('Tagliatelle ai Funghi').first()).toBeVisible();
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set(['stari-mlin']));

    // The course tabs go where the home screen's links go: "Dolci" is /dolci/.
    await page.getByRole('navigation', { name: 'Menu', exact: true }).getByRole('button', { name: 'Dolci' }).click();
    await expect(page).toHaveURL(/\/menu\/stari-mlin\/dolci\//);
    await expect(page.getByText('Panna Cotta').first()).toBeVisible();
  });

  test('a course opened on a slow phone loads, and never says it has no dishes', async ({ page }) => {
    await installSecondVenueStubs(page);
    // The sections take a while, as on a slow phone opening a dish from Google.
    let release: () => void = () => {};
    const held = new Promise<void>((r) => { release = r; });
    await page.route('**/rest/v1/subcategories**', async (route) => { await held; await route.fallback(); });
    await page.goto('/menu/stari-mlin/antipasti/');
    await expect(page.getByRole('heading', { level: 1, name: 'Antipasti' }).or(page.getByText('Antipasti').first())).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page.getByText('No items available in this category yet.')).toHaveCount(0);
    release();
    await expect(page.getByText('Bruschetta al Pomodoro').first()).toBeVisible();
    await expect(page.getByText('No items available in this category yet.')).toHaveCount(0);
  });

  test('a course that doesn’t exist says so, on the page and on the tab', async ({ page }) => {
    await installSecondVenueStubs(page);
    await page.goto('/menu/stari-mlin/no-such-course/');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    // Not named after the address it was asked for ("no-such-course in Travnik").
    await expect(page).toHaveTitle('Page not found — Stari Mlin');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    await page.getByRole('link', { name: 'Back to Menu' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Dolci' })).toBeVisible();
    await expect(page).not.toHaveTitle(/Page not found/);
  });

  test('a seated guest sees their table and can open a course', async ({ page }) => {
    await installSecondVenueStubs(page);
    await seatAtSecondVenue(page);
    await page.goto('/menu/stari-mlin/');
    await expect(page.getByRole('button', { name: /Table 7/ })).toBeVisible();
    await page.getByRole('heading', { level: 2, name: 'Primi' }).click();
    await expect(page.getByText('Tagliatelle ai Funghi').first()).toBeVisible();
  });

  test('the first restaurant’s menu keeps its own look', async ({ page }) => {
    await page.goto('/menu/zelena-basta/');
    await expect(page.locator('html')).toHaveAttribute('data-venue', 'zelena-basta');
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
    await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'Zelena Bašta');
    await expect(page).toHaveTitle('Menu — Zelena Bašta, Mostar');
  });

  test('the first restaurant’s site sends the second one’s addresses to its own site, and lists none of them', async ({ page }) => {
    // Netlify's rules, first in the file so nothing of the first restaurant's
    // answers before them (scripts/seo-prerender.ts; the second site itself:
    // e2e/second-venue-own-site.spec.ts).
    const rules = (await (await page.request.get('/_redirects')).text())
      .split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.trim().split(/\s+/));
    expect(rules.slice(0, 4)).toEqual([
      ['/stari-mlin', 'https://starimlin.example/', '301!'],
      ['/stari-mlin/*', 'https://starimlin.example/', '301!'],
      ['/menu/stari-mlin', 'https://starimlin.example/menu/stari-mlin/', '301!'],
      ['/menu/stari-mlin/*', 'https://starimlin.example/menu/stari-mlin/:splat', '301!'],
    ]);
    expect(await (await page.request.get('/sitemap.xml')).text()).not.toContain('stari-mlin');
  });
});

test.describe('the second restaurant’s website', () => {
  // The fixture pack brings no website of its own: this is restaurants/_base's
  // 'ristorante' template, written from the restaurant's facts alone.
  test('shows its name, where it is and how to call, and leads to the menu', async ({ page }) => {
    await installSecondVenueStubs(page);
    await page.goto('/stari-mlin/');
    await expect(page.getByRole('heading', { level: 1, name: 'Stari Mlin' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-venue', 'stari-mlin');
    await expect(page.getByRole('heading', { level: 2, name: 'Obala Mlinara 3', exact: true })).toBeAttached();
    await expect(page.getByRole('link', { name: '+387 30 555 020' }).first()).toHaveAttribute('href', 'tel:+38730555020');
    await expect(page.getByText('Zelena Bašta')).toHaveCount(0);
    await page.getByRole('link', { name: 'View the menu' }).first().click();
    await expect(page).toHaveURL(/\/menu\/stari-mlin\/$/);
  });
});
