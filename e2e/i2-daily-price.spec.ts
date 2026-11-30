import type { Locator, Page } from '@playwright/test';
import { test, expect, seedSession } from './fixtures';
import { test as staffTest } from './staff-fixtures';
import {
  D, UUID, businessDay, cartLines, dailyMenu, guestMenuTime, installGuestMenuTimeStubs, installStaffMenuTimeStubs,
  newBoard, newStub, type Board, type MenuTimeStub,
} from './d-menu-time-bar-fixtures';
import type { DailyMenuEntry } from '../src/features/menu-time/model';

/**
 * The daily menu's price for the day (integration i2), end to end: the guest sees the price the
 * server charges everywhere the dish appears (the daily menu section, its category card, its sheet,
 * search, the cart) with the menu price struck through, the order says it saw that price, a
 * 'Prices changed' answer brings a stale cart up to it, and the admin types it in. Every Supabase
 * call is intercepted (fixtures.ts, d-menu-time-bar-fixtures.ts); the server's side is
 * supabase/tests/i2-daily-price.test.ts.
 *
 * Today's daily menu here: Chicken Soup 4.50 -> 3.50 and Roast Chicken 12.00 -> 9.50 for the day,
 * Rice Pudding at its menu price (3.50).
 */

const ENTRIES: DailyMenuEntry[] = [
  { menu_item_id: D.soup, sort_order: 1, name: 'Chicken Soup', name_bs: 'Pileća čorba', description: 'Clear soup with thin noodles.',
    price_minor: 350, regular_price_minor: 450, day_price_minor: 350 },
  { menu_item_id: D.chicken, sort_order: 2, name: 'Roast Chicken', name_bs: 'Pečena piletina', description: 'Half a chicken with roast vegetables.',
    price_minor: 950, regular_price_minor: 1200, day_price_minor: 950 },
  { menu_item_id: D.pudding, sort_order: 3, name: 'Rice Pudding', name_bs: 'Sutlijaš', description: 'Cold rice pudding with cinnamon.',
    price_minor: 350, regular_price_minor: 350 },
];
const withDayPrices = () => guestMenuTime({ daily_menu: dailyMenu({ entries: ENTRIES }) });

const setLocale = (page: Page, locale: 'en' | 'bs' | 'ar') =>
  page.addInitScript((l) => localStorage.setItem('zb-lang', l as string), locale);

/** The text block of one dish on a category page: its name, badges, price. */
const card = (page: Page, name: string): Locator =>
  page.locator('div').filter({ has: page.getByRole('heading', { name, exact: true }) }).last();

/** The price shown, and the struck-through one beside it (null when none). */
async function shown(where: Locator): Promise<{ text: string; struck: string | null }> {
  const struck = where.locator('s');
  return { text: (await where.textContent()) ?? '', struck: (await struck.count()) ? await struck.first().textContent() : null };
}

/** The cart as stored, with prices. */
const pricedLines = (page: Page) => page.evaluate(() => {
  const raw = localStorage.getItem('zb-cart');
  return raw ? (JSON.parse(raw).state.items as { menuItemId?: string; id: string; price: number; regularPrice?: number; saleLabel?: string }[]) : [];
});

test.describe('guest: the price for the day', () => {
  let stub: MenuTimeStub;
  test.beforeEach(async ({ page, state }) => {
    stub = newStub();
    stub.guest = withDayPrices;
    await setLocale(page, 'en');
    await seedSession(page);
    await installGuestMenuTimeStubs(page, state, stub);
  });

  test('the daily menu section shows the price for the day with the menu price struck through', async ({ page }) => {
    await page.goto('/menu');
    const menu = page.getByRole('region', { name: 'Set lunch' });
    await expect(menu).toBeVisible();
    const chicken = menu.getByRole('button', { name: /^Roast Chicken/ });
    await expect(chicken).toContainText(/9[.,]50/);
    await expect(chicken.locator('s')).toHaveText(/^12([.,]00)?$/);
    await expect(menu.getByRole('button', { name: /^Chicken Soup/ }).locator('s')).toHaveText(/4[.,]50/);
    // At its menu price: nothing struck through.
    const pudding = menu.getByRole('button', { name: /^Rice Pudding/ });
    await expect(pudding).toContainText(/3[.,]50/);
    await expect(pudding.locator('s')).toHaveCount(0);
    // Said to a screen reader as one price change.
    await expect(chicken).toContainText(/Was 12[.,]00.*, now 9[.,]50/);
  });

  test('its category card and its sheet say the same, with the "Daily menu" badge, and Add puts it in the cart at that price', async ({ page }) => {
    await page.goto('/menu/food');
    const chicken = card(page, 'Roast Chicken');
    await expect(chicken).toContainText('Daily menu');
    await expect(chicken).toContainText(/9[.,]50/);
    await expect(chicken.locator('s')).toHaveText(/^12([.,]00)?$/);
    // A dish not on the daily menu keeps its own price, nothing struck through.
    const ribs = card(page, 'Lamb Ribs');
    expect((await shown(ribs)).struck).toBeNull();
    await expect(ribs).not.toContainText('Daily menu');

    await page.getByRole('button', { name: 'Roast Chicken', exact: true }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('Daily menu');
    await expect(sheet).toContainText(/9[.,]50/);
    await expect(sheet.locator('s').first()).toHaveText(/12[.,]00/);
    await sheet.getByRole('button', { name: /^Add to order/ }).click();
    await expect.poll(async () => (await pricedLines(page)).map((l) => [l.menuItemId ?? l.id, l.price, l.regularPrice, l.saleLabel]))
      .toEqual([[D.chicken, 9.5, 12, 'daily_menu']]);
  });

  test('the quick Add on its card and search use the price for the day too', async ({ page }) => {
    await page.goto('/menu/food');
    await page.getByRole('button', { name: 'Add Chicken Soup to order' }).click();
    await expect.poll(async () => (await pricedLines(page)).map((l) => [l.menuItemId ?? l.id, l.price])).toEqual([[D.soup, 3.5]]);

    await page.goto('/menu');
    await page.getByRole('searchbox').fill('roast');
    const hit = page.locator('[data-search-results] li').filter({ hasText: 'Roast Chicken' });
    await expect(hit).toContainText(/9[.,]50/);
    await expect(hit.locator('s')).toHaveText(/12/);
  });

  test('the cart shows it, and the order says the guest saw the price for the day', async ({ page, state }) => {
    await page.goto('/menu/food');
    await page.getByRole('button', { name: 'Add Roast Chicken to order' }).click();
    await expect.poll(async () => (await cartLines(page)).length).toBe(1);

    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: 'Your order' })).toBeVisible();
    const line = card(page, 'Roast Chicken');
    await expect(line).toContainText('Daily menu');
    await expect(line).toContainText(/9[.,]50/);
    await page.getByRole('button', { name: /Send order/ }).click();

    await expect.poll(() => state.orderRequests.length).toBe(1);
    const items = state.orderRequests[0]._items as { menu_item_id: string; unit_price_seen: number }[];
    expect(items).toEqual([expect.objectContaining({ menu_item_id: D.chicken, unit_price_seen: 9.5 })]);
    expect(state.placedOrders).toHaveLength(1);
  });

  test('a phone still showing the menu price is told the new price: the cart takes it, labelled as the day\'s, and sends it', async ({ page, state }) => {
    // The daily menu was not out yet when the guest added the chicken.
    stub.guest = () => guestMenuTime({ daily_menu: dailyMenu({ entries: ENTRIES.map(({ day_price_minor: _d, ...e }) => ({ ...e, price_minor: e.regular_price_minor ?? e.price_minor })) }) });
    await page.goto('/menu/food');
    await page.getByRole('button', { name: 'Add Roast Chicken to order' }).click();
    await expect.poll(async () => (await pricedLines(page)).map((l) => l.price)).toEqual([12]);
    const reads = () => stub.calls.filter((c) => c.fn === 'guest_get_menu_time').length;
    const before = reads();
    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: 'Your order' })).toBeVisible();
    // The cart has read today's daily menu (still without prices) before it is published.
    await expect.poll(reads).toBeGreaterThan(before);
    await expect.poll(async () => (await pricedLines(page)).map((l) => l.price)).toEqual([12]);

    // Now it is published; the server refuses the 12.00 the phone shows.
    stub.guest = withDayPrices;
    state.pricesChanged = [{ line: 0, menu_item_id: D.chicken, unit_price: 9.5, regular_unit_price: 12 }];
    await page.getByRole('button', { name: /Send order/ }).click();
    await expect(page.getByText('Prices changed while you were ordering. Please check your order and send it again.')).toBeVisible();
    expect(state.placedOrders).toHaveLength(0);
    expect((state.orderRequests[0]._items as { unit_price_seen: number }[])[0].unit_price_seen).toBe(12);

    // The cart shows the price for the day, the menu price struck through, and (once today's daily menu is read again) its badge.
    await expect.poll(async () => (await pricedLines(page)).map((l) => [l.price, l.regularPrice, l.saleLabel]))
      .toEqual([[9.5, 12, 'daily_menu']]);
    const line = card(page, 'Roast Chicken');
    await expect(line).toContainText('Daily menu');
    await expect(line.locator('s')).toHaveText(/12[.,]00/);

    await page.getByRole('button', { name: /Send order/ }).click();
    await expect.poll(() => state.placedOrders.length).toBe(1);
    expect((state.orderRequests[1]._items as { unit_price_seen: number }[])[0].unit_price_seen).toBe(9.5);
  });

  test('in Bosnian the badge says "Dnevni meni"', async ({ page }) => {
    await setLocale(page, 'bs');
    await page.goto('/menu/food');
    await expect(card(page, 'Pečena piletina')).toContainText('Dnevni meni');
  });
});

test.describe('website: the price for the day', () => {
  test('the daily menu block shows the price for the day with the menu price struck through', async ({ page, state }) => {
    const stub = newStub();
    stub.publicDaily = dailyMenu({ entries: ENTRIES });
    await setLocale(page, 'en');
    await installGuestMenuTimeStubs(page, state, stub);
    await page.goto('/');
    const block = page.getByRole('region', { name: 'Set lunch' });
    await expect(block).toBeVisible();
    const dishes = block.getByRole('listitem');
    await expect(dishes.nth(1)).toContainText('Roast Chicken');
    await expect(dishes.nth(1)).toContainText(/9[.,]50/);
    await expect(dishes.nth(1).locator('s')).toHaveText(/12[.,]00/);
    await expect(dishes.nth(2).locator('s')).toHaveCount(0);
  });
});

// --------------------------------------------------------------------- admin

const calls = (board: Board, fn: string) => board.calls.filter((c) => c.fn === fn).map((c) => c.body);

staffTest.describe('admin: "Price today" on the daily menu', () => {
  let board: Board;
  staffTest.beforeEach(async ({ page, staff }) => {
    staff.orders = [];
    board = newBoard();
    await installStaffMenuTimeStubs(page, board);
  });

  staffTest('the admin sets a price for today beside the menu price, a wrong one is refused on the page, and the save carries it', async ({ page }) => {
    await page.goto('/admin/daily-menu');
    await expect(page.getByTestId('daily-status')).toContainText('No daily menu for this day yet');
    await page.getByRole('button', { name: 'Add dishes' }).click();
    const picker = page.getByRole('dialog');
    for (const name of ['Chicken Soup', 'Roast Chicken']) await picker.getByRole('checkbox', { name: new RegExp(name) }).click();
    await picker.getByRole('button', { name: /^Done \(2 chosen\)/ }).click();

    const price = page.getByRole('textbox', { name: /^Price today for Roast Chicken/ });
    await expect(price).toHaveValue('');
    const row = page.getByRole('listitem').filter({ has: price });
    await expect(row).toContainText(/Menu price 12[.,]00/);
    await expect(row).toContainText('Empty: guests pay the menu price.');

    await price.fill('-9');
    await expect(row.getByRole('alert')).toHaveText('A price cannot be below zero.');
    await page.getByRole('button', { name: 'Publish' }).click();
    await expect(price).toBeFocused();
    expect(calls(board, 'admin_publish_daily_menu')).toHaveLength(0);

    await price.fill('9,50');
    await expect(row).toContainText(/2[.,]50 .*less than the menu price\./);
    await page.getByRole('button', { name: 'Publish' }).click();
    await expect.poll(() => calls(board, 'admin_publish_daily_menu')).toHaveLength(1);
    const publish = calls(board, 'admin_publish_daily_menu')[0];
    expect(publish._menu).toMatchObject({
      day: businessDay(),
      entries: [{ menu_item_id: D.soup, sort_order: 1 }, { menu_item_id: D.chicken, sort_order: 2, price_override_minor: 950 }],
    });
    // Empty stays the menu price: nothing is sent for the soup.
    expect((publish._menu as { entries: Record<string, unknown>[] }).entries[0]).not.toHaveProperty('price_override_minor');
    expect(String(publish._idempotency_key)).toMatch(UUID);
    await expect(page.getByTestId('daily-status')).toContainText('Published');
    await expect(price).toHaveValue('9.50');

    // Cleared and saved: back to the menu price.
    await price.fill('');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect.poll(() => calls(board, 'admin_save_daily_menu')).toHaveLength(1);
    expect((calls(board, 'admin_save_daily_menu')[0]._menu as { entries: Record<string, unknown>[] }).entries[1]).toEqual({ menu_item_id: D.chicken, sort_order: 2 });
  });
});
