import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';

/**
 * The walk-in waitlist in the offline demo (docs/demo-mode.md): Casa Demo has it switched on with
 * three parties, one of them called. The guest's own page for the seeded party works on the
 * database in the browser, the waiter's phone and the admin show the queue, and the host calls
 * and seats a party for real: the guest's page follows.
 *
 * Runs only when E2E_DEMO_URL says where the demo build is served (see demo-smoke.spec.ts).
 * No stubs: every request is answered in the page.
 */
const DEMO_URL = process.env.E2E_DEMO_URL ?? '';
const SHOTS = process.env.WAITLIST_SHOTS ?? '';

test.skip(!DEMO_URL, 'E2E_DEMO_URL is not set');
test.use({ baseURL: DEMO_URL || undefined });

// The seeded guest's place (src/demo/seed/phase1/waitlist.ts).
const SELMA = 'de3a17157a11de3a17157a11de3a17157a11de3a17157a11de3a17157a11c0de';

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[data-demo-splash]')).toHaveCount(0, { timeout: 120_000 });
}

test('the demo has a waitlist: the guest page, the waiter\'s list, a call and a seat', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await open(page, `/waitlist/${SELMA}`);
  await expect(page.getByTestId('waitlist-status')).toHaveAttribute('data-status', 'waiting');
  await expect(page.getByTestId('waitlist-venue')).toContainText('Casa Demo');
  await expect(page.getByTestId('waitlist-ahead')).toHaveText('You are next');
  await expect(page.getByTestId('waitlist-who')).toContainText('Selma · Party of 2');
  // The first visit seeds the database; a reload straight after can cut the write short (see demo-smoke.spec.ts).
  await page.waitForTimeout(5_000);

  await open(page, '/waiter/waitlist');
  const cards = page.getByTestId('waitlist-party');
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toHaveAttribute('data-name', 'Lejla');
  await expect(cards.nth(0)).toHaveAttribute('data-status', 'called');
  await expect(page.locator('[data-name="Selma"]')).toContainText('own phone');
  await expect(page.locator('[data-name="Haris"]')).toContainText('Terrace if one frees up');
  if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, 'demo-staff-panel.png'), fullPage: true }); }

  // The host calls Selma: her page, in another tab of the same demo, says her table is ready.
  await page.locator('[data-name="Selma"]').getByTestId('waitlist-call').click();
  await expect(page.locator('[data-name="Selma"]')).toHaveAttribute('data-status', 'called');
  // The demo's database writes lazily: let the call reach storage before the page is reloaded.
  await page.waitForTimeout(5_000);
  await open(page, `/waitlist/${SELMA}`);
  await expect(page.getByTestId('waitlist-ready')).toHaveText('Your table is ready');
  await page.waitForTimeout(5_000);

  await open(page, '/waiter/waitlist');
  await page.locator('[data-name="Selma"]').getByTestId('waitlist-seat').click();
  await page.locator('[data-name="Selma"]').getByTestId('waitlist-table-1').click();
  await expect(page.locator('[data-name="Selma"]')).toHaveCount(0);
  await page.waitForTimeout(5_000);

  await open(page, '/admin/waitlist');
  await expect(page.getByTestId('waitlist-admin')).toBeVisible();
  await expect(page.getByTestId('waitlist-qr')).toBeVisible();
  await expect(page.getByTestId('waitlist-admin-off')).toHaveCount(0);
  expect(errors).toEqual([]);
});
