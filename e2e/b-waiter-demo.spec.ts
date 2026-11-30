import { test, expect, type Page } from '@playwright/test';

/**
 * Phase 1, workstream B on the offline demo (the real migrations and functions in PGlite, no
 * stubs): Casa Demo opens with table 13 served from the waiter's phone and a cart its guests
 * are putting together (src/demo/seed/phase1/waiter.ts). Gated like demo-smoke.spec.ts:
 *
 *   npm run build:demo
 *   npx vite preview --mode demo --port 4482 --strictPort
 *   E2E_DEMO_URL=http://localhost:4482 npx playwright test e2e/b-waiter-demo.spec.ts --project=desktop --project=mobile-chrome
 */
const DEMO_URL = process.env.E2E_DEMO_URL ?? '';
test.skip(!DEMO_URL, 'E2E_DEMO_URL is not set');
test.use({ baseURL: DEMO_URL || undefined });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('[data-demo-splash]')).toHaveCount(0, { timeout: 120_000 });
}

test('the waiter opens table 13 from her phone: its rounds, the guests\' cart, and a round sent from the pad', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await open(page, '/waiter');
  // The demo's database worker writes to IndexedDB lazily; a full reload in the first seconds
  // after seeding can cut that write off, and the next page then seeds again with new ids
  // (see demo-smoke.spec.ts). This test reloads, so it lets the first write finish.
  await page.waitForTimeout(5_000);
  await page.getByRole('button', { name: 'New order' }).click();
  await page.getByRole('button', { name: /^Table 13,/ }).click();
  await expect(page).toHaveURL(/\/waiter\/table\/[^/]+\/order$/);
  const checkPath = new URL(page.url()).pathname.replace(/\/order$/, '');

  await test.step('the table\'s check shows what she rang in and what the guests have in their cart', async () => {
    await open(page, checkPath);
    const rounds = page.locator('section[aria-label="Rounds"]');
    await expect(rounds.getByText('Casa Burger')).toBeVisible({ timeout: 30_000 });
    await expect(rounds.getByText('No onion')).toBeVisible();
    const cart = page.locator('section[aria-label="The guests\' cart"]');
    await expect(cart.getByText('Basque Cheesecake')).toBeVisible();
    await expect(cart.getByText(/Kenan/).first()).toBeVisible();
    await expect(page.locator('section[aria-label="What the table owes"]')).toContainText('KM');
  });

  await test.step('two taps on the pad and Send put a third round on the check', async () => {
    await open(page, `${checkPath}/order`);
    const key = page.locator('section[aria-label="Quick keys"] [data-pad-item]').first();
    await expect(key).toBeVisible({ timeout: 30_000 });
    const dish = ((await key.getAttribute('aria-label')) ?? '').split(',')[0];
    await key.click();
    await key.click();
    await expect(page.getByRole('button', { name: /^This round: 2 for/ })).toBeVisible();
    await page.getByRole('button', { name: /^Send/ }).click();
    await expect(page).toHaveURL(new RegExp(`${checkPath}$`), { timeout: 30_000 });
    await expect(page.locator('section[aria-label="Rounds"]').getByText(dish).first()).toBeVisible();
  });

  expect(errors).toEqual([]);
});
