import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { FREE_TABLE, ITEMS, sitDown, startSharedBackend, type SharedBackend } from './b-waiter-backend';

/**
 * Waiter ordering, the shared check and the table's shared cart (phase 1, workstream B),
 * end to end with three clients on one real database (e2e/b-waiter-backend.ts: every
 * migration applied to PGlite, no stubs): two guests' phones and the waiter's phone at one
 * table. What one of them sends, the others read.
 */

const test = base.extend<{ shared: SharedBackend }>({
  // eslint-disable-next-line no-empty-pattern
  shared: async ({}, provide) => {
    const shared = await startSharedBackend();
    await provide(shared);
    await shared.close();
  },
});
test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

/** One more device of this project's kind (a phone on mobile-chrome, a desktop browser on desktop). */
async function device(browser: Browser, shared: SharedBackend, waiter = false): Promise<{ context: BrowserContext; page: Page; errors: string[] }> {
  const use = test.info().project.use;
  const context = await browser.newContext({
    viewport: use.viewport, userAgent: use.userAgent, deviceScaleFactor: use.deviceScaleFactor,
    isMobile: use.isMobile, hasTouch: use.hasTouch, baseURL: use.baseURL, serviceWorkers: 'block',
  });
  await shared.attach(context);
  if (waiter) await shared.signInWaiter(context);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return { context, page, errors };
}

const padItem = (page: Page, id: string) => page.locator(`[data-pad-item="${id}"]`).first();
const cartOf = (page: Page) => page.evaluate(() => {
  const raw = localStorage.getItem('zb-cart');
  return raw ? (JSON.parse(raw).state.items as { name: string; quantity: number }[]) : [];
});
/** What the check carries, by dish: every line of every order of the table. */
const ordered = async (shared: SharedBackend, table: number) => Object.fromEntries((await shared.rows<{ name: string; q: string }>(
  `SELECT mi.name, sum(oi.quantity) AS q FROM public.order_items oi
     JOIN public.orders o ON o.id = oi.order_id JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     JOIN public.table_sessions s ON s.id = o.table_session_id JOIN public.tables t ON t.id = s.table_id
    WHERE t.table_number = $1 GROUP BY 1`, [table])).map((r) => [r.name, Number(r.q)]));

async function addFromMenu(page: Page, category: 'food' | 'drinks', dish: string) {
  await page.goto(`/menu/${category}`);
  await page.getByRole('button', { name: new RegExp(`Add ${dish} to order`) }).first().click();
}

async function waiterToPad(page: Page, table: number) {
  await page.goto('/waiter');
  await page.getByRole('button', { name: 'New order' }).click();
  await page.getByRole('button', { name: new RegExp(`^Table ${table},`) }).click();
  await expect(page).toHaveURL(/\/waiter\/table\/[0-9a-f-]+\/order$/);
  await expect(page.locator('[data-pad-item]').first()).toBeVisible();
}

test('two phones and a waiter add to one check at once; a late joiner sees the cart and the tab; one send, no lost line', async ({ browser, shared }) => {
  const amina = await device(browser, shared);
  const kenan = await device(browser, shared);
  const waiter = await device(browser, shared, true);

  // The first phone sits down.
  await sitDown(amina.page, 'Amina');
  await expect(amina.page).toHaveURL(/\/menu/);

  // The waiter rings in a round for the table from her phone: table, two taps, send.
  await waiterToPad(waiter.page, 7);
  await expect(waiter.page.getByRole('heading', { name: 'Table 7' })).toBeVisible();
  await padItem(waiter.page, ITEMS.beer).click();
  await padItem(waiter.page, ITEMS.beer).click();
  await waiter.page.getByRole('button', { name: 'Send 2 to the kitchen' }).click();
  await expect(waiter.page.getByText(/Table 7: order \d+ sent · 8\.00/)).toBeVisible();
  await expect(waiter.page).toHaveURL(/\/waiter\/table\/[0-9a-f-]+$/);
  await expect(waiter.page.getByRole('region', { name: 'Rounds' }).getByText('Draught Beer')).toBeVisible();

  // Amina puts a burger in her cart: it is in the table's cart, not sent.
  await addFromMenu(amina.page, 'food', 'Garden Burger');
  await expect.poll(async () => (await shared.rows(`SELECT 1 FROM public.session_cart_lines`)).length, { timeout: 15_000 }).toBe(1);

  // A second phone arrives late; someone at the table lets it in. Amina opened the table
  // without a name (the menu opens at once; the name is asked at the first send), so letting
  // Kenan in is where she can say who she is, for the table's cart.
  await sitDown(kenan.page, 'Kenan');
  await amina.page.getByLabel(/Your name, so they see|Vaše ime, da vide/).fill('Amina', { timeout: 20_000 });
  await amina.page.getByRole('button', { name: /^Accept|^Prihvati/ }).click({ timeout: 20_000 });
  await expect(kenan.page).toHaveURL(/\/menu/, { timeout: 30_000 });

  // The late joiner sees the cart and the tab: told once, with a way in; then both are on the tab.
  await expect(kenan.page.getByText(/Others at the table have 1 in the table's cart/)).toBeVisible({ timeout: 15_000 });
  await kenan.page.locator('[data-table-cart-pill]').click();
  await expect(kenan.page).toHaveURL(/\/tab/);
  const kenanCart = kenan.page.locator('[data-table-cart]');
  await expect(kenanCart.getByText('Garden Burger')).toBeVisible();
  await expect(kenanCart.getByText('Amina', { exact: true })).toBeVisible();
  // The tab: the round the waiter rang in before he sat down.
  await expect(kenan.page.getByText('Draught Beer')).toBeVisible();
  await expect(kenan.page.getByText(/8[.,]00/).first()).toBeVisible();

  // All three at once: each phone adds a dish while the waiter sends another round.
  await waiter.page.getByRole('button', { name: 'Order', exact: true }).click();
  await expect(waiter.page.locator('[data-pad-item]').first()).toBeVisible();
  await padItem(waiter.page, ITEMS.beer).click();
  await padItem(waiter.page, ITEMS.spritz).click();
  await Promise.all([
    addFromMenu(amina.page, 'food', 'French Fries'),
    addFromMenu(kenan.page, 'drinks', 'Coca-Cola'),
    waiter.page.getByRole('button', { name: 'Send 2 to the kitchen' }).click(),
  ]);
  // The round is on the check (durable), rather than the 4-second "sent" toast, which a slow
  // machine can miss between the click and the assertion.
  await expect(waiter.page.getByRole('region', { name: 'Rounds' }).getByText(/13[.,]00/).first()).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await shared.rows(`SELECT 1 FROM public.session_cart_lines`)).length, { timeout: 15_000 }).toBe(3);

  // Every phone reads the same cart, each line with who added it.
  await amina.page.goto('/tab?table=7');
  const aminaCart = amina.page.locator('[data-table-cart]');
  await expect(aminaCart.getByText('Garden Burger')).toBeVisible();
  await expect(aminaCart.getByText('French Fries')).toBeVisible();
  await expect(aminaCart.getByText('Coca-Cola')).toBeVisible({ timeout: 15_000 });
  await expect(aminaCart.getByText('Kenan', { exact: true })).toBeVisible();
  await expect(aminaCart.getByText('You', { exact: true })).toHaveCount(2);
  await expect(aminaCart.getByText(/27[.,]50/)).toBeVisible();
  // And so does the waiter, on the table's check.
  const guestsCart = waiter.page.getByRole('region', { name: "The guests' cart" });
  await expect(guestsCart.getByText('Coca-Cola')).toBeVisible({ timeout: 15_000 });
  await expect(guestsCart.getByText('Kenan', { exact: true })).toBeVisible();

  // One of them sends for the whole table: one order with everybody's lines.
  await aminaCart.getByRole('button', { name: 'Send for the whole table' }).click();
  await expect(amina.page.getByText(/Sent to the kitchen · order \d+/)).toBeVisible();
  await expect(amina.page.locator('[data-table-cart]')).toHaveCount(0);
  await expect.poll(() => cartOf(amina.page)).toEqual([]);

  // The other phone is told, and its own cart is empty: the cola cannot be sent a second time.
  await expect(kenan.page.getByText(/Amina sent the table's order with your dishes · order \d+/)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => cartOf(kenan.page)).toEqual([]);

  // No line lost, none doubled: the check carries the waiter's two rounds and the table's order.
  expect(await ordered(shared, 7)).toEqual({ 'Draught Beer': 3, 'Aperol Spritz': 1, 'Garden Burger': 1, 'French Fries': 1, 'Coca-Cola': 1 });
  expect(await shared.rows(`SELECT 1 FROM public.orders`)).toHaveLength(3);
  const tableOrder = await shared.rows<{ name: string; guest_label: string | null; added_via: string; has_id: boolean }>(
    `SELECT mi.name, oi.guest_label, oi.added_via, oi.client_line_id IS NOT NULL AS has_id
       FROM public.order_items oi JOIN public.menu_items mi ON mi.id = oi.menu_item_id
      WHERE oi.added_via = 'guest' ORDER BY mi.name`);
  expect(tableOrder).toEqual([
    { name: 'Coca-Cola', guest_label: 'Kenan', added_via: 'guest', has_id: true },
    { name: 'French Fries', guest_label: 'Amina', added_via: 'guest', has_id: true },
    { name: 'Garden Burger', guest_label: 'Amina', added_via: 'guest', has_id: true },
  ]);
  expect(await shared.rows(`SELECT 1 FROM public.session_cart_lines`)).toHaveLength(0);

  // The waiter's check shows it all: three rounds, the guests' lines with their names, 48.50 to pay.
  await expect(waiter.page.getByRole('region', { name: 'Rounds' }).getByText('Coca-Cola')).toBeVisible({ timeout: 30_000 });
  await expect(waiter.page.getByRole('region', { name: 'What the table owes' }).getByText(/48\.50/)).toBeVisible();
  // Workstream E's pay sheet is mounted on the check.
  await expect(waiter.page.getByRole('button', { name: 'Pay or split' })).toBeVisible();

  expect([...amina.errors, ...kenan.errors, ...waiter.errors]).toEqual([]);
  await Promise.all([amina.context.close(), kenan.context.close(), waiter.context.close()]);
});

test('a send whose answer is lost is not sent twice; another round skips what is sold out and says so, for the waiter and for the guest', async ({ browser, shared }) => {
  const waiter = await device(browser, shared, true);

  // The waiter opens a free table and rings in drinks, one with an option.
  await waiterToPad(waiter.page, FREE_TABLE.number);
  await padItem(waiter.page, ITEMS.beer).click();
  await padItem(waiter.page, ITEMS.spritz).click();
  // A dish with options: a long press opens workstream A's picker.
  const latte = padItem(waiter.page, ITEMS.latte);
  await latte.scrollIntoViewIfNeeded();
  const box = (await latte.boundingBox())!;
  await waiter.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await waiter.page.mouse.down();
  await waiter.page.waitForTimeout(650);
  await waiter.page.mouse.up();
  const sheet = waiter.page.getByRole('dialog');
  await expect(sheet.getByRole('radio', { name: /Regular/ })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('radio', { name: /Large/ }).click();
  await sheet.getByRole('button', { name: /^Add · 5\.50/ }).click();
  await expect(waiter.page.getByRole('button', { name: 'Send 3 to the kitchen' })).toBeVisible();

  // The order reaches the server but its answer never comes back (the phone lost its connection).
  let lost = 0;
  await waiter.context.route('**/rest/v1/rpc/staff_place_order', async (route) => {
    if (route.request().method() !== 'POST' || lost > 0) return route.fallback();
    lost += 1;
    await shared.run(route);
    return route.abort('connectionreset');
  });
  await waiter.page.getByRole('button', { name: 'Send 3 to the kitchen' }).click();
  await expect(waiter.page.getByText(/No connection\. The order is kept/)).toBeVisible();
  expect(await shared.rows(`SELECT 1 FROM public.orders`)).toHaveLength(1);
  // The round is still on the pad; the second press sends the same round with the same key.
  await waiter.page.getByRole('button', { name: 'Send 3 to the kitchen' }).click();
  await expect(waiter.page.getByText(/Table 8: order \d+ sent · 18\.50/)).toBeVisible();
  await expect(waiter.page).toHaveURL(/\/waiter\/table\/[0-9a-f-]+$/);
  expect(await shared.rows(`SELECT 1 FROM public.orders`)).toHaveLength(1);
  expect(await ordered(shared, 8)).toEqual({ 'Draught Beer': 1, 'Aperol Spritz': 1, 'Caffè Latte': 1 });
  await expect(waiter.page.getByRole('region', { name: 'Rounds' }).getByText('Large')).toBeVisible();

  // The spritz runs out.
  await shared.db.query(`UPDATE public.menu_items SET is_available = false WHERE id = $1`, [ITEMS.spritz]);

  // Another round, for the waiter: the drinks again, the spritz named as left out.
  await waiter.page.getByRole('button', { name: 'Another round' }).click();
  await expect(waiter.page.getByText(/Left out, not available now: 1× Aperol Spritz/)).toBeVisible();
  await expect(waiter.page.getByRole('button', { name: 'Send 2 to the kitchen' })).toBeVisible();
  await waiter.page.getByRole('button', { name: 'Send 2 to the kitchen' }).click();
  await expect(waiter.page.getByText(/Table 8: order \d+ sent · 9\.50/)).toBeVisible();
  expect(await ordered(shared, 8)).toEqual({ 'Draught Beer': 2, 'Aperol Spritz': 1, 'Caffè Latte': 2 });
  // The latte went again with the option it was ordered with.
  const lattes = await shared.rows<{ unit_price: string }>(`SELECT unit_price FROM public.order_items WHERE menu_item_id = $1`, [ITEMS.latte]);
  expect(lattes.map((l) => Number(l.unit_price))).toEqual([5.5, 5.5]);

  // A guest's phone scans the table the waiter opened: let in at once (there is no phone to ask), with the tab.
  const guest = await device(browser, shared);
  await sitDown(guest.page, 'Lejla', FREE_TABLE);
  await expect(guest.page).toHaveURL(/\/menu/, { timeout: 30_000 });
  await guest.page.goto(`/tab?table=${FREE_TABLE.number}`);
  await expect(guest.page.getByText('Draught Beer').first()).toBeVisible();

  // Another round, for the guest: into the cart, the spritz named as left out.
  await guest.page.locator('[data-another-round]').click();
  await expect(guest.page.getByText(/Added to your cart: .*Draught Beer/)).toBeVisible();
  await expect.poll(() => cartOf(guest.page)).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Draught Beer', quantity: 1 })]));
  expect((await cartOf(guest.page)).some((l) => l.name === 'Aperol Spritz')).toBe(false);

  expect([...waiter.errors, ...guest.errors]).toEqual([]);
  await Promise.all([waiter.context.close(), guest.context.close()]);
});
