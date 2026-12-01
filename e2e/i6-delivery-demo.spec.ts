import { test, expect, type Page } from '@playwright/test';

/**
 * Delivery orders on the offline demo (the real migrations and functions in PGlite, no stubs): Casa Demo has the switch on
 * and two sample orders, a Wolt order in the kitchen and a Glovo order that needs attention. The kitchen shows them as
 * WOLT and GLOVO (never "Table 0"), the alarm sits above the board until someone says "Got it", the counter list groups
 * them by channel, and the Features page lists the switch. Gated like demo-smoke.spec.ts:
 *
 *   npm run build:demo
 *   npx vite preview --port 4812 --strictPort
 *   E2E_DEMO_URL=http://localhost:4812 npx playwright test e2e/i6-delivery-demo.spec.ts --project=desktop --project=mobile-chrome
 */
const DEMO_URL = process.env.E2E_DEMO_URL ?? '';
test.skip(!DEMO_URL, 'E2E_DEMO_URL is not set');
test.use({ baseURL: DEMO_URL || undefined });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('[data-demo-splash]')).toHaveCount(0, { timeout: 120_000 });
}

test('the demo shows a Wolt order in the kitchen and a Glovo order that needs attention', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await open(page, '/kitchen');
  const labels = page.getByTestId('kitchen-delivery');
  await expect(labels.filter({ hasText: 'WOLT' })).toContainText('#K7R2', { timeout: 60_000 });
  await expect(labels.filter({ hasText: 'GLOVO' })).toContainText('#G55A');
  await expect(page.getByText('Table 0', { exact: true })).toHaveCount(0);
  await expect(page.getByTestId('delivery-alarm-bar').getByTestId('delivery-alarm')).toContainText('GLOVO order #G55A needs you');

  await open(page, '/waiter/delivery');
  await expect(page.getByTestId('delivery-section-wolt').getByTestId('delivery-order')).toHaveAttribute('data-state', 'ordered_in_kitchen');
  const glovo = page.getByTestId('delivery-section-glovo').getByTestId('delivery-order');
  await expect(glovo).toHaveAttribute('data-state', 'needs_attention');
  await expect(glovo.getByTestId('delivery-alarm-text')).toContainText('Pizza Margherita');
  await expect(glovo.getByTestId('delivery-map-select')).toBeVisible();

  // "Got it" stops the alarm; the order stays where it is.
  await glovo.getByTestId('delivery-ack').click();
  await expect(page.getByTestId('delivery-attention')).toHaveCount(0);
  await expect(glovo).toHaveAttribute('data-alarm', 'false');
  await expect(glovo).toHaveAttribute('data-state', 'ordered_in_kitchen');

  await open(page, '/admin/features');
  await expect(page.getByRole('switch', { name: 'Delivery orders' })).toHaveAttribute('aria-checked', 'true');
  expect(errors).toEqual([]);
});
