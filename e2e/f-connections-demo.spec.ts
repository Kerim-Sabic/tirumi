import { test, expect, type Page } from '@playwright/test';

/**
 * Workstream F in the offline demo (docs/demo-mode.md): Casa Demo's Admin ->
 * Connections draws from the real database in the browser, with the seeded
 * till connection (switched off) and the manual fiscal record, and no error.
 * Like e2e/demo-smoke.spec.ts it runs only against the demo build:
 *
 *   npm run build:demo -- --outDir dist-demo
 *   npx vite preview --outDir dist-demo --port 4482 --strictPort
 *   E2E_DEMO_URL=http://localhost:4482 npx playwright test e2e/f-connections-demo.spec.ts --project=desktop --project=mobile-chrome
 */
const DEMO_URL = process.env.E2E_DEMO_URL ?? '';

test.skip(!DEMO_URL, 'E2E_DEMO_URL is not set');
test.use({ baseURL: DEMO_URL || undefined });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('[data-demo-splash]')).toHaveCount(0, { timeout: 120_000 });
}

test('Casa Demo shows Admin -> Connections with its demo till and the manual fiscal record', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await open(page, '/admin/connections');
  await expect(page.getByRole('heading', { level: 1, name: 'Connections' })).toBeVisible();
  await expect(page.getByText('Example cloud till (demo)')).toBeVisible();
  await expect(page.getByText('Certified fiscal device', { exact: true })).toBeVisible();
  await expect(page.getByText(/does not issue fiscal receipts/)).toBeVisible();
  await expect(page.getByRole('switch', { name: /Open POS API/ })).not.toBeChecked();
  expect(errors).toEqual([]);
});
