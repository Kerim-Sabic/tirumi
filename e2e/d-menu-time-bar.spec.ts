import type { Locator, Page } from '@playwright/test';
import { test, expect, seedSession } from './fixtures';
import { test as staffTest } from './staff-fixtures';
import {
  D, UUID, asMarko, atLocal, businessDay, cartLines, dailyMenu, guestMenuTime, installGuestMenuTimeStubs,
  installStaffMenuTimeStubs, newBoard, newStub, publishedToday, refuseOrder, weekdayOf, type Board, type MenuTimeStub,
} from './d-menu-time-bar-fixtures';

/**
 * Dayparts, the daily menu and stock-based sold-out (phase 1, workstream D), end to end.
 *
 * The guest sees when a dish is served and when it is gone, and cannot order it; the order the
 * server refuses is told plainly. The published daily menu is on the menu home and on the
 * restaurant's website, in the guest's language. Kitchen and waiter 86 a dish and count portions
 * from one sheet; the admin writes the daily menu and the menu times. Every Supabase call is
 * intercepted, as in the other specs; times are built from "now" (d-menu-time-bar-fixtures.ts).
 */

const setLocale = (page: Page, locale: 'en' | 'bs' | 'ar') =>
  page.addInitScript((l) => localStorage.setItem('zb-lang', l as string), locale);

/** The text block of one dish on a category page: its name, label, price. */
const card = (page: Page, name: string): Locator =>
  page.locator('div').filter({ has: page.getByRole('heading', { name, exact: true }) }).last();

const addButton = (page: Page, name: string) => page.getByRole('button', { name: `Add ${name} to order` });

// ---------------------------------------------------------------- guest menu

test.describe('guest: dayparts, stock and sold out on the menu', () => {
  let stub: MenuTimeStub;
  test.beforeEach(async ({ page, state }) => {
    stub = newStub();
    await setLocale(page, 'en');
    await seedSession(page);
    await installGuestMenuTimeStubs(page, state, stub);
  });

  test('a dish outside its daypart says when it is served and cannot be added; a dish inside can', async ({ page }) => {
    await page.goto('/menu/food');
    // Breakfast is over: back at 07:00 tomorrow. Brunch for two is a weekend dish, three days away.
    await expect(card(page, 'Brunch Eggs')).toContainText('Tomorrow from 07:00');
    await expect(card(page, 'Brunch Platter')).toContainText(`${weekdayOf(atLocal(3, 9 * 60))} from 09:00`);
    await expect(addButton(page, 'Brunch Eggs')).toHaveCount(0);
    await expect(addButton(page, 'Brunch Platter')).toHaveCount(0);

    // Lunch is running: the ribs say nothing and can be added (so the missing "+" above means something).
    await expect(card(page, 'Lamb Ribs')).not.toContainText('from');
    await addButton(page, 'Lamb Ribs').click();
    await expect.poll(async () => (await cartLines(page)).map((l) => [l.menuItemId ?? l.id, l.quantity])).toEqual([[D.ribs, 1]]);
  });

  test('the dish sheet and search say the same, and the sheet has no Add button for a dish out of hours', async ({ page }) => {
    await page.goto('/menu/food');
    await page.getByRole('button', { name: 'Brunch Eggs', exact: true }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('Tomorrow from 07:00');
    await expect(sheet.getByRole('button', { name: /^Add to order/ })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);

    await page.goto('/menu');
    await page.getByRole('searchbox').fill('eggs');
    await expect(page.getByText('Brunch Eggs')).toBeVisible();
    await expect(page.getByText('Tomorrow from 07:00')).toBeVisible();
    await expect(addButton(page, 'Brunch Eggs')).toHaveCount(0);
  });

  test('a counted dish with three left says "Only 3 left"; a dish at 0, 86\'d or sold out until later is sold out and cannot be added', async ({ page }) => {
    await page.goto('/menu/food');
    await expect(card(page, 'Bean Stew')).toContainText('Only 3 left');
    await expect(addButton(page, 'Bean Stew')).toBeVisible();

    // Counted down to none, switched off by a person, sold out until tomorrow morning.
    await expect(card(page, 'Chocolate Cake')).toContainText('Sold out');
    await expect(card(page, 'Grilled Trout')).toContainText('Sold out');
    await expect(card(page, 'Tufahija')).toContainText('Sold out · back tomorrow');
    for (const name of ['Chocolate Cake', 'Grilled Trout', 'Tufahija']) {
      await expect(addButton(page, name)).toHaveCount(0);
      // And none of them says "Only N left": a dish that cannot be ordered has no portions to show.
      await expect(card(page, name)).not.toContainText('left');
    }

    // A dish with portions left is not marked.
    await expect(card(page, 'Chicken Soup')).not.toContainText('left');
    await expect(card(page, 'Chicken Soup')).not.toContainText('Sold out');

    // The sold-out dish's own sheet says so and offers no way to add it.
    await page.getByRole('button', { name: 'Chocolate Cake', exact: true }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('Sold out');
    await expect(sheet.getByRole('button', { name: /^Add to order/ })).toHaveCount(0);
  });

  test('the server refuses a dish outside its daypart: the guest is told plainly and no order is sent', async ({ page, state }) => {
    await page.goto('/menu/food');
    await addButton(page, 'Lamb Ribs').click();
    await expect.poll(async () => (await cartLines(page)).length).toBe(1);

    // Lunch ended after the guest filled the cart; the database says so (no_data_found, the dish's id in DETAIL).
    const sent = await refuseOrder(page, 'Lamb Ribs', D.ribs);
    await page.goto('/cart');
    await expect(page.getByRole('heading', { name: 'Your order' })).toBeVisible();
    await page.getByRole('button', { name: /Send order/ }).click();

    await expect(page.getByRole('alert').getByText(/Some items are no longer available/)).toBeVisible();
    await expect(page.getByText(/No longer available/)).toBeVisible();
    // Said in the guest's words: nothing of the database's, and no confirmation.
    await expect(page.getByText(/Unavailable:|P0002|no_data_found/)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Order sent to the kitchen/i })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Your order' })).toBeVisible();
    // The guest did try, the server said no, and nothing was recorded as placed.
    expect(sent).toHaveLength(1);
    expect(state.placedOrders).toHaveLength(0);
    // The dish is still in the cart, to be taken out.
    expect((await cartLines(page)).map((l) => l.menuItemId ?? l.id)).toEqual([D.ribs]);
  });

  test('the last portion taken by someone else refuses the order the same way', async ({ page, state }) => {
    await page.goto('/menu/food');
    await addButton(page, 'Bean Stew').click();
    await expect.poll(async () => (await cartLines(page)).length).toBe(1);

    // The stock trigger: 'Unavailable: <dish>', HINT says what is left.
    const sent = await refuseOrder(page, 'Bean Stew', D.stew, '0 left');
    await page.goto('/cart');
    await page.getByRole('button', { name: /Send order/ }).click();

    await expect(page.getByRole('alert').getByText(/Some items are no longer available/)).toBeVisible();
    await expect(page.getByText(/0 left|Unavailable:/)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Order sent to the kitchen/i })).toHaveCount(0);
    expect(sent).toHaveLength(1);
    expect(state.placedOrders).toHaveLength(0);
  });
});

// ----------------------------------------------------------- guest: daily menu

test.describe('guest: the published daily menu on the menu home', () => {
  let stub: MenuTimeStub;
  test.beforeEach(async ({ page, state }) => {
    stub = newStub();
    await seedSession(page);
    await installGuestMenuTimeStubs(page, state, stub);
  });

  test('shows the title, the note and its dishes with the menu prices, and a dish opens its sheet', async ({ page }) => {
    await setLocale(page, 'en');
    await page.goto('/menu');
    const menu = page.getByRole('region', { name: 'Set lunch' });
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('Today');
    await expect(menu).toContainText('Soup, a main and a dessert, cooked this morning.');
    // The menu writes a whole price bare ("12") and the others with their decimals ("4.50").
    for (const [name, price] of [['Chicken Soup', /4[.,]50$/], ['Roast Chicken', /12([.,]00)?$/], ['Rice Pudding', /3[.,]50$/]] as const) {
      await expect(menu.getByRole('button', { name: new RegExp(`^${name}`) })).toContainText(price);
    }
    // In the order the restaurant gave them.
    expect(await menu.getByRole('button').allTextContents()).toEqual([
      expect.stringContaining('Chicken Soup'), expect.stringContaining('Roast Chicken'), expect.stringContaining('Rice Pudding'),
    ]);

    // A daily-menu dish opens the dish sheet, where Add lives.
    await menu.getByRole('button', { name: /^Chicken Soup/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toContainText('Chicken Soup');
    await sheet.getByRole('button', { name: /^Add to order/ }).click();
    await expect.poll(async () => (await cartLines(page)).map((l) => l.menuItemId ?? l.id)).toEqual([D.soup]);
  });

  test('in Bosnian it uses title_bs and note_bs, and "Danas"', async ({ page }) => {
    await setLocale(page, 'bs');
    await page.goto('/menu');
    const menu = page.getByRole('region', { name: 'Ručak dana' });
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('Danas');
    await expect(menu).toContainText('Juha, glavno jelo i desert, pripremljeno jutros.');
    await expect(menu).not.toContainText('cooked this morning');
    // The dishes are named in Bosnian too.
    await expect(menu.getByRole('button', { name: /^Pileća čorba/ })).toBeVisible();
  });

  test('with no note_bs the English note is shown under the Bosnian title; with no title_bs the English title', async ({ page }) => {
    stub.guest = () => guestMenuTime({ daily_menu: dailyMenu({ note_bs: null, title_bs: null }) });
    await setLocale(page, 'bs');
    await page.goto('/menu');
    const menu = page.getByRole('region', { name: 'Set lunch' });
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('Soup, a main and a dessert, cooked this morning.');
    await expect(menu).toContainText('Danas');
  });

  test('in Arabic it uses title_ar and note_ar, right to left', async ({ page }) => {
    await setLocale(page, 'ar');
    await page.goto('/menu');
    const menu = page.getByRole('region', { name: 'غداء اليوم' });
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('شوربة وطبق رئيسي وحلوى، طُهيت هذا الصباح.');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  });

  test('nothing at all when no daily menu is published for today', async ({ page }) => {
    stub.guest = () => guestMenuTime({ daily_menu: null });
    await setLocale(page, 'en');
    await page.goto('/menu');
    await expect(page.getByRole('heading', { level: 2, name: /Food/ })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Set lunch' })).toHaveCount(0);
    await expect(page.getByText('Soup, a main and a dessert')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: /Daily menu|Set lunch/ })).toHaveCount(0);
  });
});

// ------------------------------------------------------------------- website

test.describe('website: the daily menu on the restaurant\'s home', () => {
  let stub: MenuTimeStub;
  test.beforeEach(async ({ page, state }) => {
    stub = newStub();
    await installGuestMenuTimeStubs(page, state, stub);
  });

  test('shows the block from public_get_daily_menu with its dishes, prices and a link to the menu', async ({ page }) => {
    await setLocale(page, 'en');
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Zelena Bašta');

    const block = page.getByRole('region', { name: 'Set lunch' });
    await expect(block).toBeVisible();
    await expect(block).toContainText('Soup, a main and a dessert, cooked this morning.');
    const dishes = block.getByRole('listitem');
    await expect(dishes).toHaveCount(3);
    await expect(dishes.nth(0)).toContainText('Chicken Soup');
    await expect(dishes.nth(0)).toContainText(/4[.,]50/);
    await expect(dishes.nth(1)).toContainText('Roast Chicken');
    await expect(dishes.nth(1)).toContainText(/12[.,]00/);
    await expect(dishes.nth(2)).toContainText('Rice Pudding');
    await expect(block).toContainText('Served today, while it lasts.');
    await expect(block.getByRole('link', { name: 'See the whole menu' })).toHaveAttribute('href', '/menu/zelena-basta/');

    // Asked for this restaurant, today (no day sent).
    expect(stub.calls.filter((c) => c.fn === 'public_get_daily_menu').map((c) => c.body)).toContainEqual({ _venue: 'zelena-basta' });
  });

  test('in Bosnian: the Bosnian title, and the English note when there is no Bosnian one', async ({ page }) => {
    stub.publicDaily = dailyMenu({ note_bs: null });
    await page.goto('/bs/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'bs');
    const block = page.getByRole('region', { name: 'Ručak dana' });
    await expect(block).toBeVisible();
    await expect(block).toContainText('Soup, a main and a dessert, cooked this morning.');
    await expect(block).toContainText('Pileća čorba');
    await expect(block.getByRole('link', { name: 'Pogledajte cijeli meni' })).toBeVisible();
  });

  test('shows nothing, not even a heading, when public_get_daily_menu returns null', async ({ page }) => {
    stub.publicDaily = null;
    await setLocale(page, 'en');
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Zelena Bašta');
    await expect(page.getByRole('heading', { name: 'Come and find us' })).toBeAttached();
    await expect(page.getByRole('region', { name: 'Set lunch' })).toHaveCount(0);
    await expect(page.getByText('See the whole menu')).toHaveCount(0);
    await expect(page.getByText('Served today, while it lasts.')).toHaveCount(0);
    expect(stub.calls.some((c) => c.fn === 'public_get_daily_menu')).toBe(true);
  });
});

// ------------------------------------------------------- kitchen and waiter

/** The row of one dish in the sold-out sheet. */
const row = (sheet: Locator, name: string) => sheet.getByRole('listitem').filter({ hasText: name });

/** 86 a dish from the sheet, choosing how long. */
async function eightySix(sheet: Locator, name: string, until: string) {
  await row(sheet, name).getByRole('button', { name: `86 ${name}` }).click();
  await row(sheet, name).getByRole('group', { name: `Sold out until, for ${name}` }).getByRole('button', { name: until }).click();
}

const calls = (board: Board, fn: string) => board.calls.filter((c) => c.fn === fn).map((c) => c.body);

staffTest.describe('kitchen display: the Sold out / stock sheet', () => {
  let board: Board;
  staffTest.beforeEach(async ({ page }) => {
    board = newBoard();
    publishedToday(board);
    await installStaffMenuTimeStubs(page, board);
  });

  staffTest('every dish says where it stands, in words', async ({ page }) => {
    await page.goto('/kitchen');
    await page.getByRole('button', { name: 'Sold out / stock' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Sold out / stock' })).toBeVisible();

    await expect(row(sheet, 'Lamb Ribs')).toContainText('On');
    await expect(row(sheet, 'Bean Stew')).toContainText('On · 3 left · running low');
    await expect(row(sheet, 'Chocolate Cake')).toContainText('Sold out by stock · 0 left');
    await expect(row(sheet, 'Grilled Trout')).toContainText('Sold out until I switch it back on');
    await expect(row(sheet, 'Tufahija')).toContainText('Sold out until end of day');
    await expect(row(sheet, 'Brunch Eggs')).toContainText('Outside its hours · tomorrow from 07:00');
    await expect(row(sheet, 'Chicken Soup')).toContainText('Daily menu');

    // Search narrows the list, by name.
    await sheet.getByRole('searchbox', { name: 'Search dishes' }).fill('stew');
    await expect(row(sheet, 'Bean Stew')).toBeVisible();
    await expect(row(sheet, 'Lamb Ribs')).toHaveCount(0);
  });

  staffTest('opening the sheet does not put the cursor in the search box (on a phone that raises the keyboard over the list)', async ({ page }) => {
    await page.goto('/kitchen');
    await page.getByRole('button', { name: 'Sold out / stock' }).click();
    const sheet = page.getByRole('dialog');
    await expect(row(sheet, 'Lamb Ribs')).toContainText('On');
    await expect(sheet.getByRole('searchbox', { name: 'Search dishes' })).not.toBeFocused();
    // Focus is inside the sheet (a keyboard user is not left behind it), and Tab reaches the search box first.
    await expect(sheet).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(sheet.getByRole('searchbox', { name: 'Search dishes' })).toBeFocused();
  });

  staffTest('86 a dish "Until end of service": the right dish, the "until" choice and an idempotency key; Back on is another action', async ({ page }) => {
    await page.goto('/kitchen');
    await page.getByRole('button', { name: 'Sold out / stock' }).click();
    const sheet = page.getByRole('dialog');
    await expect(row(sheet, 'Lamb Ribs')).toContainText('On');

    await eightySix(sheet, 'Lamb Ribs', 'Until end of service');
    await expect.poll(() => calls(board, 'staff_set_item_availability')).toHaveLength(1);
    const first = calls(board, 'staff_set_item_availability')[0];
    expect(first).toEqual({ _menu_item_id: D.ribs, _until: 'service', _idempotency_key: expect.stringMatching(UUID) });
    await expect(row(sheet, 'Lamb Ribs')).toContainText('Sold out until end of service');
    // Only that dish changed.
    await expect(row(sheet, 'Bean Stew')).toContainText('On · 3 left');

    await row(sheet, 'Lamb Ribs').getByRole('button', { name: 'Back on: Lamb Ribs' }).click();
    await expect.poll(() => calls(board, 'staff_set_item_availability')).toHaveLength(2);
    const second = calls(board, 'staff_set_item_availability')[1];
    expect(second).toMatchObject({ _menu_item_id: D.ribs, _until: 'on' });
    expect(String(second._idempotency_key)).toMatch(UUID);
    expect(second._idempotency_key).not.toBe(first._idempotency_key);
    await expect(row(sheet, 'Lamb Ribs').getByText('On', { exact: true })).toBeVisible();
  });

  staffTest('a change the server refuses says why and "Try again" sends the same idempotency key', async ({ page }) => {
    board.failNext.staff_set_item_availability = 'Only managers can do that';
    await page.goto('/kitchen');
    await page.getByRole('button', { name: 'Sold out / stock' }).click();
    const sheet = page.getByRole('dialog');
    await eightySix(sheet, 'Roast Chicken', 'Until end of day');

    const alert = row(sheet, 'Roast Chicken').getByRole('alert');
    await expect(alert).toContainText('Not saved: Only managers can do that');
    // Nothing is shown as sold out that is not.
    await expect(row(sheet, 'Roast Chicken')).not.toContainText('Sold out');

    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect.poll(() => calls(board, 'staff_set_item_availability')).toHaveLength(2);
    const [a, b] = calls(board, 'staff_set_item_availability');
    expect(a._idempotency_key).toMatch(UUID);
    expect(b._idempotency_key).toBe(a._idempotency_key);
    expect(b).toMatchObject({ _menu_item_id: D.chicken, _until: 'day' });
    await expect(row(sheet, 'Roast Chicken')).toContainText('Sold out until end of day');
    await expect(row(sheet, 'Roast Chicken').getByRole('alert')).toHaveCount(0);
  });
});

staffTest.describe('waiter phone: the Sold out / stock sheet', () => {
  let board: Board;
  staffTest.beforeEach(async ({ page }) => {
    board = newBoard();
    await installStaffMenuTimeStubs(page, board);
    await asMarko(page);
  });

  staffTest('86 a dish until the end of service, and take one portion off and put it back', async ({ page }) => {
    await page.goto('/waiter');
    await page.getByRole('button', { name: /Sold out \/ stock/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(row(sheet, 'Bean Stew')).toContainText('On · 3 left · running low');

    await eightySix(sheet, 'Roast Chicken', 'Until end of service');
    await expect.poll(() => calls(board, 'staff_set_item_availability')).toHaveLength(1);
    expect(calls(board, 'staff_set_item_availability')[0]).toEqual({
      _menu_item_id: D.chicken, _until: 'service', _idempotency_key: expect.stringMatching(UUID),
    });
    await expect(row(sheet, 'Roast Chicken')).toContainText('Sold out until end of service');

    // One step down, one step up.
    await row(sheet, 'Bean Stew').getByRole('button', { name: 'Take one portion of Bean Stew' }).click();
    await expect.poll(() => calls(board, 'staff_adjust_stock')).toHaveLength(1);
    expect(calls(board, 'staff_adjust_stock')[0]).toEqual({ _menu_item_id: D.stew, _delta: -1, _idempotency_key: expect.stringMatching(UUID) });
    await expect(row(sheet, 'Bean Stew').getByText('2 left', { exact: true })).toBeVisible();

    await row(sheet, 'Bean Stew').getByRole('button', { name: 'Add one portion of Bean Stew' }).click();
    await expect.poll(() => calls(board, 'staff_adjust_stock')).toHaveLength(2);
    const [down, up] = calls(board, 'staff_adjust_stock');
    expect(up).toMatchObject({ _menu_item_id: D.stew, _delta: 1 });
    expect(up._idempotency_key).not.toBe(down._idempotency_key);
    await expect(row(sheet, 'Bean Stew').getByText('3 left', { exact: true })).toBeVisible();
  });

  staffTest('the last portion sells the dish out; one more brings it back', async ({ page }) => {
    board.stock.find((s) => s.menu_item_id === D.stew)!.remaining = 1;
    await page.goto('/waiter');
    await page.getByRole('button', { name: /Sold out \/ stock/ }).click();
    const sheet = page.getByRole('dialog');
    await row(sheet, 'Bean Stew').getByRole('button', { name: 'Take one portion of Bean Stew' }).click();
    await expect(row(sheet, 'Bean Stew')).toContainText('Sold out by stock · 0 left');
    await expect(row(sheet, 'Bean Stew').getByRole('button', { name: 'Take one portion of Bean Stew' })).toBeDisabled();
    // A dish stock closed comes back only by adding stock: no 86 and no Back on.
    await expect(row(sheet, 'Bean Stew').getByRole('button', { name: '86 Bean Stew' })).toHaveCount(0);

    await row(sheet, 'Bean Stew').getByRole('button', { name: 'Add one portion of Bean Stew' }).click();
    await expect(row(sheet, 'Bean Stew')).toContainText('On · 1 left');
  });
});

// --------------------------------------------------------------------- admin

staffTest.describe('admin: the daily menu and the menu times', () => {
  let board: Board;
  staffTest.beforeEach(async ({ page, staff }) => {
    staff.orders = [];
    board = newBoard();
    await installStaffMenuTimeStubs(page, board);
  });

  staffTest('the daily menu is saved as a draft, then published, with the Bosnian and Arabic title and note', async ({ page }) => {
    await page.goto('/admin/daily-menu');
    await expect(page.getByTestId('daily-status')).toContainText('No daily menu for this day yet');

    await page.getByLabel('Title in English').fill('Set lunch');
    await page.getByLabel('Title in Bosnian').fill('Ručak dana');
    await page.getByLabel('Title in Arabic').fill('غداء اليوم');
    await page.getByLabel('Note (optional) in English').fill('Soup, a main and a dessert, cooked this morning.');
    await page.getByLabel('Note (optional) in Bosnian').fill('Juha, glavno jelo i desert, pripremljeno jutros.');
    await page.getByLabel('Note (optional) in Arabic').fill('شوربة وطبق رئيسي وحلوى، طُهيت هذا الصباح.');

    await page.getByRole('button', { name: 'Add dishes' }).click();
    const picker = page.getByRole('dialog');
    for (const name of ['Chicken Soup', 'Roast Chicken', 'Rice Pudding']) {
      await picker.getByRole('checkbox', { name: new RegExp(name) }).click();
    }
    await picker.getByRole('button', { name: /^Done \(3 chosen\)/ }).click();
    await expect(page.getByRole('heading', { name: 'Dishes (3)' })).toBeVisible();

    const menu = {
      day: businessDay(),
      title: 'Set lunch', title_bs: 'Ručak dana', title_ar: 'غداء اليوم',
      note: 'Soup, a main and a dessert, cooked this morning.',
      note_bs: 'Juha, glavno jelo i desert, pripremljeno jutros.',
      note_ar: 'شوربة وطبق رئيسي وحلوى، طُهيت هذا الصباح.',
      entries: [
        { menu_item_id: D.soup, sort_order: 1 }, { menu_item_id: D.chicken, sort_order: 2 }, { menu_item_id: D.pudding, sort_order: 3 },
      ],
    };

    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect.poll(() => calls(board, 'admin_save_daily_menu')).toHaveLength(1);
    const save = calls(board, 'admin_save_daily_menu')[0];
    expect(save._menu).toEqual(menu);
    expect(String(save._idempotency_key)).toMatch(UUID);
    await expect(page.getByTestId('daily-status')).toContainText('A draft');
    expect(calls(board, 'admin_publish_daily_menu')).toHaveLength(0);

    await page.getByRole('button', { name: 'Publish' }).click();
    await expect.poll(() => calls(board, 'admin_publish_daily_menu')).toHaveLength(1);
    const publish = calls(board, 'admin_publish_daily_menu')[0];
    expect(publish._menu).toEqual(menu);
    expect(String(publish._idempotency_key)).toMatch(UUID);
    expect(publish._idempotency_key).not.toBe(save._idempotency_key);
    await expect(page.getByTestId('daily-status')).toContainText('Published');
    await expect(page.getByTestId('daily-status')).toContainText('guests see it today');
    await expect(page.getByRole('button', { name: 'Unpublish' })).toBeVisible();
  });

  staffTest('publishing a daily menu with no dishes is refused on the page, with nothing sent', async ({ page }) => {
    await page.goto('/admin/daily-menu');
    await page.getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByText(/Add at least one dish|Add a dish|no dishes/i).first()).toBeVisible();
    expect(calls(board, 'admin_publish_daily_menu')).toHaveLength(0);
  });

  staffTest('a new menu time is saved with its names, days, hours and dishes', async ({ page }) => {
    await page.goto('/admin/menu-times');
    await expect(page.getByRole('button', { name: 'Edit Breakfast' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit Lunch' })).toBeVisible();

    await page.getByRole('button', { name: 'New menu time' }).click();
    const editor = page.getByRole('dialog');
    await editor.getByLabel('Name in English').fill('Happy hour');
    await editor.getByLabel('Name in Bosnian').fill('Sretni sati');
    await editor.getByLabel('Name in Arabic').fill('الساعة السعيدة');
    await editor.getByRole('button', { name: 'Sat, Sun' }).click();
    await editor.getByLabel('Starts').fill('15:00');
    await editor.getByLabel('Ends').fill('17:00');
    await editor.getByRole('checkbox', { name: /Lemonade/ }).click();
    await editor.getByRole('checkbox', { name: /Turkish Coffee/ }).click();
    await editor.getByRole('button', { name: 'Add menu time' }).click();

    await expect.poll(() => calls(board, 'admin_save_daypart')).toHaveLength(1);
    const save = calls(board, 'admin_save_daypart')[0];
    expect(save._daypart).toEqual({
      name: 'Happy hour', name_bs: 'Sretni sati', name_ar: 'الساعة السعيدة',
      days_of_week: [6, 7], starts_at: '15:00', ends_at: '17:00', priority: 0, is_active: true,
      item_ids: [D.lemonade, D.coffee],
    });
    expect(String(save._idempotency_key)).toMatch(UUID);

    // The dialog closes and the new menu time is on the list.
    await expect(editor).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Edit Happy hour' })).toBeVisible();
  });

  staffTest('a menu time is switched off from the list: it keeps its dishes and sends one save with a key', async ({ page }) => {
    await page.goto('/admin/menu-times');
    await page.getByRole('switch', { name: 'Dinner switched on' }).click();
    await expect.poll(() => calls(board, 'admin_save_daypart')).toHaveLength(1);
    const save = calls(board, 'admin_save_daypart')[0];
    expect(save._daypart).toMatchObject({ id: 'dp-dinner', name: 'Dinner', is_active: false, item_ids: [D.trout] });
    expect(String(save._idempotency_key)).toMatch(UUID);
    await expect(page.getByText('Switched off')).toBeVisible();
  });

  staffTest('the stock page counts a dish down by one and sells another out until the end of the day', async ({ page }) => {
    await page.goto('/admin/stock');
    await page.getByRole('button', { name: 'One less Chicken Soup' }).click();
    await expect.poll(() => calls(board, 'staff_adjust_stock')).toHaveLength(1);
    expect(calls(board, 'staff_adjust_stock')[0]).toEqual({ _menu_item_id: D.soup, _delta: -1, _idempotency_key: expect.stringMatching(UUID) });
    await expect(page.getByRole('status', { name: 'Chicken Soup: 7 left' }).or(page.getByLabel('Chicken Soup: 7 left'))).toBeVisible();

    await page.getByRole('button', { name: 'Sell out Chicken Soup until…' }).click();
    await page.getByRole('menuitem', { name: /End of the day/ }).click();
    await expect.poll(() => calls(board, 'staff_set_item_availability')).toHaveLength(1);
    expect(calls(board, 'staff_set_item_availability')[0]).toMatchObject({ _menu_item_id: D.soup, _until: 'day' });
  });
});

