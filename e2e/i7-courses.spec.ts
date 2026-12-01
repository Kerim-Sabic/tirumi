import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { sessionPayload } from '../src/demo/backend/auth';
import { WHATS_NEW_VERSION, whatsNewKey } from '../src/components/admin/nav/whats-new-version';
import { applyTicketCourse, readCourseBlock } from '../supabase/functions/_shared/ticket-course';
import { buildTicket, ticketToText, type TicketLine } from '../supabase/functions/_shared/ticket-layout';
import { FREE_TABLE, ITEMS, VENUE, sitDown, startSharedBackend, type SharedBackend } from './b-waiter-backend';

/**
 * Courses, hold and fire (supabase/migrations/20261229000100_courses.sql), end to end on one real database
 * (e2e/b-waiter-backend.ts: every migration applied to PGlite, no stubs): the waiter moves a dish to the mains on
 * the pad and sends the round; the kitchen sees the mains under "Wait" and can only start the starter; the guest's
 * tab says the mains come after the starters; the waiter fires the mains (once, written as 'course.fired'); the
 * kitchen gets them; the manager edits the courses; and with the switch off nothing of it shows.
 *
 * With I7_SHOTS=<folder>, the screens are saved there (the report's screenshots at 390 and 1280).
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

const FOOD = 'aaaaaaaa-0000-4000-8000-000000000001';
const MANAGER = { id: '33333333-3333-4333-8333-333333333333', email: 'manager@zelenabasta.example' };
const SHOTS = process.env.I7_SHOTS;

async function shot(page: Page, name: string, opts: { fullPage?: boolean } = {}) {
  if (!SHOTS) return;
  const width = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: opts.fullPage });
}

/** The ticket's lines as paper: bands white on black, big lines big (what the thermal printer prints). */
const paperHtml = (lines: TicketLine[]) => {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const row = (l: TicketLine) => `<div style="white-space:pre;${l.bold ? 'font-weight:700;' : ''}${l.invert ? 'background:#111;color:#fff;' : ''}${
    l.size === 2 ? 'font-size:28px;line-height:34px;' : l.tall ? 'font-size:19px;line-height:26px;' : ''}">${esc(l.text) || '&nbsp;'}</div>`;
  return `<body style="margin:0;background:#e9e6df;display:flex;justify-content:center;align-items:flex-start;padding:20px">
    <div id="paper" style="background:#fff;padding:16px 14px;font:13px/19px ui-monospace,Menlo,Consolas,monospace;box-shadow:0 2px 10px rgba(0,0,0,.15)">
    ${lines.map(row).join('')}</div></body>`;
};

/** One more device of this project's kind, signed in as `who` (or a guest's phone). */
async function device(browser: Browser, shared: SharedBackend, who: 'waiter' | 'manager' | 'guest'): Promise<{ context: BrowserContext; page: Page; errors: string[] }> {
  const use = test.info().project.use;
  const context = await browser.newContext({
    viewport: use.viewport, userAgent: use.userAgent, deviceScaleFactor: use.deviceScaleFactor,
    isMobile: use.isMobile, hasTouch: use.hasTouch, baseURL: use.baseURL, serviceWorkers: 'block',
  });
  await shared.attach(context);
  if (who === 'waiter') await shared.signInWaiter(context);
  if (who === 'manager') {
    const session = sessionPayload({ id: MANAGER.id, email: MANAGER.email, created_at: '2026-01-05T09:00:00.000Z', raw_user_meta_data: {} });
    await context.addInitScript((value) => localStorage.setItem('sb-e2e-auth-token', value), JSON.stringify(session));
    // The admin's "What's new" walkthrough has been seen on this device (as in e2e/staff-fixtures.ts).
    await context.addInitScript(([key, version]) => localStorage.setItem(key, version), [whatsNewKey(MANAGER.id), WHATS_NEW_VERSION]);
  }
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return { context, page, errors };
}

const padItem = (page: Page, id: string) => page.locator(`[data-pad-item="${id}"]`).first();

async function waiterToPad(page: Page, table: number) {
  await page.goto('/waiter');
  await page.getByRole('button', { name: 'New order' }).click();
  await page.getByRole('button', { name: new RegExp(`^Table ${table},`) }).click();
  await expect(page).toHaveURL(/\/waiter\/table\/[0-9a-f-]+\/order$/);
  await expect(page.locator('[data-pad-item]').first()).toBeVisible();
}

const lines = (shared: SharedBackend) => shared.rows<{ name: string; course: number | null; held: boolean | null; status: string }>(
  `SELECT mi.name, oi.course, oi.course_held AS held, oi.status::text AS status FROM public.order_items oi
     JOIN public.menu_items mi ON mi.id = oi.menu_item_id ORDER BY mi.name`);

async function switchOn(shared: SharedBackend) {
  await shared.db.exec(`
    INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'courses', true);
    UPDATE public.categories SET course = 2 WHERE id = '${FOOD}';
  `);
}

test('the waiter moves the burger to the mains; the kitchen waits for it; the guest is told; one tap fires it', async ({ browser, shared }) => {
  await switchOn(shared);
  const waiter = await device(browser, shared, 'waiter');

  // The round: fries and a burger (both Starters on this menu) and a cola. The burger goes as a main.
  await waiterToPad(waiter.page, FREE_TABLE.number);
  await padItem(waiter.page, ITEMS.fries).click();
  await padItem(waiter.page, ITEMS.burger).click();
  await padItem(waiter.page, ITEMS.cola).click();
  await waiter.page.getByRole('button', { name: /^This round: 3 for/ }).click();
  const sheet = waiter.page.getByRole('dialog');
  const burgerCourse = sheet.getByRole('combobox', { name: 'Course for Garden Burger' });
  await expect(burgerCourse).toHaveValue('2');
  await expect(sheet.getByRole('combobox', { name: 'Course for Coca-Cola' })).toHaveValue('1');
  await burgerCourse.selectOption('3');
  await expect(burgerCourse).toHaveValue('3');
  const box = await burgerCourse.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
  await shot(waiter.page, 'waiter-order-courses');
  await sheet.getByRole('button', { name: /^Send 3 ·/ }).click();
  await expect(waiter.page).toHaveURL(/\/waiter\/table\/[0-9a-f-]+$/);
  expect((await lines(shared)).map((l) => [l.name, l.course, l.held])).toEqual([
    ['Coca-Cola', 1, false], ['French Fries', 2, false], ['Garden Burger', 3, true],
  ]);

  // The waiter's table: "Fire mains".
  const fire = waiter.page.getByRole('button', { name: /^Fire mains for this table: 1 waiting/ });
  await expect(fire).toBeVisible({ timeout: 20_000 });
  expect((await fire.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await shot(waiter.page, 'waiter-fire-button');

  // The kitchen: the burger under "Wait", only the fries to start.
  const kitchen = await device(browser, shared, 'waiter');
  await kitchen.page.goto('/kitchen');
  const wait = kitchen.page.getByRole('region', { name: 'Mains: waiting, not fired yet' });
  await expect(wait).toBeVisible({ timeout: 30_000 });
  await expect(wait).toContainText('Garden Burger');
  await expect(kitchen.page.getByRole('button', { name: 'Mark Garden Burger as preparing' })).toHaveCount(0);
  await expect(kitchen.page.getByRole('button', { name: /^Start all \(2\)$/ })).toBeVisible();
  await shot(kitchen.page, 'kitchen-held-course');
  await kitchen.page.getByRole('button', { name: /^Start all \(2\)$/ }).click();
  await expect.poll(async () => (await lines(shared)).map((l) => [l.name, l.status])).toEqual([
    ['Coca-Cola', 'preparing'], ['French Fries', 'preparing'], ['Garden Burger', 'pending'],
  ]);

  // The guest at the table: the mains come after the starters.
  const guest = await device(browser, shared, 'guest');
  await sitDown(guest.page, 'Lejla', FREE_TABLE);
  await guest.page.goto(`/tab?table=${FREE_TABLE.number}`);
  const notice = guest.page.getByText('Mains: sent to the kitchen after your starters');
  await expect(notice).toBeVisible({ timeout: 20_000 });
  await notice.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shot(guest.page, 'guest-tab-held');

  // One tap fires the mains; a second tap has nothing left to fire.
  await fire.click();
  await expect(waiter.page.getByText('Mains sent to the kitchen')).toBeVisible();
  await expect(fire).toHaveCount(0, { timeout: 20_000 });
  expect((await lines(shared)).find((l) => l.name === 'Garden Burger')!.held).toBe(false);
  const events = await shared.rows<{ payload: { course: number; how: string } }>(`SELECT payload FROM public.domain_events WHERE type = 'course.fired'`);
  expect(events.map((e) => [e.payload.course, e.payload.how])).toEqual([[3, 'waiter']]);

  // The kitchen gets the burger; the guest's tab no longer says it waits.
  await kitchen.page.reload();
  await expect(kitchen.page.getByRole('button', { name: 'Mark Garden Burger as preparing' })).toBeVisible({ timeout: 30_000 });
  await expect(kitchen.page.getByRole('region', { name: 'Mains: waiting, not fired yet' })).toHaveCount(0);
  await guest.page.reload();
  await expect(guest.page.getByText('Draught Beer').or(guest.page.getByText('Garden Burger')).first()).toBeVisible({ timeout: 20_000 });
  await expect(guest.page.getByText('Mains: sent to the kitchen after your starters')).toHaveCount(0);

  // The kitchen ticket: the fired course's paper, as both printers render it from the claimed ticket.
  const [ticket] = await shared.rows<{ payload: unknown; order_id: string }>(`SELECT payload, order_id FROM public.order_ticket_events WHERE ticket_type = 'kitchen'`);
  const items = await shared.rows<{ id: string; name: string; quantity: number; station: string; notes: string | null }>(
    `SELECT oi.id, mi.name, oi.quantity, oi.station, oi.notes FROM public.order_items oi JOIN public.menu_items mi ON mi.id = oi.menu_item_id WHERE oi.order_id = $1`, [ticket.order_id]);
  const block = readCourseBlock(ticket.payload);
  expect(block?.names).toEqual(['Starters', 'Mains']);
  const paper = applyTicketCourse({
    id: ticket.order_id, order_code: '001', table_number: FREE_TABLE.number, created_at: new Date().toISOString(), guest_name: null,
    section_name: null, waiter_name: 'Amra', notes: null,
    items: items.map((i) => ({ id: i.id, quantity: i.quantity, menu_item_name: i.name, station: i.station, notes: i.notes })),
  }, readCourseBlock({ course: { ...block, lines: block!.lines.filter((id) => items.find((i) => i.id === id)?.name === 'Garden Burger'), names: ['Mains'] } }));
  const ticketLines = buildTicket(paper, { station: 'kitchen', header: 'Zelena Bašta', paperWidth: 58 });
  const text = ticketToText(ticketLines);
  expect(text).toContain('MAINS');
  expect(text).toContain('1 x Garden Burger');
  expect(text).not.toContain('French Fries');
  if (SHOTS) {
    // On a page of its own: swapping the guest's page would cancel its requests, which WebKit reports as errors.
    const preview = await guest.context.newPage();
    await preview.setContent(paperHtml(ticketLines));
    const width = preview.viewportSize()?.width ?? 0;
    await preview.locator('#paper').screenshot({ path: `${SHOTS}/ticket-fired-course-${width}.png` });
  }

  expect([...waiter.errors, ...kitchen.errors, ...guest.errors]).toEqual([]);
  await Promise.all([waiter.context.close(), kitchen.context.close(), guest.context.close()]);
});

test('the manager names the courses and gives a category its course', async ({ browser, shared }) => {
  await switchOn(shared);
  await shared.db.exec(`
    INSERT INTO auth.users(id, email, demo_password) VALUES ('${MANAGER.id}', '${MANAGER.email}', 'e2e-manager-pass');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES ('${MANAGER.id}', 'admin', '${VENUE}');
  `);
  const manager = await device(browser, shared, 'manager');
  await manager.page.goto('/admin/courses');
  await expect(manager.page.getByRole('heading', { name: 'Courses', level: 1 })).toBeVisible({ timeout: 30_000 });
  const second = manager.page.getByRole('textbox', { name: 'Course 2 name' });
  await expect(second).toHaveValue('Starters');
  await shot(manager.page, 'admin-courses', { fullPage: true });
  await second.fill('Small plates');
  await manager.page.getByTestId('courses-save').click();
  await expect(manager.page.getByText('Courses saved')).toBeVisible();
  expect(await shared.rows(`SELECT course, name FROM public.venue_courses ORDER BY course`)).toEqual([
    { course: 1, name: 'Drinks' }, { course: 2, name: 'Small plates' }, { course: 3, name: 'Mains' }, { course: 4, name: 'Desserts' },
  ]);
  await manager.page.getByTestId(`category-course-${FOOD}`).selectOption('3');
  await expect.poll(async () => (await shared.rows<{ course: number }>(`SELECT course FROM public.categories WHERE id = $1`, [FOOD]))[0].course).toBe(3);
  expect(await manager.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  expect(manager.errors).toEqual([]);
  await manager.context.close();
});

test('switched off: no course on the pad, no Fire button, the order as before', async ({ browser, shared }) => {
  const waiter = await device(browser, shared, 'waiter');
  await waiterToPad(waiter.page, FREE_TABLE.number);
  await padItem(waiter.page, ITEMS.fries).click();
  await padItem(waiter.page, ITEMS.burger).click();
  await waiter.page.getByRole('button', { name: /^This round: 2 for/ }).click();
  const sheet = waiter.page.getByRole('dialog');
  await expect(sheet.getByText('French Fries')).toBeVisible();
  await expect(sheet.locator('[data-course-chip]')).toHaveCount(0);
  await sheet.getByRole('button', { name: /^Send 2 ·/ }).click();
  await expect(waiter.page).toHaveURL(/\/waiter\/table\/[0-9a-f-]+$/);
  await expect(waiter.page.getByRole('button', { name: /Pay or split/ })).toBeVisible({ timeout: 20_000 });
  await expect(waiter.page.getByRole('button', { name: /^Fire / })).toHaveCount(0);
  expect((await lines(shared)).map((l) => [l.name, l.course, l.held])).toEqual([['French Fries', null, null], ['Garden Burger', null, null]]);
  expect(waiter.errors).toEqual([]);
  await waiter.context.close();
});
