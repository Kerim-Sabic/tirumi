import { test, expect, anOrder } from './staff-fixtures';
import { aFailure, aPrinter, installPrintStubs, newBoard, scrollWidth } from './i3-print-fixtures';

/**
 * Print safety, end to end, against the stubbed database.
 *
 * The SQL that detects a failure, retries it, moves it to a fallback printer, raises it once and never prints twice is tested in
 * supabase/tests/i3-print.test.ts. These specs hold the screens to it: the persistent alert on the kitchen display, the waiter's
 * phone and the admin ("Ticket for table 5 did not print: Reprint / Mark handled"), what Reprint and Mark handled do, the offline
 * notice, the admin page (health, fallback, batching, test page), the dashboard count, and the three languages.
 */

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

/** The signed-in staff member is the waiter Marko (the waiter screen needs a waiter record). */
const asMarko = (page: import('@playwright/test').Page) => page.route('**/rest/v1/waiters**', (route) => route.fulfill({
  status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
  body: JSON.stringify(route.request().url().includes('user_id=eq')
    ? { id: 'waiter-1', user_id: 'staff-user-1', display_name: 'Marko', is_active: true }
    : [{ id: 'waiter-1', user_id: 'staff-user-1', display_name: 'Marko', is_active: true }]),
}));

test.describe('the alert, on every staff screen', () => {
  test('the kitchen display says which table, and Reprint then Mark handled work', async ({ page }) => {
    const board = newBoard({ failures: [aFailure()] });
    await installPrintStubs(page, board);
    await page.goto('/kitchen');

    const bar = page.getByTestId('print-alert-bar');
    await expect(bar).toBeVisible();
    await expect(bar.getByText('Ticket for table 5 did not print')).toBeVisible();
    await expect(bar.getByText('The printer reported 511 cover open')).toBeVisible();

    await bar.getByRole('button', { name: 'Reprint' }).click();
    await expect.poll(() => board.calls.filter((c) => c.fn === 'print_reprint').length).toBe(1);
    expect(board.calls[0].body).toMatchObject({ _ticket_id: 't-1' });
    expect(String(board.calls[0].body._idempotency_key).length).toBeGreaterThanOrEqual(8);
    // The next read says it is on its way: no second Reprint to press.
    await expect(bar.getByText('Reprinting…')).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Reprint' })).toHaveCount(0);

    await bar.getByRole('button', { name: 'Mark handled' }).click();
    await expect.poll(() => board.calls.filter((c) => c.fn === 'print_failure_handle').length).toBe(1);
    expect(board.calls.find((c) => c.fn === 'print_failure_handle')?.body).toMatchObject({ _failure_id: 'f-1' });
    await expect(page.getByTestId('print-alert-bar')).toHaveCount(0);
  });

  test('two quick taps on Reprint are one request', async ({ page }) => {
    const board = newBoard({ failures: [aFailure()] });
    await installPrintStubs(page, board);
    await page.goto('/kitchen');
    const button = page.getByTestId('print-alert-bar').getByRole('button', { name: 'Reprint' });
    await button.dblclick();
    await expect.poll(() => board.calls.filter((c) => c.fn === 'print_reprint').length).toBeGreaterThanOrEqual(1);
    await page.waitForTimeout(500);
    expect(board.calls.filter((c) => c.fn === 'print_reprint')).toHaveLength(1);
  });

  test('the waiter\'s phone shows it, with thumb-sized buttons and no sideways scroll', async ({ staff, page }) => {
    staff.orders = [anOrder()];
    const board = newBoard({ failures: [aFailure({ kind: 'no_ack', reason: null })] });
    await installPrintStubs(page, board);
    await asMarko(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/waiter');
    const bar = page.getByTestId('print-alert-bar');
    await expect(bar.getByText('Ticket for table 5 did not print')).toBeVisible();
    await expect(bar.getByText(/may have printed: look before you reprint/)).toBeVisible();
    for (const name of ['Reprint', 'Mark handled']) {
      const box = await bar.getByRole('button', { name }).boundingBox();
      expect(box?.height ?? 0, `${name} is at least 44 px tall`).toBeGreaterThanOrEqual(44);
    }
    expect(await scrollWidth(page)).toBeLessThanOrEqual(390);
  });

  test('the manager sees it on the admin, and the dashboard counts it', async ({ page }) => {
    const board = newBoard({ failures: [aFailure()], failedToday: 3 });
    await installPrintStubs(page, board);
    await page.goto('/admin');
    await expect(page.getByTestId('print-alert-bar').getByText('Ticket for table 5 did not print')).toBeVisible();
    const card = page.getByTestId('print-failures-card');
    await expect(card).toBeVisible();
    await expect(card.getByText('Tickets that did not print today')).toBeVisible();
    await expect(page.getByTestId('print-failures-count')).toHaveText('3');
    await expect(card.getByText('1 still need you')).toBeVisible();
  });

  test('all is well: nothing is drawn on the kitchen display, and the dashboard says "None today"', async ({ page }) => {
    const board = newBoard();
    await installPrintStubs(page, board);
    await page.goto('/kitchen');
    await expect(page.getByRole('heading', { name: 'New', exact: true })).toBeVisible();
    await expect(page.getByTestId('print-alert-bar')).toHaveCount(0);
    await page.goto('/admin');
    await expect(page.getByTestId('print-failures-card').getByText('None today')).toBeVisible();
    await expect(page.getByTestId('print-failures-count')).toHaveText('0');
  });

  test('a printer that is offline is said before anything fails, with where the tickets go', async ({ page }) => {
    const board = newBoard({
      printers: [aPrinter({ online: false, last_seen_at: minutesAgo(6) }), aPrinter({ id: 'p-bar', name: 'Bar printer', station: 'bar' })],
    });
    board.stations.kitchen = { ...board.stations.kitchen, online: false, fallback_printer_id: 'p-bar', fallback_online: true };
    await installPrintStubs(page, board);
    await page.goto('/kitchen');
    await expect(page.getByTestId('print-offline')).toContainText('Kitchen printer is offline. Tickets go to Bar printer.');
    await expect(page.getByTestId('print-failure')).toHaveCount(0);
  });

  test('a bad signal does not take the alert away: it keeps what it last had', async ({ page }) => {
    const board = newBoard({ failures: [aFailure()] });
    await installPrintStubs(page, board);
    await page.goto('/kitchen');
    const bar = page.getByTestId('print-alert-bar');
    await expect(bar).toBeVisible();
    // The page has settled (the first reads are made while the restaurant is being resolved): now the signal goes bad.
    await expect.poll(() => board.reads, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
    await page.waitForTimeout(500);
    board.failReads = true;
    // Coming back to the screen asks again, which now fails (and is retried once).
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => board.failedReads, { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
    await page.waitForTimeout(1800);
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Mark handled' })).toBeVisible();
  });
});

test.describe('in the device\'s language', () => {
  const setLocale = (locale: 'bs' | 'ar') => (page: import('@playwright/test').Page) =>
    page.addInitScript((l) => localStorage.setItem('zb-lang', l), locale);

  test('Bosnian', async ({ page }) => {
    await setLocale('bs')(page);
    await installPrintStubs(page, newBoard({ failures: [aFailure()] }));
    await page.goto('/kitchen');
    const bar = page.getByTestId('print-alert-bar');
    await expect(bar.getByText('Tiket za sto 5 nije odštampan')).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Ponovo štampaj' })).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Označi kao riješeno' })).toBeVisible();
  });

  test('Arabic, right to left', async ({ page }) => {
    await setLocale('ar')(page);
    await installPrintStubs(page, newBoard({ failures: [aFailure()] }));
    await page.goto('/kitchen');
    const bar = page.getByTestId('print-alert-bar');
    await expect(bar).toBeVisible();
    await expect(bar).toHaveAttribute('dir', 'rtl');
    await expect(bar.getByRole('button', { name: 'إعادة الطباعة' })).toBeVisible();
  });
});

test.describe('Admin → Print safety', () => {
  test('shows every printer\'s health, last print and failures today', async ({ page }) => {
    const board = newBoard({
      printers: [
        aPrinter({ failed_today: 0, last_success_at: minutesAgo(4) }),
        aPrinter({ id: 'p-bar', name: 'Bar printer', station: 'bar', online: false, last_seen_at: minutesAgo(12), last_success_at: null, failed_today: 2, waiting: 3 }),
      ],
      failures: [aFailure({ kind: 'no_printer', station: 'bar', printer: null, table_number: 8 })],
    });
    board.stations.bar = { ...board.stations.bar, online: false };
    await installPrintStubs(page, board);
    await page.goto('/admin/print-safety');
    await expect(page.getByRole('heading', { level: 1, name: 'Print safety' })).toBeVisible();

    const cards = page.getByTestId('printer-card');
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toHaveAttribute('data-health', 'online');
    await expect(cards.nth(0).getByText('Last printed 4 min ago')).toBeVisible();
    await expect(cards.nth(1)).toHaveAttribute('data-health', 'offline');
    await expect(cards.nth(1).getByText('Last seen 12 min ago')).toBeVisible();
    await expect(cards.nth(1).getByText('Failed today: 2')).toBeVisible();
    await expect(cards.nth(1).getByText('3 waiting')).toBeVisible();

    // The page lists what needs attention itself; the alert bar steps aside here.
    await expect(page.getByTestId('print-alert-bar')).toHaveCount(0);
    const row = page.getByTestId('print-failure');
    await expect(row).toHaveCount(1);
    await expect(row.getByText('Ticket for table 8 did not print')).toBeVisible();
    await expect(row.getByText(/Bar printer is offline/)).toBeVisible();
  });

  test('"Print test page" asks that printer for a test page', async ({ page }) => {
    const board = newBoard();
    await installPrintStubs(page, board);
    await page.goto('/admin/print-safety');
    await page.getByTestId('printer-card').nth(1).getByRole('button', { name: 'Print test page' }).click();
    await expect.poll(() => board.printerPatches.length).toBe(1);
    expect(board.printerPatches[0].url).toContain('id=eq.p-bar');
    expect(board.printerPatches[0].body).toHaveProperty('test_requested_at');
  });

  test('sets the fallback printer and the batching window for a station, and saves them', async ({ page }) => {
    const board = newBoard();
    await installPrintStubs(page, board);
    await page.goto('/admin/print-safety');
    const kitchen = page.getByTestId('station-kitchen');
    const save = kitchen.getByRole('button', { name: 'Save' });
    await expect(save).toBeDisabled();

    await kitchen.getByLabel('Fallback printer').selectOption('p-bar');
    await kitchen.getByRole('group', { name: 'Batching window' }).getByRole('button', { name: '30 s' }).click();
    await kitchen.getByRole('group', { name: 'Retries before the fallback' }).getByRole('button', { name: '1', exact: true }).click();
    await expect(save).toBeEnabled();
    await save.click();
    await expect.poll(() => board.calls.filter((c) => c.fn === 'print_save_station').length).toBe(1);
    expect(board.calls.find((c) => c.fn === 'print_save_station')?.body).toMatchObject({
      _station: 'kitchen',
      _settings: { batch_window_seconds: 30, fallback_printer_id: 'p-bar', ack_timeout_seconds: 90, max_retries: 1 },
    });
    // Saved: the form is the saved state, and Save waits again.
    await expect(save).toBeDisabled();
    await expect(page.getByTestId('station-bar').getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  test('fits a phone', async ({ page }) => {
    await installPrintStubs(page, newBoard({ failures: [aFailure()] }));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/admin/print-safety');
    await expect(page.getByRole('heading', { level: 1, name: 'Print safety' })).toBeVisible();
    expect(await scrollWidth(page)).toBeLessThanOrEqual(390);
  });
});
