import type { Page, Route } from '@playwright/test';
import { test as guest, expect } from './fixtures';
import { test as staff, anOrder } from './staff-fixtures';

/**
 * Take-away and pickup (supabase/migrations/20261223000100_pickup.sql):
 * a guest with no table orders from /pickup, picks a time, gives a name and a
 * phone number, and follows the order on its status page; a full time is
 * refused by the server and said in words; the counter list marks ready, takes
 * the pause; the admin sets capacity; the kitchen shows PICKUP with the name
 * and time. Every Supabase call is intercepted, as in the other specs.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const VENUE_ID = 'a5000000-0000-4000-8000-000000000001';
const at = (minutes: number) => new Date(Math.ceil(Date.now() / 900_000) * 900_000 + minutes * 60_000).toISOString();

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

const pickupState = (over: Record<string, unknown> = {}) => ({
  enabled: true, venue_id: VENUE_ID, venue_name: 'Zelena Bašta', now: new Date().toISOString(), time_zone: 'Europe/Sarajevo',
  paused_until: null, slot_minutes: 15, lead_minutes: 15, require_phone: true,
  asap: { available: true, ready_by: at(15) },
  slots: [0, 15, 30, 45, 60, 75, 90, 105].map((m, i) => ({ start: at(m + 15), end: at(m + 30), available: i !== 2, full: i === 2 })),
  currency: 'BAM', ordering_enabled: true, ...over,
});

const view = (over: Record<string, unknown> = {}) => ({
  pickup_id: 'pickup-1', status_token: 'tok-0123456789abcdef01234567', pickup_number: '047', status: 'received', scheduled: true, asap: false,
  pickup_at: at(30), slot_start: at(30), slot_end: at(45), guest_name: 'Amra', venue_name: 'Zelena Bašta',
  lines: [{ name: 'Garden Burger', name_bs: 'Garden Burger', name_ar: 'برغر الحديقة', quantity: 1, modifiers: [], notes: null, line_total_minor: 1800 }],
  total_minor: 1800, currency: 'BAM', paid: false, created_at: new Date().toISOString(), ready_at: null, collected_at: null, ...over,
});

interface GuestServer { state: Record<string, unknown>; placed: Record<string, unknown>[]; refuse: string | null; status: Record<string, unknown> }

async function installGuestPickup(page: Page, server: GuestServer) {
  await page.route('**/rest/v1/rpc/guest_get_pickup', (route) => json(route, server.state));
  await page.route('**/rest/v1/rpc/guest_place_pickup_order', (route) => {
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    server.placed.push(body);
    if (server.refuse) {
      const message = server.refuse;
      server.refuse = null;
      return json(route, { code: '23514', message, details: '12:45', hint: null }, 400);
    }
    return json(route, view({ pickup_at: body._pickup_at ?? at(15), asap: body._pickup_at == null }));
  });
  await page.route('**/rest/v1/rpc/guest_pickup_status', (route) => json(route, server.status));
}

async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

async function addBurger(page: Page) {
  await page.goto('/pickup');
  await expect(page.getByTestId('pickup-banner')).toContainText('Ready in about');
  await page.getByTestId('pickup-dish').filter({ hasText: 'Garden Burger' }).click();
  await page.getByRole('button', { name: /Add to order/ }).first().click();
  await expect(page.getByTestId('pickup-view-order')).toContainText('1');
}

/** The restaurant's date today and tomorrow ("2026-12-04"), and a time `m` minutes past this quarter hour tomorrow. */
const localDay = (offset: number) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Sarajevo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
};
const tomorrowAt = (m: number) => new Date(Math.ceil(Date.now() / 900_000) * 900_000 + 24 * 3_600_000 + m * 60_000).toISOString();

guest.describe('take-away: the guest', () => {
  guest('orders ahead: the day chips switch the times, and the slot of the day picked is what is sent', async ({ page }) => {
    const tomorrowSlots = [0, 15, 30].map((m) => ({ start: tomorrowAt(m), end: tomorrowAt(m + 15), available: true, full: false }));
    const server: GuestServer = {
      state: pickupState({ today: localDay(0), max_days_ahead: 3, days: [{ date: localDay(1), slots: tomorrowSlots }] }),
      placed: [], refuse: null, status: view({ pickup_at: tomorrowSlots[1].start, slot_start: tomorrowSlots[1].start, slot_end: tomorrowSlots[1].end }),
    };
    await installGuestPickup(page, server);
    await addBurger(page);
    await page.getByTestId('pickup-view-order').click();

    const chips = page.getByTestId('pickup-days');
    await expect(chips.getByRole('radio')).toHaveCount(2);
    await expect(chips.getByRole('radio').nth(0)).toHaveText('Today');
    await expect(chips.getByRole('radio').nth(1)).toHaveText('Tomorrow');
    await noSidewaysScroll(page);
    // Today's times first; tomorrow's replace them.
    await expect(page.getByTestId('pickup-slots').getByRole('radio')).toHaveCount(8);
    await chips.getByRole('radio', { name: 'Tomorrow' }).click();
    await expect(chips.getByRole('radio', { name: 'Tomorrow' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('pickup-slots').getByRole('radio')).toHaveCount(3);
    await page.getByTestId('pickup-slots').getByRole('radio').nth(1).click();
    await page.getByTestId('pickup-name').fill('Amra');
    await page.getByTestId('pickup-phone').fill('061 234 567');
    await page.getByTestId('pickup-confirm').click();

    await expect(page.getByTestId('pickup-status')).toBeVisible();
    expect(server.placed).toHaveLength(1);
    expect(server.placed[0]._pickup_at).toBe(tomorrowSlots[1].start);
    await expect(page.getByText(/We start it in time for Tomorrow \d\d:\d\d/)).toBeVisible();
    await noSidewaysScroll(page);
  });

  guest('orders for a time, then follows the order to "ready"', async ({ page }) => {
    const server: GuestServer = { state: pickupState(), placed: [], refuse: null, status: view() };
    await installGuestPickup(page, server);
    await addBurger(page);
    await noSidewaysScroll(page);
    await page.getByTestId('pickup-view-order').click();

    await expect(page.getByTestId('pickup-checkout')).toBeVisible();
    // A full time is shown, and cannot be picked.
    const slots = page.getByTestId('pickup-slots').getByRole('radio');
    await expect(slots.nth(2)).toBeDisabled();
    await expect(slots.nth(2)).toContainText('Full');
    await page.getByTestId('pickup-confirm').click();
    await expect(page.getByText('Choose when you will collect it.')).toBeVisible();
    expect(server.placed).toHaveLength(0);

    await slots.nth(1).click();
    await page.getByTestId('pickup-name').fill('Amra');
    await page.getByTestId('pickup-phone').fill('061 234 567');
    await expect(page.getByText('Pay when you collect')).toBeVisible();
    await noSidewaysScroll(page);
    await page.getByTestId('pickup-confirm').click();

    await expect(page.getByTestId('pickup-status')).toBeVisible();
    expect(server.placed).toHaveLength(1);
    const sent = server.placed[0];
    expect(sent._pickup_at).toBe((server.state.slots as { start: string }[])[1].start);
    expect(sent._guest_name).toBe('Amra');
    expect(sent._phone).toBe('061234567');
    expect(String(sent._client_order_id)).toMatch(UUID);
    expect(sent._items).toEqual([expect.objectContaining({ menu_item_id: 'item-burger', quantity: 1 })]);
    await expect(page.getByTestId('pickup-number')).toHaveText('047');
    await expect(page.getByText(/We start it in time for/)).toBeVisible();

    // The kitchen marks it ready: the page says so (here at its next read).
    server.status = view({ status: 'ready', scheduled: false });
    await page.reload();
    await expect(page.getByTestId('pickup-status')).toHaveAttribute('data-status', 'ready');
    await expect(page.getByText('Ready! Come to the counter')).toBeVisible();
    await noSidewaysScroll(page);
  });

  guest('a time that filled up meanwhile is refused by the server, said in words, and the cart stays', async ({ page }) => {
    const server: GuestServer = { state: pickupState(), placed: [], refuse: 'Pickup slot full', status: view() };
    await installGuestPickup(page, server);
    await addBurger(page);
    await page.getByTestId('pickup-view-order').click();
    await page.getByTestId('pickup-asap').click();
    await page.getByTestId('pickup-name').fill('Amra');
    await page.getByTestId('pickup-phone').fill('+387 61 234 567');
    await page.getByTestId('pickup-confirm').click();
    await expect(page.getByTestId('pickup-error')).toContainText('12:45 just filled up. Pick another time.');
    await expect(page.getByTestId('pickup-checkout').getByText('Garden Burger')).toBeVisible();
    // Send again with the same checkout key.
    await page.getByTestId('pickup-asap').click();
    await page.getByTestId('pickup-confirm').click();
    await expect(page.getByTestId('pickup-status')).toBeVisible();
    expect(server.placed).toHaveLength(2);
    expect(server.placed[1]._client_order_id).toBe(server.placed[0]._client_order_id);
  });

  guest('when take-away is paused or off, the menu says so and offers nothing to add', async ({ page }) => {
    const server: GuestServer = { state: pickupState({ paused_until: at(30), asap: { available: false, ready_by: at(15) } }), placed: [], refuse: null, status: view() };
    await installGuestPickup(page, server);
    await page.goto('/pickup');
    await expect(page.getByTestId('pickup-banner')).toContainText('Not taking take-away orders until');
    await page.getByTestId('pickup-dish').first().click();
    await expect(page.getByRole('button', { name: /Add to order/ })).toHaveCount(0);

    server.state = pickupState({ enabled: false, slots: [] });
    await page.goto('/pickup');
    await expect(page.getByTestId('pickup-banner')).toContainText('does not take take-away orders');
  });

  guest('the menu of a visitor with no table offers take-away', async ({ page }) => {
    await installGuestPickup(page, { state: pickupState(), placed: [], refuse: null, status: view() });
    await page.addInitScript(() => localStorage.clear());
    await page.goto('/menu');
    await page.getByTestId('pickup-entry').click();
    await expect(page).toHaveURL(/\/pickup$/);
    await expect(page.getByTestId('pickup-menu')).toBeVisible();
  });
});

// ------------------------------------------------------------- staff

const staffOrder = (over: Record<string, unknown> = {}) => ({
  ...view(), order_id: 'order-p1', check_id: 'check-p1', order_status: 'pending', fire_at: at(20),
  guest_phone: '+38761234567', item_count: 1, due_minor: 1800, ...over,
});

interface StaffServer { board: Record<string, unknown>; calls: { fn: string; body: Record<string, unknown> }[]; admin: Record<string, unknown> }

async function installStaffPickup(page: Page, server: StaffServer) {
  await page.route('**/rest/v1/rpc/staff_pickup_board', (route) => json(route, server.board));
  for (const fn of ['staff_pickup_ready', 'staff_pickup_collect', 'staff_pause_pickup', 'staff_pickup_cancel', 'admin_save_pickup']) {
    await page.route(`**/rest/v1/rpc/${fn}`, (route) => {
      const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
      server.calls.push({ fn, body });
      if (fn === 'staff_pause_pickup') {
        server.board = { ...server.board, paused_until: body._minutes ? at(30) : null };
        return json(route, { paused_until: body._minutes ? at(30) : null });
      }
      if (fn === 'admin_save_pickup') {
        server.admin = { ...server.admin, settings: { ...(server.admin.settings as object), ...(body._settings as object) }, hours: body._hours };
        return json(route, server.admin);
      }
      return json(route, staffOrder({ status: fn === 'staff_pickup_ready' ? 'ready' : 'collected' }));
    });
  }
  await page.route('**/rest/v1/rpc/admin_get_pickup', (route) => json(route, server.admin));
  await page.route('**/rest/v1/rpc/admin_get_features', (route) => json(route, { venue_id: VENUE_ID, jurisdiction: 'ba-fbih', features: [] }));
  await page.route('**/rest/v1/pickup_orders**', (route) => json(route, [{ order_id: 'order-pickup', guest_name: 'Amra', pickup_at: at(30), asap: false }]));
}

const board = (orders: Record<string, unknown>[]) => ({ enabled: true, venue_id: VENUE_ID, now: new Date().toISOString(), paused_until: null, orders });
const adminState = () => ({
  enabled: true, venue_slug: 'zelena-basta', now: new Date().toISOString(),
  settings: { slot_minutes: 15, max_orders_per_slot: 6, max_items_per_slot: null, lead_minutes: 15, prep_minutes: 10, require_phone: true, paused_until: null, updated_at: null },
  hours: [1, 2, 3, 4, 5, 6, 7].map((d) => ({ day_of_week: d, opens_at: '07:00', closes_at: '22:00' })),
  today: [0, 15, 30, 45].map((m, i) => ({ start: at(m), end: at(m + 15), orders: i, items: i * 2, full: i === 3 })),
});

staff.describe('take-away: the counter, the admin, the kitchen', () => {
  staff('the counter list puts ready orders first, marks one ready, and pauses take-away', async ({ page }) => {
    const server: StaffServer = {
      board: board([
        staffOrder({ pickup_id: 'p-ready', pickup_number: '051', guest_name: 'Selma', status: 'ready', scheduled: false, due_minor: 0, paid: true }),
        staffOrder({ pickup_id: 'p-now', pickup_number: '052', guest_name: 'Emir', status: 'preparing', scheduled: false, asap: true }),
        staffOrder({ pickup_id: 'p-later', pickup_number: '053', guest_name: 'Haris', status: 'received', scheduled: true }),
      ]),
      calls: [], admin: adminState(),
    };
    await installStaffPickup(page, server);
    await page.goto('/waiter/pickup');
    await expect(page.getByTestId('pickup-section-ready').getByTestId('pickup-order')).toHaveAttribute('data-pickup-number', '051');
    await expect(page.getByTestId('pickup-section-later')).toContainText('Haris');
    await expect(page.getByTestId('pickup-section-later')).toContainText('kitchen gets it at');
    // The paid, ready order is handed over with one tap.
    await page.getByTestId('pickup-section-ready').getByRole('button', { name: 'Collected' }).click();
    await expect.poll(() => server.calls.map((c) => c.fn)).toContain('staff_pickup_collect');

    await page.getByTestId('pickup-section-now').getByRole('button', { name: 'Ready' }).click();
    await expect.poll(() => server.calls.filter((c) => c.fn === 'staff_pickup_ready').length).toBe(1);
    const ready = server.calls.find((c) => c.fn === 'staff_pickup_ready')!;
    expect(ready.body._pickup_id).toBe('p-now');
    expect(String(ready.body._idempotency_key)).toMatch(UUID);

    await page.getByRole('button', { name: '30 min' }).click();
    await expect.poll(() => server.calls.find((c) => c.fn === 'staff_pause_pickup')?.body._minutes).toBe(30);
    await expect(page.getByText(/Paused until/)).toBeVisible();
    await noSidewaysScroll(page);
  });

  staff('the admin sets the orders per slot and saves settings and hours in one call', async ({ page }) => {
    const server: StaffServer = { board: board([]), calls: [], admin: adminState() };
    await installStaffPickup(page, server);
    await page.goto('/admin/pickup');
    await expect(page.getByTestId('pickup-admin')).toBeVisible();
    await expect(page.getByTestId('pickup-today').getByText('Full')).toBeVisible();
    await page.getByTestId('pickup-max-orders').fill('4');
    await page.getByTestId('pickup-save').click();
    await expect.poll(() => server.calls.filter((c) => c.fn === 'admin_save_pickup').length).toBe(1);
    const saved = server.calls.find((c) => c.fn === 'admin_save_pickup')!.body;
    expect(saved._settings).toMatchObject({ max_orders_per_slot: 4, slot_minutes: 15 });
    expect((saved._hours as unknown[]).length).toBe(7);
    expect(String(saved._idempotency_key)).toMatch(UUID);
    await noSidewaysScroll(page);
  });

  staff('the admin chooses how far ahead guests can order, and it is saved with the rest', async ({ page }) => {
    const server: StaffServer = { board: board([]), calls: [], admin: adminState() };
    await installStaffPickup(page, server);
    await page.goto('/admin/pickup');
    await expect(page.getByTestId('pickup-ahead')).toHaveValue('0');
    await page.getByTestId('pickup-ahead').selectOption('3');
    await page.getByTestId('pickup-save').click();
    await expect.poll(() => server.calls.filter((c) => c.fn === 'admin_save_pickup').length).toBe(1);
    expect(server.calls.find((c) => c.fn === 'admin_save_pickup')!.body._settings).toMatchObject({ max_days_ahead: 3 });
    await expect(page.getByTestId('pickup-ahead')).toHaveValue('3');
  });

  staff('the counter list says which day an order placed ahead is for', async ({ page }) => {
    const tomorrow = tomorrowAt(0);
    const server: StaffServer = {
      board: board([staffOrder({ pickup_id: 'p-later', pickup_number: '061', guest_name: 'Haris', status: 'received', scheduled: true, pickup_at: tomorrow, fire_at: tomorrowAt(-10) })]),
      calls: [], admin: adminState(),
    };
    await installStaffPickup(page, server);
    await page.goto('/waiter/pickup');
    await expect(page.getByTestId('pickup-section-later')).toContainText(/For Tomorrow \d\d:\d\d/);
    await expect(page.getByTestId('pickup-section-later')).toContainText(/kitchen gets it at Tomorrow \d\d:\d\d/);
  });

  staff('the kitchen shows a take-away order as PICKUP with the guest\'s name and time', async ({ page, staff: state }) => {
    const server: StaffServer = { board: board([]), calls: [], admin: adminState() };
    state.orders = [
      anOrder(),
      anOrder({
        id: 'order-pickup', order_code: '052', guest_name: 'Amra', table_session_id: 'session-pickup',
        table_sessions: { tables: { table_number: 0, section_id: null, sections: null } },
      }),
    ];
    await installStaffPickup(page, server);
    await page.goto('/kitchen');
    const label = page.getByTestId('kitchen-pickup');
    await expect(label).toContainText('Pickup');
    await expect(label).toContainText('Amra');
    await expect(page.getByText('Table 7').first()).toBeVisible();
    await expect(page.getByText('Table 0')).toHaveCount(0);
  });
});

// ------------------------------------------------------------- screenshots
// PICKUP_SHOTS=<folder> npx playwright test e2e/i3-pickup --project=desktop -g "shots"
// writes the review pictures at 390x844 and 1440x900. Skipped otherwise.

const SHOTS = process.env.PICKUP_SHOTS;
const SIZES = [{ w: 390, h: 844 }, { w: 1440, h: 900 }] as const;

guest.describe('shots: guest', () => {
  guest.skip(!SHOTS, 'only when PICKUP_SHOTS names a folder');
  for (const size of SIZES) {
    guest(`shots ${size.w}`, async ({ page }) => {
      await page.setViewportSize({ width: size.w, height: size.h });
      const tomorrowSlots = [0, 15, 30, 45, 60, 75].map((m, i) => ({ start: tomorrowAt(m), end: tomorrowAt(m + 15), available: i !== 3, full: i === 3 }));
      const server: GuestServer = {
        state: pickupState({ today: localDay(0), max_days_ahead: 3, days: [{ date: localDay(1), slots: tomorrowSlots }, { date: localDay(2), slots: tomorrowSlots }] }),
        placed: [], refuse: null, status: view({ status: 'ready', scheduled: false }),
      };
      await installGuestPickup(page, server);
      await addBurger(page);
      await page.screenshot({ path: `${SHOTS}/guest-takeaway-menu-${size.w}.png` });
      await page.getByTestId('pickup-view-order').click();
      await page.getByTestId('pickup-days').getByRole('radio').nth(1).click();
      await page.getByTestId('pickup-slots').getByRole('radio').nth(1).click();
      await page.getByTestId('pickup-slots').scrollIntoViewIfNeeded();
      await page.waitForTimeout(400); // the chips' colour transition ends
      await page.screenshot({ path: `${SHOTS}/guest-slot-picker-${size.w}.png` });
      await page.getByTestId('pickup-name').fill('Amra');
      await page.getByTestId('pickup-phone').fill('061 234 567');
      await page.getByTestId('pickup-phone').blur();
      await page.getByText('Pay when you collect').scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/guest-confirm-${size.w}.png` });
      await page.getByTestId('pickup-confirm').click();
      await expect(page.getByTestId('pickup-status')).toHaveAttribute('data-status', 'ready');
      await page.waitForTimeout(800); // the dish sheet's "Added" notice, dismissed on sending, finishes leaving
      await page.screenshot({ path: `${SHOTS}/guest-status-ready-${size.w}.png`, fullPage: true });
    });
  }
});

staff.describe('shots: staff', () => {
  staff.skip(!SHOTS, 'only when PICKUP_SHOTS names a folder');
  for (const size of SIZES) {
    staff(`shots ${size.w}`, async ({ page, staff: state }) => {
      await page.setViewportSize({ width: size.w, height: size.h });
      const server: StaffServer = {
        board: board([
          staffOrder({ pickup_id: 'p-ready', pickup_number: '051', guest_name: 'Selma', status: 'ready', scheduled: false, due_minor: 0, paid: true, asap: true }),
          staffOrder({ pickup_id: 'p-now', pickup_number: '052', guest_name: 'Emir', status: 'preparing', scheduled: false }),
          staffOrder({ pickup_id: 'p-later', pickup_number: '053', guest_name: 'Haris', status: 'received', scheduled: true, pickup_at: at(60) }),
          staffOrder({ pickup_id: 'p-tomorrow', pickup_number: '054', guest_name: 'Dino', status: 'received', scheduled: true, pickup_at: tomorrowAt(0), fire_at: tomorrowAt(-10) }),
        ]),
        calls: [], admin: { ...adminState(), settings: { ...adminState().settings, max_days_ahead: 3 } },
      };
      await installStaffPickup(page, server);
      await page.goto('/admin/pickup');
      await expect(page.getByTestId('pickup-admin')).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/admin-pickup-settings-${size.w}.png`, fullPage: true });
      await page.goto('/waiter/pickup');
      await expect(page.getByTestId('pickup-section-ready')).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/counter-list-${size.w}.png`, fullPage: true });
      state.orders = [
        anOrder(),
        anOrder({
          id: 'order-pickup', order_code: '052', guest_name: 'Amra', table_session_id: 'session-pickup',
          table_sessions: { tables: { table_number: 0, section_id: null, sections: null } },
        }),
      ];
      await page.goto('/kitchen');
      await expect(page.getByTestId('kitchen-pickup')).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/kitchen-with-pickup-${size.w}.png` });
    });
  }
});
