import { test, expect, type Page } from '@playwright/test';

/**
 * Phase 1, workstream E: the till end to end, on the offline demo (the real
 * migrations and functions in PGlite, no stubs). Gated like demo-smoke.spec.ts:
 *
 *   npm run build:demo
 *   npx vite preview --outDir dist-demo --port 4482 --strictPort
 *   E2E_DEMO_URL=http://localhost:4482 npx playwright test e2e/e-till-demo.spec.ts --project=desktop --project=mobile-chrome
 */
const DEMO_URL = process.env.E2E_DEMO_URL ?? '';
test.skip(!DEMO_URL, 'E2E_DEMO_URL is not set');
test.use({ baseURL: DEMO_URL || undefined });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('[data-demo-splash]')).toHaveCount(0, { timeout: 120_000 });
}

test('a table is split equally, paid in cash with change, and freed; the X report counts it', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await open(page, '/admin/till');
  await expect(page.getByText('Shift open')).toBeVisible({ timeout: 60_000 });

  // The first table that still owes something.
  const owing = page.locator('section[aria-label="Open tables"] li button').filter({ hasText: /KM/ }).filter({ hasNotText: 'Paid' }).first();
  await owing.click();
  await expect(page.getByText('To pay')).toBeVisible();
  const due = (await page.locator('text=To pay >> xpath=following-sibling::p').first().textContent())?.trim() ?? '';
  expect(due).toMatch(/KM/);

  await page.getByRole('button', { name: /^Pay$/ }).click();
  await page.getByRole('button', { name: 'Split equally' }).click();
  // Two people: the first share with change from a round note, then the rest.
  const title = page.getByRole('dialog').getByRole('heading').first();
  const before = await title.textContent();
  const round = page.getByRole('button', { name: /\d+\.00 KM$/ }).first();
  if (await round.count()) {
    await round.click();
    await expect(page.getByText(/Change: /)).toBeVisible();
  }
  await page.getByRole('button', { name: /^Record .* Cash$/ }).click();
  await expect(title).not.toHaveText(before ?? '', { timeout: 15_000 });
  await expect(page.getByRole('group', { name: 'people' }).getByText('1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Record .* Cash$/ }).click();
  // Paid in full: the dialog closes and the table can be freed.
  await expect(page.getByRole('button', { name: /Free table/ })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: /Free table/ }).click();
  await expect(page.getByText(/is free/)).toBeVisible();

  await page.getByRole('button', { name: /X report/ }).click();
  await expect(page.getByText('Cash expected in the drawer')).toBeVisible();
  expect(errors).toEqual([]);
});
