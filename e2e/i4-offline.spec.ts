import { test as base, expect, type Browser, type Locator, type Page, type Route } from '@playwright/test';
import { ITEMS, VENUE, WAITER, startSharedBackend, type SharedBackend } from './b-waiter-backend';

/**
 * Working through an internet drop (docs/offline.md), end to end on a real database: every
 * migration on PGlite behind Playwright's interception (e2e/b-waiter-backend.ts), so the
 * exactly-once checks below count rows in the same database the screens wrote to.
 *
 * The outage is `context.setOffline(true)` (the browser's own "no network": navigator.onLine,
 * the offline event, failed requests) together with every database request refused, so a
 * request that would slip past the emulation fails like a dropped connection too.
 *
 * Reloads during the outage: this suite blocks service workers (playwright.config.ts) so that
 * every database call is intercepted, which means a page cannot be fetched while the context is
 * offline. A reload therefore lets the page itself load and keeps the database unreachable, the
 * case of café Wi-Fi with its internet down, then switches the browser offline again. The
 * service worker's own offline app shell is checked in the last test, in Chromium.
 */

interface Outage { on: boolean; loseNextAnswer: string | null }

const test = base.extend<{ shared: SharedBackend }>({
  // eslint-disable-next-line no-empty-pattern
  shared: async ({}, provide) => {
    const shared = await startSharedBackend();
    // The till's waiter may void and discount (a manager would grant it).
    await shared.db.exec(`
      INSERT INTO public.staff_permissions(venue_id, user_id, permission) VALUES
        ('${VENUE}', '${WAITER.id}', 'line.void'), ('${VENUE}', '${WAITER.id}', 'discount.apply');
    `);
    await provide(shared);
    await shared.close();
  },
});
test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

/** One more device of this project's kind, signed in as the waiter, with an outage switch. */
async function device(browser: Browser, shared: SharedBackend, opts: { serviceWorkers?: 'allow' | 'block' } = {}) {
  const use = test.info().project.use;
  const context = await browser.newContext({
    viewport: use.viewport, userAgent: use.userAgent, deviceScaleFactor: use.deviceScaleFactor,
    isMobile: use.isMobile, hasTouch: use.hasTouch, baseURL: use.baseURL, serviceWorkers: opts.serviceWorkers ?? 'block',
  });
  await shared.attach(context);
  const outage: Outage = { on: false, loseNextAnswer: null };
  // Registered after the backend's routes, so it is asked first.
  const gate = async (route: Route) => {
    if (outage.on) return route.abort('internetdisconnected');
    const fn = route.request().url().split('/rpc/')[1]?.split('?')[0];
    if (fn && fn === outage.loseNextAnswer) {
      // The server does it; the answer never reaches the phone.
      outage.loseNextAnswer = null;
      await shared.run(route);
      return route.abort('connectionreset');
    }
    return route.fallback();
  };
  await context.route('**/rest/v1/**', gate);
  await context.route('**/auth/v1/**', gate);
  await shared.signInWaiter(context);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    // WebKit reports a request the outage cut (or the lost answer below) as a page error even when
    // the app caught it; the same filter as admin-roles.spec.ts. Real exceptions still count.
    if (/due to access control checks|^Load failed$/.test(e.message)) return;
    errors.push(String(e));
  });
  if (process.env.I4_DEBUG) {
    page.on('pageerror', (e) => console.log('[pageerror]', e.stack ?? String(e)));
    page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text()); });
  }
  return { context, page, errors, outage };
}

type Device = Awaited<ReturnType<typeof device>>;

async function dropConnection(d: Device) {
  d.outage.on = true;
  await d.context.setOffline(true);
}

async function restoreConnection(d: Device) {
  d.outage.on = false;
  await d.context.setOffline(false);
}

/**
 * A reload in the middle of the outage (see the header): the page and its code load, the database
 * stays out of reach; the browser goes offline again once the screen is up (`ready`), as the code
 * would come from the service worker's cache on a real device.
 */
async function reloadDuringOutage(d: Device, ready: Locator) {
  await d.context.setOffline(false);
  await d.page.reload();
  await expect(ready).toBeVisible({ timeout: 30_000 });
  await d.page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
  await d.context.setOffline(true);
}

const padItem = (page: Page, id: string) => page.locator(`[data-pad-item="${id}"]`).first();
const band = (page: Page) => page.locator('[data-offline-band]').first();

/** Lines ordered at a table, by dish. */
const ordered = async (shared: SharedBackend, table: number) => Object.fromEntries((await shared.rows<{ name: string; q: string }>(
  `SELECT mi.name, sum(oi.quantity) AS q FROM public.order_items oi
     JOIN public.orders o ON o.id = oi.order_id JOIN public.menu_items mi ON mi.id = oi.menu_item_id
     JOIN public.table_sessions s ON s.id = o.table_session_id JOIN public.tables t ON t.id = s.table_id
    WHERE t.table_number = $1 AND s.is_active GROUP BY 1 ORDER BY 1`, [table])).map((r) => [r.name, Number(r.q)]));
const count = async (shared: SharedBackend, sql: string, params: unknown[] = []) =>
  Number((await shared.rows<{ n: string }>(sql, params))[0].n);

/** The waiter opens a table on the order pad while online: the phone keeps the menu and the check. */
async function openPad(page: Page, table: number) {
  await page.goto('/waiter');
  await page.getByRole('button', { name: 'New order' }).click();
  await page.getByRole('button', { name: new RegExp(`^Table ${table},`) }).click();
  await expect(page).toHaveURL(/\/waiter\/table\/[0-9a-f-]+\/order$/);
  await expect(padItem(page, ITEMS.burger)).toBeVisible();
  // The answers are written to this phone's copy as they arrive, and the table page's code is
  // fetched ahead (on a real phone the service worker holds it; it is blocked in this suite).
  await page.waitForTimeout(500);
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
}

test('waiter pad: a round taken offline survives a reload and reaches the kitchen exactly once, even when its first answer is lost', async ({ browser, shared }) => {
  const waiter = await device(browser, shared);
  const { page } = waiter;
  await openPad(page, 7);
  const checkUrl = page.url().replace(/\/order$/, '');

  await dropConnection(waiter);
  await expect(band(page)).toContainText('Offline');
  await padItem(page, ITEMS.burger).click();
  await padItem(page, ITEMS.burger).click();
  await padItem(page, ITEMS.beer).click();
  await page.getByRole('button', { name: 'Send 3 to the kitchen' }).click();

  // Kept on the phone, said so, and marked on the table's page until the server has it.
  await expect(page).toHaveURL(checkUrl);
  await expect(band(page)).toContainText('Offline: 1 action waiting');
  const waitingRound = page.getByRole('region', { name: 'Waiting to be sent' });
  await expect(waitingRound.getByText('Waiting to send')).toBeVisible();
  await expect(waitingRound.getByText('Garden Burger')).toBeVisible();

  // The phone is restarted in the middle of the outage: the round is still there.
  await reloadDuringOutage(waiter, page.getByRole('heading', { name: 'Table 7' }));
  await expect(band(page)).toContainText('1 action waiting');
  await expect(page.getByRole('region', { name: 'Waiting to be sent' }).getByText('Garden Burger')).toBeVisible();
  expect(await count(shared, `SELECT count(*) AS n FROM public.orders`)).toBe(0);

  // The connection comes back, and the first answer is lost on the way: the server placed the
  // order, the phone never heard. The same key is sent again and the server answers the first result.
  waiter.outage.loseNextAnswer = 'staff_place_order';
  await restoreConnection(waiter);
  await expect(band(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByRole('region', { name: 'Rounds' }).getByText('Garden Burger')).toBeVisible({ timeout: 20_000 });

  expect(await count(shared, `SELECT count(*) AS n FROM public.orders`)).toBe(1);
  expect(await ordered(shared, 7)).toEqual({ 'Draught Beer': 1, 'Garden Burger': 2 });
  expect(await count(shared, `SELECT count(*) AS n FROM public.idempotency_keys WHERE scope = 'staff_place_order'`)).toBe(1);
  expect(await count(shared, `SELECT count(*) AS n FROM public.domain_events WHERE type = 'order.placed'`)).toBe(1);
  expect(waiter.errors).toEqual([]);
  await waiter.context.close();
});

test('waiter pad: a dish sold out during the outage comes back as a refusal to settle, never sent silently', async ({ browser, shared }) => {
  const waiter = await device(browser, shared);
  const { page } = waiter;
  await openPad(page, 8);

  await dropConnection(waiter);
  await padItem(page, ITEMS.fries).click();
  await padItem(page, ITEMS.burger).click();
  await page.getByRole('button', { name: 'Send 2 to the kitchen' }).click();
  await expect(band(page)).toContainText('Offline: 1 action waiting');

  // Meanwhile the kitchen runs out of fries (another device, online).
  await shared.db.exec(`SELECT set_config('tirumi.menu_time_ctx', 'on', false);
    UPDATE public.menu_items SET is_available = false WHERE id = '${ITEMS.fries}';
    SELECT set_config('tirumi.menu_time_ctx', '', false);`);

  await restoreConnection(waiter);
  await expect(band(page)).toContainText('1 action needs a look', { timeout: 30_000 });
  expect(await count(shared, `SELECT count(*) AS n FROM public.orders`)).toBe(0);

  await band(page).getByRole('button', { name: 'Show' }).click();
  const refused = page.locator('[data-offline-intent="conflict"]');
  await expect(refused).toContainText('Not sent: French Fries is sold out.');
  await refused.getByRole('button', { name: 'Send without it' }).click();
  await expect(page.locator('[data-offline-intent]')).toHaveCount(0, { timeout: 20_000 });
  await page.keyboard.press('Escape');

  expect(await ordered(shared, 8)).toEqual({ 'Garden Burger': 1 });
  expect(await count(shared, `SELECT count(*) AS n FROM public.orders`)).toBe(1);
  expect(waiter.errors).toEqual([]);
  await waiter.context.close();
});

test('kitchen display: start and ready tapped offline survive a reload and are applied once, in order', async ({ browser, shared }) => {
  // A round for table 7, sent online from the waiter's phone.
  const waiter = await device(browser, shared);
  await openPad(waiter.page, 7);
  await padItem(waiter.page, ITEMS.burger).click();
  await padItem(waiter.page, ITEMS.fries).click();
  await waiter.page.getByRole('button', { name: 'Send 2 to the kitchen' }).click();
  await expect(waiter.page.getByRole('region', { name: 'Rounds' }).getByText('French Fries')).toBeVisible({ timeout: 20_000 });
  await waiter.context.close();

  const kitchen = await device(browser, shared);
  const { page } = kitchen;
  await page.goto('/kitchen');
  const start = page.getByRole('button', { name: /^Start all \(2\)$/ });
  await expect(start).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);

  await dropConnection(kitchen);
  await expect(band(page)).toContainText('Offline');
  await start.click();
  await expect(page.getByText('Started · waiting')).toBeVisible();
  await page.getByRole('button', { name: /^All ready \(2\)$/ }).click();
  await expect(page.getByText('Ready · waiting')).toBeVisible();
  await expect(band(page)).toContainText('Offline: 2 actions waiting');

  // The tablet reloads during the outage: the board it kept, with its waiting taps on it.
  await reloadDuringOutage(kitchen, page.getByText('Ready · waiting'));
  await expect(band(page)).toContainText('2 actions waiting');
  expect(await count(shared, `SELECT count(*) AS n FROM public.order_items WHERE status <> 'pending'`)).toBe(0);

  await restoreConnection(kitchen);
  await expect(band(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByText('Ready · waiting')).toHaveCount(0);
  // The board the server now has: the ticket is up, ready to be served.
  await expect(page.getByRole('button', { name: 'Mark served' })).toBeVisible({ timeout: 20_000 });

  expect(await shared.rows(`SELECT status::text AS s FROM public.order_items ORDER BY 1`)).toEqual([{ s: 'ready' }, { s: 'ready' }]);
  // Two lines, each started once and made ready once: four moves, two keys.
  expect(await count(shared, `SELECT count(*) AS n FROM public.audit_log WHERE action = 'order_item.bumped'`)).toBe(4);
  expect(await count(shared, `SELECT count(*) AS n FROM public.idempotency_keys WHERE scope = 'offline_bump_items'`)).toBe(2);
  expect(kitchen.errors).toEqual([]);
  await kitchen.context.close();
});

test('till: a void, a discount and a cash payment taken offline are recorded once each; nothing is paid twice', async ({ browser, shared }) => {
  // Table 7 orders online: 2 burgers and 2 beers (44.00).
  const waiter = await device(browser, shared);
  await openPad(waiter.page, 7);
  for (const id of [ITEMS.burger, ITEMS.burger, ITEMS.beer, ITEMS.beer]) await padItem(waiter.page, id).click();
  await waiter.page.getByRole('button', { name: 'Send 4 to the kitchen' }).click();
  await expect(waiter.page.getByRole('region', { name: 'Rounds' }).getByText('Draught Beer')).toBeVisible({ timeout: 20_000 });
  await waiter.context.close();

  const till = await device(browser, shared);
  const { page } = till;
  await page.goto('/till');
  await page.locator('section[aria-label="Open tables"] li button').filter({ hasText: /^7/ }).first().click();
  await expect(page.getByText('To pay')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Table 7' })).toBeVisible();
  await page.waitForTimeout(500);

  await dropConnection(till);
  await expect(band(page)).toContainText('Offline');

  // Void the beers (the line, both of them), with a reason.
  await page.getByRole('button', { name: /Draught Beer/ }).first().click();
  await page.getByRole('button', { name: 'Void', exact: true }).click();
  await page.getByRole('button', { name: 'Mis-tap' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Void', exact: true }).click();
  await expect(page.locator('[data-till-waiting="line.void"]')).toBeVisible();

  // 2.00 off the table, with a reason.
  await page.getByRole('button', { name: 'Discount' }).click();
  const discount = page.getByRole('dialog');
  await discount.getByRole('button', { name: /^(KM|BAM)$/ }).click();
  await discount.getByPlaceholder('0.00').fill('2');
  await discount.getByRole('button', { name: 'Regular guest' }).click();
  await discount.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('[data-till-waiting="adjustment.apply"]')).toBeVisible();

  // The rest in cash: 44.00 − 8.00 − 2.00 = 34.00, the fiscal receipt as the venue issues it.
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page.locator('[data-pay-fiscal-offline]')).toBeVisible();
  await page.getByRole('button', { name: /^Save 34[.,]00\s.*cash · sent when back online$/ }).click();
  await expect(page.locator('[data-till-waiting="payment.record"]')).toBeVisible({ timeout: 10_000 });
  await expect(band(page)).toContainText('Offline: 3 actions waiting');
  // Nothing left to take on this till: it does not offer the same money twice.
  await expect(page.getByRole('button', { name: 'Pay', exact: true })).toHaveCount(0);

  await reloadDuringOutage(till, page.getByRole('button', { name: 'Open a table' }));
  await expect(band(page)).toContainText('3 actions waiting', { timeout: 30_000 });
  expect(await count(shared, `SELECT count(*) AS n FROM public.payments`)).toBe(0);

  await restoreConnection(till);
  await expect(band(page)).toHaveCount(0, { timeout: 30_000 });
  // The till shows what the server now has: paid, the table can be freed.
  const seven = page.locator('section[aria-label="Open tables"] li button').filter({ hasText: /^7/ }).first();
  await expect(seven).toContainText('Paid', { timeout: 20_000 });
  await seven.click();
  await expect(page.getByRole('button', { name: 'Free table' })).toBeEnabled({ timeout: 20_000 });
  await expect(page.locator('[data-till-waiting]')).toHaveCount(0);

  const view = (await shared.rows<{ due: string; paid: string; adj: string }>(`
    SELECT (public.till_check_totals(s.id)).due_minor AS due, (public.till_check_totals(s.id)).paid_minor AS paid,
           (SELECT coalesce(sum(amount_minor), 0) FROM public.check_adjustments a WHERE a.check_id = s.id AND a.voided_at IS NULL) AS adj
      FROM public.table_sessions s JOIN public.tables t ON t.id = s.table_id WHERE t.table_number = 7 AND s.is_active`))[0];
  expect({ due: Number(view.due), paid: Number(view.paid), adj: Number(view.adj) }).toEqual({ due: 0, paid: 3400, adj: 200 });
  expect(await count(shared, `SELECT count(*) AS n FROM public.payments`)).toBe(1);
  expect(await count(shared, `SELECT count(*) AS n FROM public.domain_events WHERE type = 'payment.recorded'`)).toBe(1);
  expect(await count(shared, `SELECT count(*) AS n FROM public.order_items WHERE voided_quantity = 2`)).toBe(1);
  expect(till.errors).toEqual([]);
  await till.context.close();
});

test('service worker: the waiter screen, the kitchen and the till open from the cache with no network at all', async ({ browser, shared, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright routes a service worker\'s own requests in Chromium only');
  const d = await device(browser, shared, { serviceWorkers: 'allow' });
  const { page } = d;
  await page.goto('/waiter');
  await expect(page.getByRole('button', { name: 'New order' })).toBeVisible({ timeout: 30_000 });
  // The worker has installed (the app is precached) and, from the next page on, answers for it.
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.ready).active), { timeout: 60_000 }).toBe(true);
  for (const path of ['/kitchen', '/till', '/waiter']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 30_000 });
  }
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 30_000 }).toBe(true);

  await dropConnection(d);
  if (process.env.I4_DEBUG) page.on('response', (r) => { if (/rest\/v1|auth\/v1/.test(r.url())) console.log('[resp]', r.status(), r.fromServiceWorker(), r.url().slice(0, 120)); });
  // Chromium keeps navigator.onLine true for a page its service worker answered: the screens say what
  // they found instead, as on café Wi-Fi with its internet down.
  for (const [path, seen] of [['/waiter', /^(Offline|No connection to the server)/], ['/kitchen', /^(Offline|No connection to the server)/], ['/till', /^(Offline|No connection to the server)/]] as const) {
    await page.goto(path);
    if (process.env.I4_DEBUG) console.log('[sw]', path, await page.evaluate(() => ({ online: navigator.onLine, controlled: !!navigator.serviceWorker.controller })));
    await expect(band(page)).toBeVisible({ timeout: 30_000 });
    await expect(band(page).locator('p').first()).toHaveText(seen);
  }
  // The till opened on what it kept: its tables, with the time of the last sync.
  await expect(band(page)).toContainText('Last sync');
  await d.context.close();
});
