import { test, expect, type Page } from '@playwright/test';

/**
 * The offline demo (docs/demo-mode.md): the app with its database in the
 * browser (PGlite in a web worker, src/demo/runtime.ts), seeded with Casa
 * Demo. Opens its five doors one after another and checks each draws its
 * screen with no error in the console.
 *
 * Not part of the normal run: it needs the demo build, not the e2e one, and
 * runs only when E2E_DEMO_URL says where that build is served:
 *
 *   npm run build:demo -- --outDir dist-demo
 *   npx vite preview --outDir dist-demo --port 4482 --strictPort
 *   E2E_DEMO_URL=http://localhost:4482 npx playwright test e2e/demo-smoke.spec.ts --project=desktop --project=mobile-chrome
 *
 * It uses no stubs: every request the demo makes is answered in the page.
 */
const DEMO_URL = process.env.E2E_DEMO_URL ?? '';

test.skip(!DEMO_URL, 'E2E_DEMO_URL is not set');
test.use({ baseURL: DEMO_URL || undefined });

/** Console errors and uncaught exceptions while the page is open. */
function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

/** Opens an address and waits for the demo's start-up screen to go (the first visit seeds the database). */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('[data-demo-splash]')).toHaveCount(0, { timeout: 120_000 });
}

test('the demo opens the website, the menu, the kitchen, the waiter and the admin, with no errors', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);

  await test.step('the website', async () => {
    await open(page, '/');
    await expect(page).toHaveTitle(/tirumi/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
    // The database worker writes to IndexedDB lazily (relaxedDurability in
    // src/demo/backend/db.worker.ts). A full reload in the first second or two
    // after seeding can cut that write off: the next page then throws
    // "ErrnoError" and seeds again. A visitor moving by links never reloads;
    // this test does, so it lets the first write finish.
    await page.waitForTimeout(5_000);
  });

  await test.step('the guest menu', async () => {
    await open(page, '/menu/casademo/');
    await expect(page).toHaveTitle(/Casa Demo/);
    await expect(page.getByRole('heading', { level: 1 }).first()).toContainText('Casa Demo');
    await expect(page.getByRole('heading', { name: 'Our picks' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  await test.step('the kitchen display, signed in as the demo staff', async () => {
    await open(page, '/kitchen');
    await expect(page).toHaveURL(/\/kitchen$/);
    await expect(page.getByRole('heading', { name: 'New', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });

  await test.step('the waiter screen', async () => {
    await open(page, '/waiter');
    await expect(page).toHaveURL(/\/waiter$/);
    await expect(page.getByRole('heading', { name: 'My tables' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  await test.step('take-away: the guest page and the counter list', async () => {
    await open(page, '/pickup');
    await expect(page.getByRole('heading', { level: 1, name: 'Take away' })).toBeVisible();
    await expect(page.getByTestId('pickup-dish').first()).toBeVisible();
    await open(page, '/waiter/pickup');
    await expect(page.getByTestId('pickup-counter')).toBeVisible();
    await expect(page.getByTestId('pickup-section-ready')).toBeVisible();
    expect(errors).toEqual([]);
  });

  // The demo seeds two take-away orders, so the hidden take-away table (number 0) exists in its database.
  await test.step('take-away: its table is in no list of tables, and switching it off asks first', async () => {
    await open(page, '/admin/tables');
    await expect(page.getByText('Table 1', { exact: true }).first()).toBeAttached();
    await expect(page.getByText('Table 0', { exact: true })).toHaveCount(0);
    await open(page, '/admin/qr-codes');
    // "Tables 1–14, each with its own code": never 0–14.
    await expect(page.getByText(/Tables 1.\d+, each with its own code/)).toBeVisible();
    await open(page, '/waiter/monitor');
    // The monitor opens on the drawn room (its tables read "Table 1. Wants bill, ...") or the list ("Table 1 — ..."): both start "Table 1".
    await expect(page.locator('[aria-label^="Table 1"]').first()).toBeAttached();
    await expect(page.locator('[aria-label^="Table 0"]')).toHaveCount(0);

    await open(page, '/admin/features');
    await page.getByRole('switch', { name: 'Take-away and pickup' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Switch off take-away and pickup?');
    await expect(dialog).toContainText('take-away orders are open now');
    await dialog.getByRole('button', { name: 'Keep it on' }).click();
    await expect(page.getByRole('switch', { name: 'Take-away and pickup' })).toHaveAttribute('aria-checked', 'true');
    expect(errors).toEqual([]);
  });

  await test.step('the admin', async () => {
    await open(page, '/admin');
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page).toHaveTitle(/^Dashboard · Casa Demo/);
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    expect(errors).toEqual([]);
  });

  // The detailed reports run the real report functions (supabase/migrations/20261225000100_reports.sql) on the
  // demo's seeded history: every tab must answer, with no error shown and none in the console.
  await test.step('the detailed reports in the admin, every tab, on the demo database', async () => {
    await open(page, '/admin/detailed-reports');
    await expect(page.getByRole('heading', { level: 1, name: 'Detailed reports' })).toBeVisible();
    for (const name of ['Busy hours', 'Sales', 'Voids & discounts', 'Tips', 'Tables', 'Take-away vs table', 'Accountant']) {
      await page.getByRole('tab', { name, exact: true }).click();
      await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute('data-state', 'active');
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.getByText(/Not a fiscal document/).first()).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
});

test('the demo shows menu times, today\'s daily menu and the sold-out sheet (workstream D)', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);

  await test.step('Casa Demo\'s daily menu on the guest menu', async () => {
    await open(page, '/menu/casademo/');
    const daily = page.locator('[data-daily-menu]');
    await expect(daily.getByRole('heading', { name: 'Daily menu' })).toBeVisible();
    await expect(daily.getByText('Soup, main and dessert, served all day.')).toBeVisible();
    expect(errors).toEqual([]);
    await page.waitForTimeout(5_000); // let the first IndexedDB write finish (see the test above)
  });

  await test.step('the sold-out sheet on the kitchen display', async () => {
    await open(page, '/kitchen');
    await page.getByRole('button', { name: /Sold out \/ stock/ }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(errors).toEqual([]);
  });

  for (const [path, name] of [['/admin/menu-times', 'Menu times'], ['/admin/daily-menu', 'Daily menu'], ['/admin/stock', 'Stock']] as const) {
    await test.step(`the admin's ${name} page`, async () => {
      await open(page, path);
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
      expect(errors).toEqual([]);
    });
  }
});
