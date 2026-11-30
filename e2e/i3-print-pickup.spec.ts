import type { Page } from '@playwright/test';
import { test, expect, anOrder } from './staff-fixtures';
import { aFailure, installPrintStubs, newBoard, scrollWidth } from './i3-print-fixtures';

/**
 * A take-away order that did not print, end to end against the stubbed database: print safety names it "Pickup order 047 (Amra, 12:30)",
 * never a table, on the kitchen display, the waiter's phone and the admin, with Reprint and Mark handled. (The ticket itself, PICKUP and not
 * "TABLE 0", on every network-printer path, is tested in src/features/print-safety/cloud-print-pickup.test.ts and the SQL in
 * supabase/tests/i3-print-pickup.test.ts.)
 */

/** 12:30 on the restaurant's clock (UTC+1 in December). */
const PICKUP = { is_pickup: true, table_number: 0, order_code: '047', pickup_name: 'Amra', pickup_at: '2026-12-04T11:30:00Z', pickup_asap: false };

const asMarko = (page: Page) => page.route('**/rest/v1/waiters**', (route) => route.fulfill({
  status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
  body: JSON.stringify(route.request().url().includes('user_id=eq')
    ? { id: 'waiter-1', user_id: 'staff-user-1', display_name: 'Marko', is_active: true }
    : [{ id: 'waiter-1', user_id: 'staff-user-1', display_name: 'Marko', is_active: true }]),
}));

test.describe('a take-away order that did not print', () => {
  test('the kitchen display says which order, and Reprint then Mark handled work', async ({ page }) => {
    const board = newBoard({ failures: [aFailure(PICKUP)] });
    await installPrintStubs(page, board);
    await page.goto('/kitchen');
    const bar = page.getByTestId('print-alert-bar');
    await expect(bar.getByText('Pickup order 047 (Amra, 12:30) did not print')).toBeVisible();
    await expect(bar.getByText(/table/i)).toHaveCount(0);

    await bar.getByRole('button', { name: 'Reprint' }).click();
    await expect.poll(() => board.calls.filter((c) => c.fn === 'print_reprint').length).toBe(1);
    expect(board.calls[0].body).toMatchObject({ _ticket_id: 't-1' });
    await expect(bar.getByText('Reprinting…')).toBeVisible();

    await bar.getByRole('button', { name: 'Mark handled' }).click();
    await expect.poll(() => board.calls.filter((c) => c.fn === 'print_failure_handle').length).toBe(1);
    await expect(page.getByTestId('print-alert-bar')).toHaveCount(0);
  });

  test('an as-soon-as-possible order says ASAP, and a table order beside it is unchanged', async ({ page }) => {
    const board = newBoard({
      failures: [
        aFailure({ ...PICKUP, pickup_asap: true }),
        aFailure({ id: 'f-2', ticket_id: 't-2', table_number: 8, order_code: '051', created_at: new Date().toISOString() }),
      ],
    });
    await installPrintStubs(page, board);
    await page.goto('/kitchen');
    const bar = page.getByTestId('print-alert-bar');
    await expect(bar.getByText('Pickup order 047 (Amra, ASAP 12:30) did not print')).toBeVisible();
    await expect(bar.getByText('Ticket for table 8 did not print')).toBeVisible();
  });

  test('the waiter\'s phone shows it with thumb-sized buttons and no sideways scroll', async ({ staff, page }) => {
    staff.orders = [anOrder()];
    await installPrintStubs(page, newBoard({ failures: [aFailure(PICKUP)] }));
    await asMarko(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/waiter');
    const bar = page.getByTestId('print-alert-bar');
    await expect(bar.getByText('Pickup order 047 (Amra, 12:30) did not print')).toBeVisible();
    for (const name of ['Reprint', 'Mark handled']) {
      const box = await bar.getByRole('button', { name }).boundingBox();
      expect(box?.height ?? 0, `${name} is at least 44 px tall`).toBeGreaterThanOrEqual(44);
    }
    expect(await scrollWidth(page)).toBeLessThanOrEqual(390);
  });

  test('the admin page lists it by name, and in Bosnian', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zb-lang', 'bs'));
    await installPrintStubs(page, newBoard({ failures: [aFailure(PICKUP)] }));
    await page.goto('/admin/print-safety');
    const row = page.getByTestId('print-failure');
    await expect(row.getByText('Narudžba za preuzimanje 047 (Amra, 12:30) nije odštampana')).toBeVisible();
    await expect(row.getByRole('button', { name: 'Ponovo štampaj' })).toBeVisible();
  });
});
