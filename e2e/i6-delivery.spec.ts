import type { Page, Route } from '@playwright/test';
import { test, expect, anOrder } from './staff-fixtures';
import { CHANNELS, installReportStubs, reportsServer } from './i3-reports-fixtures';

/**
 * Delivery orders (supabase/migrations/20261228000100_delivery_intake.sql), phase A: orders from Wolt, Glovo, Korpa and
 * the phone on the one kitchen screen. The counter list groups them by channel with what needs a person first; "Got it"
 * stops an alarm and leaves the order alone; a platform dish is matched to a dish by a person, never by name; the kitchen
 * card shows WOLT #4F2A and the name, never "Table 0"; the alarm sits above the kitchen; the reports have a delivery
 * channel and "owed by platforms (not collected)". Nothing here pays or receipts anything. Every Supabase call is
 * intercepted, as in the other specs.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const VENUE_ID = 'a5000000-0000-4000-8000-000000000001';
const at = (minutes: number) => new Date(Math.ceil(Date.now() / 900_000) * 900_000 + minutes * 60_000).toISOString();

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

const row = (over: Record<string, unknown> = {}) => ({
  id: 'e-1', channel: 'wolt', external_order_id: 'w-1', display_code: '4F2A', state: 'ordered_in_kitchen', attention_reason: null, attention_detail: null,
  attention_since: null, acknowledged_at: null, order_type: 'instant', pickup_eta: at(30), fire_at: null, order_id: 'order-wolt', check_id: 'check-wolt',
  order_code: '052', order_status: 'pending', own_delivery: false, guest_name: 'Frank L', guest_phone: null, delivery_address: null, currency: 'BAM',
  items_minor: 3700, merchant_discount_minor: 300, owed_minor: 3400, platform_discount_minor: 0, fee_minor: 199, tip_minor: 100,
  lines: [{ name: 'House Burger', quantity: 2, unit_price_minor: 1850, notes: null, mapped: true, external_id: 'wolt-burger' }],
  platform_status: null, received_at: new Date().toISOString(), ready_at: null, handed_over_at: null, created_at: new Date().toISOString(), ...over,
});

const board = (orders: Record<string, unknown>[], over: Record<string, unknown> = {}) => ({
  enabled: true, venue_id: VENUE_ID, now: new Date().toISOString(),
  attention: orders.filter((o) => o.attention_reason && !o.acknowledged_at).length, orders, ...over,
});

interface Server { board: Record<string, unknown>; calls: { fn: string; body: Record<string, unknown> }[] }

async function installDelivery(page: Page, server: Server) {
  await page.route('**/rest/v1/rpc/staff_delivery_board', (route) => json(route, server.board));
  for (const fn of ['staff_delivery_ack', 'staff_delivery_retry', 'staff_delivery_handover', 'staff_external_map_item']) {
    await page.route(`**/rest/v1/rpc/${fn}`, (route) => {
      const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
      server.calls.push({ fn, body });
      if (fn === 'staff_delivery_ack') {
        const orders = (server.board.orders as Record<string, unknown>[]).map((o) => (o.id === body._id ? { ...o, acknowledged_at: new Date().toISOString() } : o));
        server.board = board(orders);
        return json(route, orders.find((o) => o.id === body._id));
      }
      return json(route, fn === 'staff_external_map_item' ? { released: 1 } : (server.board.orders as unknown[])[0]);
    });
  }
  // The kitchen reads the delivery row of the orders on the take-away table, under RLS.
  await page.route('**/rest/v1/external_orders**', (route) => json(route, [{ order_id: 'order-wolt', channel: 'wolt', display_code: '4F2A', guest_name: 'Frank L', pickup_eta: at(30) }]));
  await page.route('**/rest/v1/pickup_orders**', (route) => json(route, []));
  // The dishes a person can match a platform dish to.
  await page.route('**/rest/v1/menu_items**', (route) => {
    if (!route.request().url().includes('deleted_at=is.null')) return route.fallback();
    return json(route, [{ id: 'dish-burger', name: 'House Burger' }, { id: 'dish-soup', name: 'Lentil Soup' }]);
  });
}

async function noSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

const sample = () => board([
  row({ id: 'w-ok', display_code: 'K7R2', guest_name: 'Mirza K', order_status: 'pending' }),
  row({
    id: 'w-ready', display_code: 'R5E1', guest_name: 'Selma', state: 'ready', order_status: 'ready', order_id: 'order-ready',
  }),
  row({
    id: 'g-alarm', channel: 'glovo', display_code: 'G55A', guest_name: 'Ana P', state: 'needs_attention', attention_reason: 'unmapped_lines',
    attention_since: new Date().toISOString(),
    attention_detail: { unmapped: [{ name: 'Pizza Margherita', quantity: 1, external_id: 'glovo-pizza' }] },
    lines: [
      { name: 'House Burger', quantity: 1, unit_price_minor: 1850, notes: null, mapped: true, external_id: 'glovo-burger' },
      { name: 'Pizza Margherita', quantity: 1, unit_price_minor: 1400, notes: null, mapped: false, external_id: 'glovo-pizza' },
    ],
    items_minor: 3250, owed_minor: 3250, merchant_discount_minor: 0,
  }),
  row({
    id: 'p-1', channel: 'phone', display_code: 'T9', guest_name: 'Haris', own_delivery: true, guest_phone: '+38761555012', delivery_address: 'Ulica 1',
    state: 'handed_over', order_status: 'served', handed_over_at: new Date().toISOString(),
  }),
]);

test.describe('delivery: the counter, the alarm, the kitchen', () => {
  test('the counter list groups by channel with what needs a person first; "Got it" stops the alarm and sends nothing else', async ({ page }) => {
    const server: Server = { board: sample(), calls: [] };
    await installDelivery(page, server);
    await page.goto('/waiter/delivery');
    await expect(page.getByRole('heading', { name: 'Delivery orders', level: 1 })).toBeVisible();
    const glovo = page.getByTestId('delivery-section-glovo');
    await expect(glovo.getByTestId('delivery-order')).toHaveAttribute('data-code', 'G55A');
    await expect(glovo.getByTestId('delivery-alarm-text')).toContainText('Pizza Margherita: not on your menu');
    await expect(page.getByTestId('delivery-attention')).toContainText('1 delivery orders need you');
    // Wolt: two open rows; the phone group holds one that is done.
    await expect(page.getByTestId('delivery-section-wolt').getByTestId('delivery-order')).toHaveCount(2);
    await expect(page.getByTestId('delivery-section-phone').getByTestId('delivery-order')).toHaveAttribute('data-state', 'handed_over');
    await expect(page.getByTestId('delivery-section-phone')).toContainText('Done today');
    await expect(page.getByTestId('delivery-section-phone').getByRole('link')).toHaveAttribute('href', 'tel:+38761555012');

    await glovo.getByTestId('delivery-ack').click();
    await expect.poll(() => server.calls.map((c) => c.fn)).toEqual(['staff_delivery_ack']);
    expect(server.calls[0].body._id).toBe('g-alarm');
    expect(String(server.calls[0].body._idempotency_key)).toMatch(UUID);
    await expect(page.getByTestId('delivery-attention')).toHaveCount(0);
    await noSidewaysScroll(page);
  });

  test('a handover needs the kitchen\'s ready first and records the bag leaving: no payment, no receipt', async ({ page }) => {
    const server: Server = { board: sample(), calls: [] };
    await installDelivery(page, server);
    await page.goto('/waiter/delivery');
    const wolt = page.getByTestId('delivery-section-wolt');
    await expect(wolt.locator('[data-code="K7R2"]')).toContainText('Waiting for the kitchen to mark it ready');
    await expect(wolt.locator('[data-code="K7R2"]').getByTestId('delivery-handover')).toHaveCount(0);
    await wolt.locator('[data-code="R5E1"]').getByTestId('delivery-handover').click();
    await expect.poll(() => server.calls.map((c) => c.fn)).toEqual(['staff_delivery_handover']);
    expect(server.calls[0].body._id).toBe('w-ready');
    await expect(page.getByText(/take payment|receipt/i)).toHaveCount(0);
  });

  test('a platform dish is matched by a person: the channel, the platform\'s id and the chosen dish go with a key, then the order is sent on', async ({ page }) => {
    const server: Server = { board: sample(), calls: [] };
    await installDelivery(page, server);
    await page.goto('/waiter/delivery');
    const card = page.getByTestId('delivery-section-glovo').getByTestId('delivery-order');
    await expect(card.getByTestId('delivery-map-save')).toBeDisabled();
    await card.getByTestId('delivery-map-select').selectOption({ label: 'Lentil Soup' });
    await card.getByTestId('delivery-map-save').click();
    await expect.poll(() => server.calls.map((c) => c.fn)).toEqual(['staff_external_map_item']);
    expect(server.calls[0].body).toMatchObject({ _channel: 'glovo', _external_id: 'glovo-pizza', _menu_item_id: 'dish-soup' });
    expect(String(server.calls[0].body._idempotency_key)).toMatch(UUID);
  });

  test('the kitchen shows the order as WOLT #4F2A with the guest\'s name and time, never "Table 0", with the alarm above it', async ({ page, staff: state }) => {
    const server: Server = { board: sample(), calls: [] };
    state.orders = [
      anOrder(),
      anOrder({
        id: 'order-wolt', order_code: '052', guest_name: 'Frank L', table_session_id: 'session-wolt',
        table_sessions: { tables: { table_number: 0, section_id: null, sections: null } },
      }),
    ];
    await installDelivery(page, server);
    await page.goto('/kitchen');
    const label = page.getByTestId('kitchen-delivery');
    await expect(label).toContainText('WOLT');
    await expect(label).toContainText('#4F2A');
    await expect(label).toContainText('Frank L');
    await expect(page.getByText('Table 7').first()).toBeVisible();
    await expect(page.getByText('Table 0')).toHaveCount(0);
    await expect(page.getByTestId('kitchen-pickup')).toHaveCount(0);
    const bar = page.getByTestId('delivery-alarm-bar');
    await expect(bar).toHaveAttribute('data-screen', 'kitchen');
    await expect(bar.getByTestId('delivery-alarm')).toContainText('GLOVO order #G55A needs you');
    await bar.getByRole('link', { name: 'Open the list' }).click();
    await expect(page).toHaveURL(/\/waiter\/delivery$/);
  });

  test('the waiter screen links to the list with the open count, red while something needs someone', async ({ page }) => {
    const server: Server = { board: sample(), calls: [] };
    await installDelivery(page, server);
    await page.goto('/waiter');
    const link = page.getByTestId('waiter-delivery-link');
    await expect(link).toHaveAttribute('aria-label', 'Delivery orders: 3 open, 1 need you');
    await link.click();
    await expect(page).toHaveURL(/\/waiter\/delivery$/);
  });

  test('switched off with nothing open: no link, and the list says how to switch it on', async ({ page }) => {
    const server: Server = { board: board([], { enabled: false }), calls: [] };
    await installDelivery(page, server);
    await page.goto('/waiter');
    await expect(page.getByTestId('waiter-delivery-link')).toHaveCount(0);
    await page.goto('/waiter/delivery');
    await expect(page.getByTestId('delivery-off')).toContainText('switched off');
  });
});

test.describe('delivery: the reports and the switch', () => {
  test('the channel split has a delivery channel and "owed by platforms (not collected)"', async ({ page, staff }) => {
    staff.orders = [];
    await installReportStubs(page, reportsServer());
    await page.route('**/rest/v1/rpc/reports_channels', (route) => json(route, {
      ...CHANNELS,
      channels: [...CHANNELS.channels, { channel: 'delivery', orders: 9, net_minor: 14200, items: 20, avg_order_minor: 1578, share_pct: 7 }],
      by_day: CHANNELS.by_day.map((d) => ({ ...d, delivery_minor: 4700, delivery_orders: 3 })),
    }));
    await page.route('**/rest/v1/rpc/reports_delivery', (route) => json(route, {
      from: '2026-11-30', to: '2026-12-06', currency: 'BAM', owed_minor: 16100, settled_tracked: false, notice: 'Owed by the platforms for the products, not money collected.',
      channels: [
        { channel: 'wolt', orders: 5, items_minor: 9000, merchant_discount_minor: 500, owed_minor: 8500, cancelled: 1, cancelled_minor: 1200, needs_attention: 0 },
        { channel: 'glovo', orders: 3, items_minor: 5100, merchant_discount_minor: 0, owed_minor: 5100, cancelled: 0, cancelled_minor: 0, needs_attention: 1 },
        { channel: 'korpa', orders: 0, items_minor: 0, merchant_discount_minor: 0, owed_minor: 0, cancelled: 0, cancelled_minor: 0, needs_attention: 0 },
        { channel: 'phone', orders: 1, items_minor: 2500, merchant_discount_minor: 0, owed_minor: 2500, cancelled: 0, cancelled_minor: 0, needs_attention: 0 },
      ],
    }));
    await page.goto('/admin/detailed-reports?tab=channels');
    await expect(page.getByTestId('channel-delivery')).toBeVisible();
    await expect(page.getByText('Owed by platforms (not collected)')).toBeVisible();
    await expect(page.getByTestId('delivery-owed')).toHaveText('161.00 KM');
    await expect(page.getByTestId('delivery-row-wolt')).toContainText('WOLT');
    await expect(page.getByTestId('delivery-row-wolt')).toContainText('85.00 KM');
    await expect(page.getByTestId('delivery-row-glovo')).toContainText('1 need attention');
    await expect(page.getByTestId('delivery-row-korpa')).toHaveCount(0);
    await expect(page.getByTestId('channel-avg-delivery')).toBeVisible();
    await expect(page.getByText('Not money received')).toBeVisible();
    await noSidewaysScroll(page);
  });

  test('Admin → Setup → Features lists "Delivery orders", off, and says no platform is connected yet', async ({ page }) => {
    await page.route('**/rest/v1/rpc/admin_get_features', (route) => json(route, {
      venue_id: VENUE_ID, jurisdiction: 'ba-fbih',
      features: [{
        feature: 'delivery', enabled: false, default_on: false, locked: false, locked_reason: null, locked_note: null, needs: [], in_use: false, usage: {}, updated_at: null,
      }],
    }));
    await page.goto('/admin/features');
    const rowOf = page.locator('li[data-feature="delivery"]');
    await expect(rowOf.getByRole('heading', { name: 'Delivery orders', exact: true })).toBeVisible();
    await expect(rowOf).toContainText('No platform is connected yet');
    await expect(rowOf.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  });
});

// ------------------------------------------------------------- screenshots
// DELIVERY_SHOTS=<folder> npx playwright test e2e/i6-delivery --project=desktop -g "shots"
// writes the review pictures at 390x844 and 1440x900. Skipped otherwise.

const SHOTS = process.env.DELIVERY_SHOTS;
const SIZES = [{ w: 390, h: 844 }, { w: 1440, h: 900 }] as const;

test.describe('shots: delivery', () => {
  test.skip(!SHOTS, 'only when DELIVERY_SHOTS names a folder');
  for (const size of SIZES) {
    test(`shots ${size.w}`, async ({ page, staff: state }) => {
      await page.setViewportSize({ width: size.w, height: size.h });
      const server: Server = { board: sample(), calls: [] };
      state.orders = [
        anOrder(),
        anOrder({
          id: 'order-wolt', order_code: '052', guest_name: 'Frank L', table_session_id: 'session-wolt',
          table_sessions: { tables: { table_number: 0, section_id: null, sections: null } },
        }),
      ];
      await installDelivery(page, server);
      await page.goto('/kitchen');
      await expect(page.getByTestId('kitchen-delivery')).toBeVisible();
      await expect(page.getByTestId('delivery-alarm-bar')).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/kitchen-card-with-channel-${size.w}.png` });
      await page.goto('/waiter/delivery');
      await expect(page.getByTestId('delivery-section-glovo')).toBeVisible();
      await page.screenshot({ path: `${SHOTS}/needs-attention-alarm-${size.w}.png` });
      await page.screenshot({ path: `${SHOTS}/counter-list-by-channel-${size.w}.png`, fullPage: true });
      await page.getByTestId('delivery-section-wolt').getByLabel('Show details').first().click();
      await page.screenshot({ path: `${SHOTS}/counter-list-details-${size.w}.png`, fullPage: true });
      await installReportStubs(page, reportsServer());
      await page.route('**/rest/v1/rpc/reports_channels', (route) => json(route, {
        ...CHANNELS,
        channels: [...CHANNELS.channels, { channel: 'delivery', orders: 9, net_minor: 14200, items: 20, avg_order_minor: 1578, share_pct: 7 }],
        by_day: CHANNELS.by_day.map((d) => ({ ...d, delivery_minor: 4700, delivery_orders: 3 })),
      }));
      await page.route('**/rest/v1/rpc/reports_delivery', (route) => json(route, {
        from: '2026-11-30', to: '2026-12-06', currency: 'BAM', owed_minor: 16100, settled_tracked: false, notice: 'Owed by the platforms for the products, not money collected.',
        channels: [
          { channel: 'wolt', orders: 5, items_minor: 9000, merchant_discount_minor: 500, owed_minor: 8500, cancelled: 1, cancelled_minor: 1200, needs_attention: 0 },
          { channel: 'glovo', orders: 3, items_minor: 5100, merchant_discount_minor: 0, owed_minor: 5100, cancelled: 0, cancelled_minor: 0, needs_attention: 1 },
          { channel: 'phone', orders: 1, items_minor: 2500, merchant_discount_minor: 0, owed_minor: 2500, cancelled: 0, cancelled_minor: 0, needs_attention: 0 },
        ],
      }));
      await page.goto('/admin/detailed-reports?tab=channels');
      await expect(page.getByTestId('channel-delivery')).toBeVisible();
      await page.getByTestId('channel-delivery').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${SHOTS}/reports-channel-column-${size.w}.png`, fullPage: true });
    });
  }
});
