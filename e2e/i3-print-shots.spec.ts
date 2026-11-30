import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { test, expect, anOrder } from './staff-fixtures';
import { aFailure, aPrinter, installPrintStubs, newBoard, scrollWidth, type PrintBoard } from './i3-print-fixtures';

/**
 * Screenshots of Print safety, on a phone (390 x 844, the mobile-chrome project) and on a computer (1440 x 900, the desktop project), at
 * twice the pixels, named <screen>-390.png / <screen>-1440.png, in I3_SHOTS_DIR (default _shots, which git ignores). Made-up data only.
 * At 390 each page is also asserted not to scroll sideways.
 *
 * RESTAURANT=fixture npx playwright test e2e/i3-print-shots.spec.ts --project=mobile-chrome --project=desktop
 */
const DIR = process.env.I3_SHOTS_DIR ?? join(process.cwd(), '_shots');
mkdirSync(DIR, { recursive: true });
test.use({ deviceScaleFactor: 2 });

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

interface Screen { width: number; height: number; tag: '390' | '1440' }
const screenOf = (info: TestInfo): Screen | null =>
  info.project.name === 'mobile-chrome' ? { width: 390, height: 844, tag: '390' }
    : info.project.name === 'desktop' ? { width: 1440, height: 900, tag: '1440' } : null;

async function frame(page: Page, info: TestInfo): Promise<Screen> {
  const screen = screenOf(info);
  test.skip(!screen, 'the shots are taken on the mobile-chrome (390) and desktop (1440) projects');
  await page.setViewportSize({ width: screen!.width, height: screen!.height });
  return screen!;
}

async function shoot(page: Page, screen: Screen, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(700);
  if (screen.tag === '390') expect(await scrollWidth(page), `${name}: the page scrolls sideways`).toBeLessThanOrEqual(390);
  await page.screenshot({ path: join(DIR, `${name}-${screen.tag}.png`) });
}

const asMarko = (page: Page) => page.route('**/rest/v1/waiters**', (route) => route.fulfill({
  status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
  body: JSON.stringify(route.request().url().includes('user_id=eq')
    ? { id: 'waiter-1', user_id: 'staff-user-1', display_name: 'Marko', is_active: true }
    : [{ id: 'waiter-1', user_id: 'staff-user-1', display_name: 'Marko', is_active: true }]),
}));

/** The bar printer has been silent for six minutes, a drinks ticket for table 8 could not be sent, and one for table 5 may have printed. */
function troubled(): PrintBoard {
  const board = newBoard({
    printers: [
      aPrinter({ failed_today: 1, last_success_at: minutesAgo(2) }),
      aPrinter({ id: 'p-bar', name: 'Bar printer', station: 'bar', online: false, last_seen_at: minutesAgo(6), last_success_at: minutesAgo(14), failed_today: 2, waiting: 1 }),
    ],
    failures: [
      aFailure({ id: 'f-1', ticket_id: 't-1', kind: 'no_ack', reason: null, table_number: 5, order_code: '047', created_at: minutesAgo(3) }),
      aFailure({ id: 'f-2', ticket_id: 't-2', station: 'bar', printer: null, kind: 'no_printer', table_number: 8, order_code: '051', created_at: minutesAgo(1) }),
    ],
    failedToday: 3, printedToday: 38,
  });
  board.stations.bar = { ...board.stations.bar, online: false };
  board.stations.kitchen = { ...board.stations.kitchen, batch_window_seconds: 15, fallback_printer_id: 'p-bar', fallback_online: false };
  return board;
}

test.describe('Print safety, as seen', () => {
  test('the alert on the kitchen display', async ({ page }, info) => {
    const screen = await frame(page, info);
    await installPrintStubs(page, troubled());
    await page.goto('/kitchen');
    await expect(page.getByTestId('print-alert-bar')).toBeVisible();
    await shoot(page, screen, 'kitchen-alert');
  });

  test('the alert on the kitchen display, in Bosnian', async ({ page }, info) => {
    const screen = await frame(page, info);
    await page.addInitScript(() => localStorage.setItem('zb-lang', 'bs'));
    await installPrintStubs(page, troubled());
    await page.goto('/kitchen');
    await expect(page.getByText('Tiket za sto 5 nije odštampan')).toBeVisible();
    await shoot(page, screen, 'kitchen-alert-bs');
  });

  test('the alert on the kitchen display, in Arabic', async ({ page }, info) => {
    const screen = await frame(page, info);
    await page.addInitScript(() => localStorage.setItem('zb-lang', 'ar'));
    await installPrintStubs(page, troubled());
    await page.goto('/kitchen');
    await expect(page.getByTestId('print-alert-bar')).toHaveAttribute('dir', 'rtl');
    await shoot(page, screen, 'kitchen-alert-ar');
  });

  test('the alert on the waiter\'s phone', async ({ staff, page }, info) => {
    const screen = await frame(page, info);
    staff.orders = [anOrder()];
    await asMarko(page);
    await installPrintStubs(page, troubled());
    await page.goto('/waiter');
    await expect(page.getByTestId('print-alert-bar')).toBeVisible();
    await shoot(page, screen, 'waiter-alert');
  });

  test('the alert and the count on the admin dashboard', async ({ page }, info) => {
    const screen = await frame(page, info);
    await installPrintStubs(page, troubled());
    await page.goto('/admin');
    await expect(page.getByTestId('print-failures-card')).toBeVisible();
    await shoot(page, screen, 'admin-dashboard');
    // The count is further down the page than the alert: its own shot.
    await page.getByTestId('print-failures-card').evaluate((el) => { el.scrollIntoView({ block: 'start', behavior: 'instant' }); window.scrollBy({ top: -90, behavior: 'instant' }); });
    await shoot(page, screen, 'admin-dashboard-count');
  });

  test('the admin page: every printer\'s health, and what needs attention', async ({ page }, info) => {
    const screen = await frame(page, info);
    await installPrintStubs(page, troubled());
    await page.goto('/admin/print-safety');
    await expect(page.getByTestId('printer-card')).toHaveCount(2);
    await shoot(page, screen, 'admin-printer-health');
  });

  test('the admin page: the fallback printer and the batching window', async ({ page }, info) => {
    const screen = await frame(page, info);
    await installPrintStubs(page, troubled());
    await page.goto('/admin/print-safety');
    const kitchen = page.getByTestId('station-kitchen');
    await expect(kitchen).toBeVisible();
    await kitchen.evaluate((el) => { el.scrollIntoView({ block: 'start', behavior: 'instant' }); window.scrollBy({ top: -150, behavior: 'instant' }); });
    await shoot(page, screen, 'admin-fallback-settings');
  });

  test('the admin page when all is well', async ({ page }, info) => {
    const screen = await frame(page, info);
    await installPrintStubs(page, newBoard({ failedToday: 0 }));
    await page.goto('/admin/print-safety');
    await expect(page.getByTestId('print-all-clear')).toBeVisible();
    await shoot(page, screen, 'admin-all-clear');
  });
});
