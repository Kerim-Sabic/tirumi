import { test, expect, type Page } from '@playwright/test';

/**
 * Round 2, UX pass: what the staff screens do when it is busy or the connection drops. On the
 * offline demo (the real database in PGlite), gated like demo-smoke.spec.ts:
 *
 *   npm run build:demo
 *   npx vite preview --outDir dist-demo --port 4482 --strictPort
 *   E2E_DEMO_URL=http://localhost:4482 npx playwright test e2e/i2-ux-staff.spec.ts --project=desktop --project=mobile-chrome --project=mobile-safari
 */
const DEMO_URL = process.env.E2E_DEMO_URL ?? '';
test.skip(!DEMO_URL, 'E2E_DEMO_URL is not set');
test.use({ baseURL: DEMO_URL || undefined });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('[data-demo-splash]')).toHaveCount(0, { timeout: 120_000 });
}

test('till: Pay stays in view on a 1280x800 screen, and a lost connection is said: cash is kept for later, card waits', async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, '/admin/till');
  await expect(page.getByText('Shift open')).toBeVisible({ timeout: 60_000 });

  await page.locator('section[aria-label="Open tables"] li button').filter({ hasText: /KM/ }).filter({ hasNotText: 'Paid' }).first().click();
  await expect(page.getByText('To pay')).toBeVisible();

  // The action row sits at the bottom of the screen while the check scrolls; it used to be about 270 px below it.
  const pay = page.getByRole('button', { name: /^Pay$/ });
  await expect(pay).toBeInViewport({ ratio: 1 });

  await pay.click();
  const record = page.getByRole('button', { name: /^Record .* Cash$/ });
  await expect(record).toBeEnabled();

  // Offline (docs/offline.md): said at once; cash is kept on the till and sent later, everything else waits.
  await context.setOffline(true);
  await expect(page.locator('[data-offline-band="offline"]').first()).toContainText('Offline');
  await expect(page.getByRole('button', { name: /^Save .* cash · sent when back online$/ })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Card', exact: true })).toBeDisabled();

  await context.setOffline(false);
  await expect(page.getByRole('button', { name: /^Record .* Cash$/ })).toBeEnabled();
  await expect(page.locator('[data-offline-band]')).toHaveCount(0);
});

test('kitchen: History never shows the open board under its name, and no Void button', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, '/kitchen');
  await expect(page.getByRole('button', { name: /^Start all \(\d+\)$/ }).first()).toBeVisible({ timeout: 60_000 });
  expect(await page.getByRole('button', { name: /^Void$/ }).count()).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'History' }).click();
  // Sampled straight after the tap and for a second after: the board's tickets (and their Void buttons) are gone at once.
  for (let i = 0; i < 10; i++) {
    expect(await page.getByRole('button', { name: /^Void$/ }).count()).toBe(0);
    expect(await page.getByRole('button', { name: /^Start all \(\d+\)$/ }).count()).toBe(0);
    await page.waitForTimeout(100);
  }
  await expect(page.getByText(/Nothing served yet|Served/).first()).toBeVisible();

  await page.getByRole('button', { name: 'Board', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Start all \(\d+\)$/ }).first()).toBeVisible({ timeout: 15_000 });
});

test('waiter phone: the pill says Offline as soon as the phone has no connection', async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/waiter');
  await expect(page.getByText('Live', { exact: true }).first()).toBeVisible({ timeout: 60_000 });

  await context.setOffline(true);
  await expect(page.getByText(/Offline/).first()).toBeVisible({ timeout: 5_000 });

  await context.setOffline(false);
  await expect(page.getByText('Live', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
});
