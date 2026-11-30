import type { Page, Route } from '@playwright/test';
import { test, expect } from './staff-fixtures';

/**
 * Fast onboarding (task t118), end to end: an owner of a restaurant that is not live yet imports a menu from
 * a till's CSV (upload, review, fix, commit) and walks the "Get ready to open" checklist until the restaurant
 * is live. Every Supabase call is intercepted (the admin_* functions answer from a small board here, as the
 * database does: e2e/../supabase/tests/i2-onboarding.test.ts is the proof of the real ones).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

const CSV = [
  'Šifra;Naziv artikla;JM;PDV;MPC;Grupa',
  '1001;Espresso;kom;PDV17;2,00;Kafe',
  '1002;Cappuccino;kom;PDV17;2,50;Kafe',
  '1003;Coca-Cola 0,25l;kom;PDV17;3,00;Sokovi',
  '2001;Pizza sa sirom;kom;PDV17;8,50;Pizze',
  '2002;Ćevapi 10 kom;por;PDV17;9,50;Roštilj',
  '2003;Dnevni specijalitet;por;PDV17;;Specijaliteti',
].join('\n');

interface Board {
  items: number;
  categories: number;
  tables: number;
  sections: number;
  marks: Record<string, string>;
  isLive: boolean;
  orders: number;
  testStarted: boolean;
  testCleared: boolean;
  testSeen: boolean;
  /** A guest's order at the test table that has reached the kitchen. */
  testOrder: { id: string; code: string; status: string; has_ticket: boolean } | null;
  photoReader: boolean;
  calls: { fn: string; body: Record<string, unknown> }[];
}

const newBoard = (): Board => ({
  items: 0, categories: 0, tables: 0, sections: 0, marks: {}, isLive: false, orders: 0, testStarted: false, testCleared: false, testSeen: false,
  testOrder: null, photoReader: false, calls: [],
});

const state = (b: Board) => ({
  venue: { id: 'v1', name: 'Zelena Bašta', slug: 'zelena-basta', is_live: b.isLive, currency: 'BAM' },
  counts: {
    categories: b.categories, items: b.items, items_available: b.items, tables: b.tables, sections: b.sections,
    waiters: 0, waiters_with_pin: 0, printers: 0, printers_seen: 0, orders: b.orders,
  },
  settings: { print_header: 'Zelena Bašta', service_open: null, service_close: null, ordering_enabled: true },
  state: {
    marks: b.marks, test_started_at: b.testStarted ? new Date().toISOString() : null, test_seen_at: b.testSeen ? new Date().toISOString() : null,
    test_cleared_at: b.testCleared ? new Date().toISOString() : null, live_at: null,
    test_table: b.testStarted ? { id: 't1', number: 1, qr_token: 'test-token-1' } : null,
  },
  test_order: b.testOrder && b.testStarted
    ? { id: b.testOrder.id, code: b.testOrder.code, status: b.testOrder.status, created_at: new Date().toISOString(), released_to_kitchen_at: new Date().toISOString(), total: 8.5, has_ticket: b.testOrder.has_ticket }
    : null,
});

/** The database functions this feature calls, answered from the board. */
async function install(page: Page, board: Board) {
  await page.route('**/rest/v1/tables**', async (route) => {
    if (route.request().method() === 'POST') {
      const rows = route.request().postDataJSON() as unknown[];
      board.calls.push({ fn: 'tables.insert', body: { rows } });
      board.tables += rows.length;
      return json(route, []);
    }
    return json(route, Array.from({ length: board.tables }, (_, i) => ({ table_number: i + 1 })));
  });
  await page.route('**/rest/v1/sections**', async (route) => {
    if (route.request().method() === 'POST') {
      board.calls.push({ fn: 'sections.insert', body: route.request().postDataJSON() });
      board.sections += 1;
      return json(route, { id: 'sec-1' });
    }
    return json(route, []);
  });
  await page.route('**/functions/v1/menu-import-extract', (route) => {
    const body = route.request().postDataJSON() as { check?: boolean; files?: unknown[] };
    board.calls.push({ fn: 'menu-import-extract', body: { check: !!body.check, files: body.files?.length ?? 0 } });
    if (body.check) return json(route, { ok: true, configured: board.photoReader });
    if (!board.photoReader) return json(route, { code: 'ai_not_configured', error: 'Reading a photo is not switched on for this restaurant yet.' }, 503);
    return json(route, {
      ok: true, currency: 'KM', language: 'bs', notes: ['The bottom of the photo was cut off.'], model: 'claude-haiku-5-5', usage: { input_tokens: 4100, output_tokens: 800 },
      items: [
        { category: 'Hrana', section: 'Pizze', name: 'Margherita', price: '8,50', description: 'paradajz, sir', page: 1, unsure: false, note: '' },
        { category: 'Hrana', section: 'Pizze', name: 'Capricciosa', price: '1O,00', description: '', page: 1, unsure: true, note: 'The price is smudged.' },
      ],
    });
  });
  await page.route('**/rest/v1/rpc/**', async (route) => {
    const fn = route.request().url().split('/rpc/')[1]?.split('?')[0] ?? '';
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    switch (fn) {
      case 'admin_get_onboarding': return json(route, state(board));
      case 'admin_import_menu': {
        board.calls.push({ fn, body });
        const payload = body._payload as { rows: unknown[] };
        board.items += payload.rows.length;
        board.categories += 2;
        return json(route, {
          import_id: 'imp-1', mode: body._mode, source: 'csv', categories_created: 2, sections_created: 4, items_created: payload.rows.length, items_updated: 0, items_skipped: 0,
          replaced: { categories: 0, items: 0 },
        });
      }
      case 'admin_onboarding_mark':
        board.calls.push({ fn, body });
        board.marks[String(body._step)] = new Date().toISOString();
        return json(route, { marks: board.marks });
      case 'admin_onboarding_test_start':
        board.calls.push({ fn, body });
        board.testStarted = true; board.testCleared = false;
        return json(route, { table_id: 't1', table_number: 1, qr_token: 'test-token-1' });
      case 'admin_onboarding_test_seen':
        board.calls.push({ fn, body });
        board.testSeen = !!board.testOrder?.has_ticket;
        return json(route, { seen: board.testSeen });
      case 'admin_onboarding_test_finish':
        board.calls.push({ fn, body });
        if (board.testOrder) board.testOrder.status = 'cancelled';
        board.testCleared = true; board.testSeen = board.testSeen || !!board.testOrder;
        return json(route, { cancelled: board.testOrder ? 1 : 0, seen: !!board.testOrder });
      case 'admin_go_live':
        board.calls.push({ fn, body });
        board.isLive = true;
        return json(route, { is_live: true });
      default:
        return route.fallback();
    }
  });
}

const calls = (board: Board, fn: string) => board.calls.filter((c) => c.fn === fn);

async function noSideways(page: Page) {
  const wider = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wider, 'the page does not scroll sideways').toBeLessThanOrEqual(1);
}

test.describe('menu import', () => {
  let board: Board;
  test.beforeEach(async ({ page }) => {
    board = newBoard();
    await install(page, board);
  });

  test('a till’s CSV: upload, review, fix the price, tick an allergen, import', async ({ page }) => {
    await page.goto('/admin/menu?tab=onboarding.import');
    await expect(page.getByRole('heading', { name: 'Import your menu' })).toBeVisible();
    // No key on the server: the photo card says so plainly, and the file option still works.
    await expect(page.getByTestId('photo-unavailable')).toContainText('not switched on');
    await expect(page.getByRole('button', { name: 'Not switched on' })).toBeDisabled();

    await page.getByTestId('import-file-input').setInputFiles({ name: 'artikli.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV, 'utf8') });
    await expect(page.getByTestId('import-review')).toBeVisible();
    await expect(page.getByTestId('import-summary')).toContainText('6 dishes');
    await expect(page.getByTestId('review-row')).toHaveCount(6);
    await noSideways(page);

    // The dish with no price stops the import, and says which.
    const commit = page.getByTestId('import-commit');
    await expect(commit).toBeDisabled();
    await expect(page.getByTestId('import-status')).toContainText('1 dish needs fixing');
    const special = page.getByTestId('review-row').filter({ hasText: 'Needs a price' });
    await expect(special).toHaveCount(1);

    // The station was guessed from the group: coffee at the bar, pizza in the kitchen. A correction sticks.
    const rows = page.getByTestId('review-row');
    const espresso = rows.nth(0);
    await expect(espresso.getByRole('button', { name: 'Bar' })).toHaveAttribute('aria-pressed', 'true');
    const pizza = rows.nth(3);
    await expect(pizza.getByRole('button', { name: 'Kitchen' })).toHaveAttribute('aria-pressed', 'true');

    // Fix the price (a comma is fine) and the import opens up.
    await special.getByLabel('Price in KM').fill('7,5');
    await expect(commit).toBeEnabled();
    await expect(commit).toHaveText(/Import 6 dishes/);

    // Allergens are suggested for the pizza and are NOT saved until ticked.
    await pizza.getByRole('button', { name: /^Details/ }).click();
    const gluten = pizza.getByRole('group', { name: 'Allergens' }).getByRole('button', { name: /^Gluten/ });
    await expect(gluten).toContainText('suggested');
    await expect(gluten).toHaveAttribute('aria-pressed', 'false');
    await gluten.click();
    await expect(gluten).toHaveAttribute('aria-pressed', 'true');

    // Leave one out, then import.
    const cevapi = rows.nth(4);
    await cevapi.getByRole('button', { name: /^Leave out/ }).click();
    await expect(commit).toHaveText(/Import 5 dishes/);
    await commit.click();

    await expect(page.getByTestId('import-done')).toContainText('5 dishes added to your menu');
    const sent = calls(board, 'admin_import_menu');
    expect(sent).toHaveLength(1);
    expect(String(sent[0].body._idempotency_key)).toMatch(UUID);
    expect(sent[0].body._mode).toBe('add');
    const payload = sent[0].body._payload as { source: string; source_name: string; rows: Record<string, unknown>[] };
    expect(payload).toMatchObject({ source: 'csv', source_name: 'artikli.csv' });
    expect(payload.rows.map((r) => [r.name, r.price_minor, r.station])).toEqual([
      ['Espresso', 200, 'bar'], ['Cappuccino', 250, 'bar'], ['Coca-Cola 0,25l', 300, 'bar'], ['Pizza sa sirom', 850, 'kitchen'], ['Dnevni specijalitet', 750, 'kitchen'],
    ]);
    // Only the gluten the owner ticked was sent; the suggested milk was not, and no other dish got any.
    expect(payload.rows.map((r) => r.allergens)).toEqual([[], [], [], ['gluten'], []]);
    expect(JSON.stringify(payload)).not.toMatch(/suggested/);
    // A Bosnian menu: the Bosnian fields carry the text.
    expect(payload.rows[0]).toMatchObject({ name_bs: 'Espresso', category: 'Piće', section: 'Kafe' });
  });

  test('pasted text, and the same screen at phone width does not scroll sideways', async ({ page }) => {
    await page.goto('/admin/menu?tab=onboarding.import');
    await page.getByRole('button', { name: 'Paste text' }).click();
    await page.getByTestId('import-paste').fill('PIZZE\nMargherita ........ 8,50 KM\nCapricciosa 10,00 KM\n\nPIĆE\nEspresso 2,00 KM');
    await page.getByRole('button', { name: 'Read the text' }).click();
    await expect(page.getByTestId('import-summary')).toContainText('3 dishes');
    await noSideways(page);
    await page.getByTestId('review-row').first().scrollIntoViewIfNeeded();
    await noSideways(page);
  });

  test('a file with nothing readable says what to do, and a photo can be read when the reader is switched on', async ({ page }) => {
    await page.goto('/admin/menu?tab=onboarding.import');
    await page.getByTestId('import-file-input').setInputFiles({ name: 'notes.csv', mimeType: 'text/csv', buffer: Buffer.from('Hello;World\nnothing;here', 'utf8') });
    await expect(page.getByTestId('import-problem')).toContainText('No dishes with a name and a price');

    board.photoReader = true;
    await page.goto('/admin/menu?tab=onboarding.import');
    await expect(page.getByTestId('photo-unavailable')).toHaveCount(0);
    // A 1×1 picture: the browser shrinks and encodes it, the function (mocked) reads it.
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await page.getByTestId('import-photo-input').setInputFiles({ name: 'menu.png', mimeType: 'image/png', buffer: png });
    await expect(page.getByTestId('import-review')).toBeVisible();
    await expect(page.getByTestId('import-notes')).toContainText('The bottom of the photo was cut off.');
    await expect(page.getByTestId('review-row')).toHaveCount(2);
    // The model said it was unsure of the second price (1O,00 with a letter O): it is not guessed, the owner types it.
    const second = page.getByTestId('review-row').nth(1);
    await expect(second).toContainText('Needs a price');
    await expect(page.getByTestId('import-commit')).toBeDisabled();
    await second.getByLabel('Price in KM').fill('10');
    await expect(page.getByTestId('import-commit')).toBeEnabled();
    expect(calls(board, 'menu-import-extract').filter((c) => c.body.files === 1)).toHaveLength(1);
  });
});

test.describe('menu import into a menu that already has dishes', () => {
  let board: Board;
  test.beforeEach(async ({ page }) => {
    board = newBoard();
    board.items = 2; board.categories = 1; board.tables = 4;
    await install(page, board);
    // What the menu has: a Drinks category (Piće in Bosnian) with a Coffee section, and an Espresso at 2.00.
    await page.route('**/rest/v1/categories**', (route) => json(route, [{ id: 'c1', name: 'Drinks', name_bs: 'Piće' }]));
    await page.route('**/rest/v1/subcategories**', (route) => json(route, [{ category_id: 'c1', name: 'Coffee', name_bs: 'Kafa' }]));
    await page.route('**/rest/v1/menu_items**', (route) => json(route, [{ name: 'Espresso', price: 2 }, { name: 'Cappuccino', price: 2.5 }]));
  });

  const csv = ['Naziv;Cijena;Grupa', 'Espresso;2,00;Kafa', 'Cappuccino;2,80;Kafa', 'Burek sa sirom;4,00;Pekara'].join('\n');

  test('flags what is already on the menu, joins the menu’s own category, and can take the new price', async ({ page }) => {
    await page.goto('/admin/menu?tab=onboarding.import');
    await page.getByTestId('import-file-input').setInputFiles({ name: 'cjenovnik.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
    await expect(page.getByTestId('import-review')).toBeVisible();
    const rows = page.getByTestId('review-row');
    await expect(rows.nth(0)).toContainText('Already on your menu: kept as it is.');
    await expect(rows.nth(1)).toContainText('Already on your menu at 2.50: kept as it is.');
    await expect(rows.nth(2)).not.toContainText('Already on your menu');
    // “Piće” is the menu’s Drinks: the import joins it instead of making a second category.
    await expect(rows.nth(0).getByLabel('Category')).toHaveValue('Drinks');
    await expect(rows.nth(0).getByLabel('Section')).toHaveValue('Coffee');
    await expect(page.getByRole('radio', { name: /Add to my menu/ })).toBeChecked();

    // The Cappuccino is dearer in the file: take the new price for it, and send the Espresso as it is.
    await rows.nth(1).getByRole('button', { name: 'Update the price to 2.80' }).click();
    await expect(rows.nth(1)).toContainText('the price changes from 2.50 to 2.80');
    await rows.nth(1).getByRole('checkbox').click();
    await expect(page.getByTestId('bulk-bar')).toContainText('1 selected');
    await page.getByTestId('bulk-bar').getByRole('button', { name: 'Bar' }).click();
    await expect(rows.nth(1).getByRole('button', { name: 'Bar' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('import-commit').click();
    await expect(page.getByTestId('import-done')).toBeVisible();
    const sent = calls(board, 'admin_import_menu')[0].body as { _mode: string; _payload: { rows: Record<string, unknown>[] } };
    expect(sent._mode).toBe('add');
    expect(sent._payload.rows.map((r) => [r.name, r.category, r.section, r.on_duplicate])).toEqual([
      ['Espresso', 'Drinks', 'Coffee', 'skip'], ['Cappuccino', 'Drinks', 'Coffee', 'update'], ['Burek sa sirom', 'Hrana', 'Pekara', 'skip'],
    ]);
  });

  test('replace asks first, names what happens to the old menu, and is refused in the screen once there are orders', async ({ page }) => {
    await page.goto('/admin/menu?tab=onboarding.import');
    await page.getByTestId('import-file-input').setInputFiles({ name: 'cjenovnik.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
    await expect(page.getByTestId('import-review')).toBeVisible();
    await page.getByRole('radio', { name: /Replace my menu/ }).check();
    await expect(page.getByTestId('import-commit')).toHaveText(/Replace the menu with 3/);
    await page.getByTestId('import-commit').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText('Replace your whole menu?');
    await expect(dialog).toContainText('Recently deleted');
    expect(calls(board, 'admin_import_menu')).toHaveLength(0);
    await dialog.getByRole('button', { name: 'Keep my menu' }).click();
    expect(calls(board, 'admin_import_menu')).toHaveLength(0);
    await page.getByTestId('import-commit').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Replace the menu' }).click();
    await expect(page.getByTestId('import-done')).toBeVisible();
    expect(calls(board, 'admin_import_menu')[0].body._mode).toBe('replace');

    // Once guests have ordered, the menu is what those orders were made from: the choice is off, with the reason.
    board.orders = 12;
    await page.goto('/admin/menu?tab=onboarding.import');
    await page.getByTestId('import-file-input').setInputFiles({ name: 'cjenovnik.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') });
    await expect(page.getByTestId('import-review')).toBeVisible();
    await expect(page.getByRole('radio', { name: /Replace my menu/ })).toBeDisabled();
    await expect(page.getByText('guests have already ordered from this menu')).toBeVisible();
  });
});

test.describe('get ready to open', () => {
  let board: Board;
  test.beforeEach(async ({ page }) => {
    board = newBoard();
    await install(page, board);
  });

  test('the steps turn green by themselves, the test order is cancelled cleanly, and the restaurant goes live', async ({ page }) => {
    await page.goto('/admin');
    // The dashboard card says where the owner is and what is next.
    const card = page.getByTestId('setup-card');
    await expect(card).toBeVisible();
    await expect(card.getByTestId('setup-card-next')).toContainText('Opening hours');
    await expect(card.getByTestId('setup-card-count')).toHaveText('0 of 7');
    await card.getByTestId('setup-card-continue').click();

    await expect(page).toHaveURL(/\/admin\/get-ready$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Get ready to open' })).toBeVisible();
    await noSideways(page);
    const step = (id: string) => page.getByTestId(`step-${id}`);
    await expect(step('menu')).toHaveAttribute('data-status', 'todo');
    await expect(step('live').getByTestId('go-live')).toBeDisabled();
    await expect(step('test').getByTestId('test-order-start')).toBeDisabled();

    // Tables: "create N tables in this area".
    await step('tables').getByLabel('How many tables').fill('6');
    await step('tables').getByLabel(/In this area/).fill('Terrace');
    await step('tables').getByRole('button', { name: 'Create 6 tables' }).click();
    await expect.poll(() => calls(board, 'tables.insert').length).toBe(1);
    expect((calls(board, 'tables.insert')[0].body.rows as Record<string, unknown>[]).map((r) => r.table_number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(calls(board, 'sections.insert')[0].body).toMatchObject({ name: 'Terrace' });
    await expect(step('tables')).toHaveAttribute('data-status', 'done');
    await expect(step('tables').getByTestId('step-tables-summary')).toContainText('6 tables');

    // Menu: the import's own screen is one tap away.
    await expect(step('menu').getByRole('link', { name: 'Import your menu' })).toHaveAttribute('href', '/admin/menu?tab=onboarding.import');
    board.items = 23; board.categories = 5; // the owner imported a menu (the test above runs that screen)
    await page.reload();
    await expect(step('menu')).toHaveAttribute('data-status', 'done');
    await expect(step('menu').getByTestId('step-menu-summary')).toContainText('23 dishes on the menu in 5 categories');

    // QR codes: the owner says so, once.
    await step('qr').getByTestId('mark-qr').click();
    await expect(step('qr')).toHaveAttribute('data-status', 'done');
    expect(calls(board, 'admin_onboarding_mark')[0].body).toMatchObject({ _step: 'qr', _done: true });
    expect(String(calls(board, 'admin_onboarding_mark')[0].body._idempotency_key)).toMatch(UUID);

    // The test order: start, open the guest menu at the test table, and wait for it to reach the kitchen.
    await step('test').getByTestId('test-order-start').click();
    const link = step('test').getByTestId('test-order-link');
    await expect(link).toHaveAttribute('href', /\/table\/1\?token=test-token-1$/);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(step('test')).toHaveAttribute('data-status', 'waiting');
    await expect(step('test').getByTestId('test-order-status')).toContainText('Waiting for the order');
    // The guest orders: the kitchen has it. The page is checking every few seconds, so the step turns green on its own.
    board.testOrder = { id: 'o1', code: 'A12', status: 'pending', has_ticket: true };
    await expect(step('test')).toHaveAttribute('data-status', 'done', { timeout: 15_000 });
    await expect(step('test').getByTestId('test-order-status')).toContainText('Order A12 reached the kitchen');
    await expect.poll(() => calls(board, 'admin_onboarding_test_seen').length).toBeGreaterThanOrEqual(1);

    // Cancel it: no money or stock is touched (the SQL test proves that), and the step stays green.
    await step('test').getByTestId('test-order-finish').click();
    await expect.poll(() => calls(board, 'admin_onboarding_test_finish').length).toBe(1);
    expect(String(calls(board, 'admin_onboarding_test_finish')[0].body._idempotency_key)).toMatch(UUID);
    await expect(step('test').getByTestId('step-test-summary')).toContainText('cancelled: no money or stock was touched');
    await expect(step('test')).toHaveAttribute('data-status', 'done');

    // Go live.
    await expect(step('live').getByTestId('go-live')).toBeEnabled();
    await step('live').getByTestId('go-live').click();
    await expect.poll(() => calls(board, 'admin_go_live').length).toBe(1);
    await expect(step('live')).toHaveAttribute('data-status', 'done');
    await expect(step('live').getByTestId('step-live-summary')).toContainText('Your restaurant is live');

    // Live: the card is gone from the dashboard.
    await page.goto('/admin');
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await expect(page.getByTestId('setup-card')).toHaveCount(0);
  });

  test('the checklist at phone width does not scroll sideways, and every step has a way in', async ({ page }) => {
    board.items = 4; board.categories = 2; board.tables = 3;
    await page.goto('/admin/get-ready');
    await expect(page.getByRole('heading', { level: 1, name: 'Get ready to open' })).toBeVisible();
    await expect(page.getByTestId('step-live')).toHaveAttribute('data-status', 'todo');
    await expect(page.getByTestId('step-live').getByTestId('go-live')).toBeEnabled();
    await noSideways(page);
    for (const [id, link] of [['qr', 'Open the QR codes'], ['staff', 'Add staff'], ['screens', 'Printers'], ['details', 'Set the hours']] as const) {
      await expect(page.getByTestId(`step-${id}`).getByRole('link', { name: link })).toBeVisible();
    }
  });

  test('the dashboard card can be put away, and the older setup card gives way while the guide is on', async ({ page }) => {
    await page.goto('/admin');
    await expect(page.getByTestId('setup-card')).toBeVisible();
    await expect(page.getByText('Get your restaurant ready')).toHaveCount(0);
    await page.getByRole('button', { name: 'Hide this card' }).click();
    await expect(page.getByTestId('setup-card')).toHaveCount(0);
  });
});
