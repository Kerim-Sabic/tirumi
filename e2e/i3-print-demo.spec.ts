import { test, expect, type Page } from '@playwright/test';

/**
 * Print safety on the offline demo (the real migrations and functions in PGlite, no stubs): the demo control's "The bar printer goes
 * offline" unplugs the simulated bar printer, a table's drinks order cannot print, the alert appears on the kitchen display, and when
 * the printer comes back the ticket prints by itself and the alert goes. Gated like demo-smoke.spec.ts:
 *
 *   npm run build:demo -- --outDir dist-demo
 *   npx vite preview --outDir dist-demo --port 4762 --strictPort
 *   E2E_DEMO_URL=http://localhost:4762 npx playwright test e2e/i3-print-demo.spec.ts --project=desktop --project=mobile-chrome
 */
const DEMO_URL = process.env.E2E_DEMO_URL ?? '';
test.skip(!DEMO_URL, 'E2E_DEMO_URL is not set');
test.use({ baseURL: DEMO_URL || undefined });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('[data-demo-splash]')).toHaveCount(0, { timeout: 120_000 });
}

test('the bar printer goes offline, the alert appears, and it closes when the printer is back', async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await open(page, '/kitchen');
  await expect(page.getByRole('heading', { name: 'New', exact: true })).toBeVisible();
  // The first write of a fresh demo database is lazy: let it finish before anything reloads (see demo-smoke.spec.ts).
  await page.waitForTimeout(5_000);
  await expect(page.getByTestId('print-alert-bar')).toHaveCount(0);

  await page.getByRole('button', { name: 'Open the demo controls' }).click();
  await page.getByRole('button', { name: /The bar printer goes offline/ }).click();
  await expect(page.getByText(/The bar printer is offline\. Table \d+ ordered a drink/).first()).toBeVisible({ timeout: 30_000 });

  // The bar printer is shown offline, then half a minute on the drink's ticket fails and the alert says which table.
  const bar = page.getByTestId('print-alert-bar');
  await expect(bar.getByTestId('print-offline')).toContainText('Bar is offline', { timeout: 90_000 });
  // The demo's delivery orders (src/demo/seed/phase1/delivery.ts) have bar lines too: their ticket can fail as well,
  // so the drink's alert is the one that names a table.
  const alert = bar.getByTestId('print-failure').filter({ hasText: /Ticket for table \d+ did not print/ });
  await expect(alert).toHaveCount(1, { timeout: 120_000 });
  await expect(alert.getByText(/Ticket for table \d+ did not print/)).toBeVisible();
  await expect(alert.getByText(/The Bar printer is offline|The bar printer is offline/i)).toBeVisible();
  await expect(alert.getByRole('button', { name: 'Reprint' })).toBeVisible();
  await expect(alert.getByRole('button', { name: 'Mark handled' })).toBeVisible();

  // The printer is plugged back in (after about 100 seconds): the ticket prints by itself and nothing is left to do.
  await expect(page.getByTestId('print-alert-bar')).toHaveCount(0, { timeout: 180_000 });
  expect(errors).toEqual([]);
});
