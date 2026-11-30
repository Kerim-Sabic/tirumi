/**
 * @vitest-environment node
 *
 * Take-away and pickup ordering (supabase/migrations/20261223000100_pickup.sql):
 * the guest's placement through guest_place_order with its own checks (switch,
 * pause, hours, slot capacity on the server, name and phone), scheduled orders
 * held until their fire time, the counter's ready / collect / cancel with the
 * payment through the till's record_payment, the pause, the admin settings,
 * the 90-day retention, and for every RPC: permission, wrong restaurant and
 * idempotent replay.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import {
  BURGER, CAKE, MANAGER, OTHER_DISH, OTHER_MANAGER, OTHER_VENUE, OTHER_WAITER, SOUP, VENUE, WAITER,
  as, at, audits, events, key, seedMenuTime, type Db,
} from './d-harness';

let db: Db;

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });

beforeEach(async () => {
  await seedMenuTime(db);
  await db.exec(`
    DELETE FROM public.venue_features;
    TRUNCATE public.pickup_signals, public.pickup_orders, public.pickup_hours, public.pickup_settings CASCADE;
    SELECT set_config('request.headers', '', false);
    UPDATE public.restaurant_settings SET require_fiscal_number = false;
    INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'pickup', true);
    INSERT INTO public.pickup_settings(venue_id, slot_minutes, max_orders_per_slot, lead_minutes, prep_minutes)
      VALUES ('${VENUE}', 15, 2, 15, 10);
    -- Friday (the menu clock's day) 08:00-20:00, and the other restaurant open too.
    INSERT INTO public.pickup_hours(venue_id, day_of_week, opens_at, closes_at) VALUES
      ('${VENUE}', 5, '08:00', '20:00'), ('${OTHER_VENUE}', 5, '08:00', '20:00');
  `);
  await at(db, '2026-12-04 12:00');
});

interface Placed {
  pickup_id: string; status_token: string; pickup_number: string; status: string; scheduled: boolean; asap: boolean;
  pickup_at: string; slot_start: string; total_minor: number; replayed?: boolean; lines: { name: string; quantity: number }[];
}
interface StaffRow extends Placed { order_id: string; check_id: string; due_minor: number; paid: boolean; guest_phone: string | null; guest_name: string | null }

/** 13:00 on the menu clock's day, as the server writes a slot start. */
const slot = (hhmm: string) => `2026-12-04 ${hhmm}:00+01`;
const header = (venue: string | null) =>
  db.query(`SELECT set_config('request.headers', $1, false)`, [venue ? JSON.stringify({ 'x-venue': venue }) : '']);

let clientNo = 0;
const clientId = () => `00000000-0000-4000-8000-${String(clientNo += 1).padStart(12, '0')}`;

const place = (items: { menu_item_id: string; quantity?: number }[], pickupAt: string | null, opts: { name?: string | null; phone?: string | null; id?: string } = {}) =>
  as<Placed>(db, null, `SELECT public.guest_place_pickup_order($1::jsonb, $2::timestamptz, $3, $4, $5::uuid) AS r`,
    [JSON.stringify(items), pickupAt, opts.name === undefined ? 'Amra' : opts.name, opts.phone === undefined ? '+387 61 234 567' : opts.phone, opts.id ?? clientId()]);

const board = (who: string) => as<{ enabled: boolean; paused_until: string | null; orders: StaffRow[] }>(db, who, `SELECT public.staff_pickup_board() AS r`);
const ready = (who: string | null, id: string, k = key()) => as<StaffRow>(db, who, `SELECT public.staff_pickup_ready($1, $2) AS r`, [id, k]);
const collect = (who: string | null, id: string, k = key()) => as<StaffRow>(db, who, `SELECT public.staff_pickup_collect($1, $2) AS r`, [id, k]);
const pause = (who: string | null, minutes: number, k = key()) => as<{ paused_until: string | null }>(db, who, `SELECT public.staff_pause_pickup($1, $2) AS r`, [minutes, k]);
const status = (token: string) => as<Placed & { paid: boolean }>(db, null, `SELECT public.guest_pickup_status($1) AS r`, [token]);
const pickupRow = async (id: string) => (await db.query<{ order_id: string; check_id: string; guest_name: string | null; guest_phone: string | null; fire_at: string; collected_at: string | null }>(
  `SELECT order_id, check_id, guest_name, guest_phone, fire_at::text, collected_at::text FROM public.pickup_orders WHERE id = $1`, [id])).rows[0];
const orderRow = async (id: string) => (await db.query<{ status: string; released: boolean; held_reason: string | null; payment_status: string; total: string }>(
  `SELECT status, released_to_kitchen_at IS NOT NULL AS released, held_reason, payment_status, total::text FROM public.orders WHERE id = $1`, [id])).rows[0];
const tickets = async (orderId: string) => (await db.query<{ ticket_type: string; status: string }>(
  `SELECT ticket_type, status FROM public.order_ticket_events WHERE order_id = $1 ORDER BY ticket_type`, [orderId])).rows;

describe('guest_get_pickup', () => {
  it('lists today\'s slots after the lead time and offers as soon as possible, never counts', async () => {
    const { data, error } = await as<{ enabled: boolean; asap: { available: boolean; ready_by: string }; slots: { start: string; available: boolean; full: boolean; orders?: number }[] }>(
      db, null, `SELECT public.guest_get_pickup() AS r`);
    expect(error).toBeNull();
    expect(data!.enabled).toBe(true);
    expect(data!.asap.available).toBe(true);
    const first = data!.slots.slice(0, 3);
    // 12:00 is starting now (inside the 15-minute lead), 12:15 is the first that can be picked.
    expect(first.map((s) => s.available)).toEqual([false, true, true]);
    expect(Object.keys(data!.slots[0]).sort()).toEqual(['available', 'end', 'full', 'start']);
  });

  it('is off, with no slots, when the restaurant has not switched take-away on', async () => {
    await db.exec(`DELETE FROM public.venue_features`);
    const { data } = await as<{ enabled: boolean; slots: unknown[]; asap: { available: boolean } }>(db, null, `SELECT public.guest_get_pickup() AS r`);
    expect(data).toMatchObject({ enabled: false, slots: [], asap: { available: false } });
  });

  it('offers no ASAP when the kitchen is closed now', async () => {
    await at(db, '2026-12-04 07:30');
    const { data } = await as<{ asap: { available: boolean }; slots: { available: boolean }[] }>(db, null, `SELECT public.guest_get_pickup() AS r`);
    expect(data!.asap.available).toBe(false);
    expect(data!.slots[0].available).toBe(true); // 08:00 can be booked ahead
  });
});

describe('guest_place_pickup_order', () => {
  it('places an ASAP order through guest_place_order: priced by the server, on its own check, straight to the kitchen', async () => {
    const { data, error } = await place([{ menu_item_id: BURGER, quantity: 2 }], null);
    expect(error).toBeNull();
    expect(data).toMatchObject({ status: 'received', asap: true, scheduled: false, total_minor: 3700 });
    expect(data!.pickup_number).toMatch(/^\d{3}$/);
    expect(data!.status_token.length).toBeGreaterThanOrEqual(32);
    const row = await pickupRow(data!.pickup_id);
    expect(row).toMatchObject({ guest_name: 'Amra', guest_phone: '+38761234567' });
    expect(await orderRow(row.order_id)).toMatchObject({ status: 'pending', released: true, held_reason: null, payment_status: 'unpaid', total: '37.00' });
    expect(await tickets(row.order_id)).toEqual([{ ticket_type: 'kitchen', status: 'queued' }]);
    // Its check sits on the take-away table (number 0), apart from every real table.
    const t = (await db.query<{ table_number: number; staff_seen: boolean }>(
      `SELECT t.table_number, s.staff_seen_at IS NOT NULL AS staff_seen FROM public.table_sessions s JOIN public.tables t ON t.id = s.table_id WHERE s.id = $1`, [row.check_id])).rows[0];
    expect(t).toEqual({ table_number: 0, staff_seen: true });
    expect((await events(db, 'order.placed')).map((e) => e.payload.check_id)).toEqual([row.check_id]);
  });

  it('holds an order for a later slot until its fire time (slot minus prep), with no ticket before then', async () => {
    const { data } = await place([{ menu_item_id: SOUP }], slot('13:00'));
    expect(data).toMatchObject({ asap: false, scheduled: true, status: 'received' });
    const row = await pickupRow(data!.pickup_id);
    expect(await orderRow(row.order_id)).toMatchObject({ released: false, held_reason: 'pickup_scheduled' });
    expect(await tickets(row.order_id)).toEqual([]);

    await at(db, '2026-12-04 12:49');
    expect((await board(WAITER)).data!.orders[0]).toMatchObject({ scheduled: true });
    await at(db, '2026-12-04 12:50');
    const b = (await board(WAITER)).data!;
    expect(b.orders[0]).toMatchObject({ scheduled: false, status: 'received' });
    expect(await orderRow(row.order_id)).toMatchObject({ released: true, held_reason: null });
    expect(await tickets(row.order_id)).toEqual([{ ticket_type: 'kitchen', status: 'queued' }]);
    expect(await audits(db, 'pickup.released')).toHaveLength(1);
    // Releasing again finds nothing.
    expect((await db.query<{ n: number }>(`SELECT public.pickup_release_due('${VENUE}') AS n`)).rows[0].n).toBe(0);
  });

  it('replays a checkout key: the same order, once', async () => {
    const id = clientId();
    const first = await place([{ menu_item_id: BURGER }], null, { id });
    const again = await place([{ menu_item_id: BURGER }], null, { id });
    expect(again.error).toBeNull();
    expect(again.data).toMatchObject({ pickup_id: first.data!.pickup_id, replayed: true });
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.orders`)).rows[0].n).toBe(1);
  });

  it('refuses a full slot on the server; a cancelled order frees its place', async () => {
    const a = await place([{ menu_item_id: SOUP }], slot('13:00'), { phone: '+38761000001' });
    await place([{ menu_item_id: SOUP }], slot('13:00'), { phone: '+38761000002' });
    const third = await place([{ menu_item_id: SOUP }], slot('13:00'), { phone: '+38761000003' });
    expect(third.error?.message).toBe('Pickup slot full');
    expect(third.error?.detail).toBe('13:00');
    // The slot shows as full to guests, and 13:15 is still free.
    const { data } = await as<{ slots: { start: string; full: boolean; available: boolean }[] }>(db, null, `SELECT public.guest_get_pickup() AS r`);
    const full = data!.slots.find((s) => new Date(s.start).getTime() === new Date(slot('13:00')).getTime());
    expect(full).toMatchObject({ full: true, available: false });
    expect((await place([{ menu_item_id: SOUP }], slot('13:15'), { phone: '+38761000003' })).error).toBeNull();

    expect((await as(db, WAITER, `SELECT public.staff_pickup_cancel($1, 'Guest called to cancel', $2) AS r`, [a.data!.pickup_id, key()])).error).toBeNull();
    expect((await place([{ menu_item_id: SOUP }], slot('13:00'), { phone: '+38761000004' })).error).toBeNull();
  });

  it('refuses a slot by items when the restaurant caps items per slot', async () => {
    await db.exec(`UPDATE public.pickup_settings SET max_orders_per_slot = NULL, max_items_per_slot = 5`);
    expect((await place([{ menu_item_id: SOUP, quantity: 4 }], slot('13:00'))).error).toBeNull();
    expect((await place([{ menu_item_id: SOUP, quantity: 2 }], slot('13:00'), { phone: '+38761000009' })).error?.message).toBe('Pickup slot full');
  });

  it('refuses while paused, with the time it ends; resumes when staff say so', async () => {
    expect((await pause(WAITER, 30)).error).toBeNull();
    const refused = await place([{ menu_item_id: BURGER }], null);
    expect(refused.error?.message).toBe('Pickup paused');
    expect(refused.error?.detail).toBe('12:30');
    expect((await as<{ paused_until: string; asap: { available: boolean } }>(db, null, `SELECT public.guest_get_pickup() AS r`)).data)
      .toMatchObject({ asap: { available: false } });
    // The pause ends by itself.
    await at(db, '2026-12-04 12:31');
    expect((await place([{ menu_item_id: BURGER }], null)).error).toBeNull();
    await at(db, '2026-12-04 12:40');
    expect((await pause(WAITER, 30)).error).toBeNull();
    expect((await pause(WAITER, 0)).error).toBeNull();
    expect((await place([{ menu_item_id: BURGER }], null, { phone: '+38761000005' })).error).toBeNull();
    expect((await audits(db, 'pickup.paused')).length).toBe(2);
    expect((await audits(db, 'pickup.resumed')).length).toBe(1);
  });

  it('refuses when take-away is off, outside the hours, for a past or unknown slot', async () => {
    expect((await place([{ menu_item_id: BURGER }], slot('12:00'))).error?.message).toBe('Pickup slot unavailable'); // inside the lead time
    expect((await place([{ menu_item_id: BURGER }], slot('13:07'))).error?.message).toBe('Pickup slot unavailable'); // not a slot
    expect((await place([{ menu_item_id: BURGER }], '2026-12-05 13:00:00+01')).error?.message).toBe('Pickup slot unavailable'); // tomorrow
    await at(db, '2026-12-04 19:50');
    expect((await place([{ menu_item_id: BURGER }], null)).error?.message).toBe('Pickup slot unavailable'); // too late for ASAP
    await db.exec(`DELETE FROM public.venue_features`);
    await at(db, '2026-12-04 12:00');
    const off = await place([{ menu_item_id: BURGER }], null);
    expect(off.error?.message).toBe('Pickup off');
    expect(off.error?.code).toBe('0A000');
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.table_sessions`)).rows[0].n).toBe(2);
  });

  it('asks only for a name and a phone number, and limits open orders per phone', async () => {
    expect((await place([{ menu_item_id: BURGER }], null, { name: '  ' })).error?.message).toBe('Pickup name required');
    expect((await place([{ menu_item_id: BURGER }], null, { phone: '12' })).error?.message).toBe('Pickup phone invalid');
    expect((await place([{ menu_item_id: BURGER }], null, { phone: null })).error?.message).toBe('Pickup phone invalid');
    await db.exec(`UPDATE public.pickup_settings SET require_phone = false, max_orders_per_slot = NULL`);
    expect((await place([{ menu_item_id: BURGER }], null, { phone: null })).error).toBeNull();
    for (let i = 0; i < 3; i += 1) expect((await place([{ menu_item_id: BURGER }], slot('14:00'), { phone: '061 111 222' })).error).toBeNull();
    expect((await place([{ menu_item_id: BURGER }], slot('14:15'), { phone: '061111222' })).error?.message).toBe('Pickup too many open orders');
  });

  it('runs the same server rules as a table: sold out and another restaurant\'s dish are refused, nothing is left behind', async () => {
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${CAKE}'`);
    const sold = await place([{ menu_item_id: CAKE }], null);
    expect(sold.error?.message).toMatch(/^Unavailable: Lava Cake/);
    expect(sold.error?.code).toBe('P0002');
    expect((await place([{ menu_item_id: OTHER_DISH }], null)).error?.message).toMatch(/^Unavailable/);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.pickup_orders`)).rows[0].n).toBe(0);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.table_sessions`)).rows[0].n).toBe(2);
  });

  it('places for the restaurant the guest is on (x-venue), not another one', async () => {
    await header(OTHER_VENUE);
    // The other restaurant has not switched take-away on.
    expect((await place([{ menu_item_id: OTHER_DISH }], null)).error?.message).toBe('Pickup off');
    await db.exec(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${OTHER_VENUE}', 'pickup', true)`);
    const { data, error } = await place([{ menu_item_id: OTHER_DISH }], null);
    expect(error).toBeNull();
    expect((await db.query<{ venue_id: string }>(`SELECT venue_id FROM public.pickup_orders WHERE id = $1`, [data!.pickup_id])).rows[0].venue_id).toBe(OTHER_VENUE);
    // Its dish is not orderable through this restaurant's take-away.
    await header(VENUE);
    expect((await place([{ menu_item_id: OTHER_DISH }], null)).error?.message).toMatch(/^Unavailable/);
  });

  it('is callable by a guest (anon) and nothing internal is', async () => {
    await db.exec('SET ROLE anon');
    try {
      const r = await db.query<{ r: { enabled: boolean } }>(`SELECT public.guest_get_pickup() AS r`);
      expect(r.rows[0].r.enabled).toBe(true);
      await expect(db.query(`SELECT public.pickup_release_due('${VENUE}')`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`SELECT public.staff_pickup_board()`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`SELECT public.admin_get_pickup()`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`SELECT * FROM public.pickup_orders`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
  });
});

describe('guest_pickup_status', () => {
  it('follows the order: received, preparing, ready, collected; a wrong token finds nothing', async () => {
    const { data } = await place([{ menu_item_id: BURGER }], null);
    const tok = data!.status_token;
    expect((await status(tok)).data).toMatchObject({ status: 'received', paid: false });
    const orderId = (await pickupRow(data!.pickup_id)).order_id;
    const before = (await db.query<{ changed_at: string }>(`SELECT changed_at::text FROM public.pickup_signals WHERE pickup_id = $1`, [data!.pickup_id])).rows[0];
    expect((await as(db, WAITER, `SELECT public.staff_update_order_status($1, 'preparing') AS r`, [orderId])).error).toBeNull();
    expect((await status(tok)).data!.status).toBe('preparing');
    const after = (await db.query<{ changed_at: string }>(`SELECT changed_at::text FROM public.pickup_signals WHERE pickup_id = $1`, [data!.pickup_id])).rows[0];
    expect(after.changed_at).not.toBe(before.changed_at);
    expect((await as(db, WAITER, `SELECT public.staff_update_order_status($1, 'ready') AS r`, [orderId])).error).toBeNull();
    expect((await status(tok)).data!.status).toBe('ready');
    expect((await status('x'.repeat(36))).error?.message).toBe('Pickup order not found');
    expect((await status('short')).error?.message).toBe('Pickup order not found');
  });
});

describe('staff: ready, collect with the till\'s payment, cancel', () => {
  async function placeOne() {
    const { data } = await place([{ menu_item_id: BURGER }], null);
    return { id: data!.pickup_id, token: data!.status_token, ...(await pickupRow(data!.pickup_id)) };
  }
  const pay = (who: string, check: string, amount: number, k = key()) =>
    as(db, who, `SELECT public.record_payment($1, 'cash', $2, 0, NULL, NULL, NULL, $3) AS r`, [check, amount, k]);

  it('ready, then collected only once paid through record_payment; the check closes', async () => {
    const p = await placeOne();
    expect((await ready(WAITER, p.id)).data).toMatchObject({ status: 'ready' });
    expect((await status(p.token)).data!.status).toBe('ready');

    const unpaid = await collect(WAITER, p.id);
    expect(unpaid.error?.message).toBe('Pickup not paid');
    expect(unpaid.error?.detail).toBe('1850');

    expect((await pay(WAITER, p.check_id, 1850)).error).toBeNull();
    const done = await collect(WAITER, p.id);
    expect(done.error).toBeNull();
    expect(done.data).toMatchObject({ status: 'collected', paid: true, due_minor: 0 });
    expect(await orderRow(p.order_id)).toMatchObject({ status: 'served', payment_status: 'paid' });
    expect((await db.query<{ active: boolean }>(`SELECT is_active AS active FROM public.table_sessions WHERE id = $1`, [p.check_id])).rows[0].active).toBe(false);
    const payments = (await db.query<{ method: string; amount_minor: string; kind: string }>(
      `SELECT method, amount_minor::text, kind FROM public.payments WHERE check_id = $1`, [p.check_id])).rows;
    expect(payments).toEqual([{ method: 'cash', amount_minor: '1850', kind: 'sale' }]);
    expect((await events(db, 'payment.recorded'))).toHaveLength(1);
    expect((await status(p.token)).data).toMatchObject({ status: 'collected', paid: true });
    expect(await audits(db, 'pickup.collected')).toHaveLength(1);
    expect((await collect(WAITER, p.id)).error?.message).toBe('This pickup order was already collected');
  });

  it('ready on a scheduled order sends it to the kitchen first', async () => {
    const { data } = await place([{ menu_item_id: SOUP }], slot('15:00'));
    const row = await pickupRow(data!.pickup_id);
    expect((await ready(WAITER, data!.pickup_id)).error).toBeNull();
    expect(await orderRow(row.order_id)).toMatchObject({ status: 'ready', released: true, held_reason: null });
    expect(await tickets(row.order_id)).toEqual([{ ticket_type: 'kitchen', status: 'queued' }]);
  });

  it('replays ready and collect by key; the same key for another order is a conflict', async () => {
    const p = await placeOne();
    const k = key();
    const first = await ready(WAITER, p.id, k);
    const again = await ready(WAITER, p.id, k);
    expect(again.data).toMatchObject({ pickup_id: p.id, replayed: true });
    expect(first.error).toBeNull();
    expect(await audits(db, 'pickup.ready')).toHaveLength(1);
    const q = await placeOne();
    expect((await ready(WAITER, q.id, k)).error?.message).toBe('idempotency_conflict');

    await pay(WAITER, p.check_id, 1850);
    const ck = key();
    expect((await collect(WAITER, p.id, ck)).error).toBeNull();
    expect((await collect(WAITER, p.id, ck)).data).toMatchObject({ status: 'collected', replayed: true });
  });

  it('refuses a guest, staff of another restaurant, and an order of another restaurant', async () => {
    const p = await placeOne();
    expect((await ready(null, p.id)).error?.message).toBe('Sign in first');
    expect((await ready(OTHER_WAITER, p.id)).error?.message).toBe('You do not work at this restaurant');
    expect((await collect(OTHER_MANAGER, p.id)).error?.message).toBe('You do not work at this restaurant');
    expect((await as(db, OTHER_WAITER, `SELECT public.staff_pickup_cancel($1, 'x', $2) AS r`, [p.id, key()])).error?.message)
      .toBe('You do not work at this restaurant');
    expect((await board(OTHER_WAITER)).data!.orders).toEqual([]);
    expect((await board(WAITER)).data!.orders.map((o) => o.pickup_id)).toEqual([p.id]);
    expect((await as(db, null, `SELECT public.staff_pickup_board() AS r`)).error?.message).toBe('Sign in first');
    expect(await orderRow(p.order_id)).toMatchObject({ status: 'pending' });
  });

  it('cancels with a reason through cancel_order and frees the check', async () => {
    const p = await placeOne();
    expect((await as(db, WAITER, `SELECT public.staff_pickup_cancel($1, '  ', $2) AS r`, [p.id, key()])).error?.message).toBe('A reason is required');
    const { data, error } = await as<StaffRow>(db, WAITER, `SELECT public.staff_pickup_cancel($1, 'Not collected', $2) AS r`, [p.id, key()]);
    expect(error).toBeNull();
    expect(data!.status).toBe('cancelled');
    expect(await orderRow(p.order_id)).toMatchObject({ status: 'cancelled' });
    expect((await status(p.token)).data!.status).toBe('cancelled');
    expect((await db.query<{ active: boolean }>(`SELECT is_active AS active FROM public.table_sessions WHERE id = $1`, [p.check_id])).rows[0].active).toBe(false);
  });

  it('lists the board by pickup time with what is still due and the phone to call', async () => {
    await place([{ menu_item_id: SOUP }], slot('14:00'), { phone: '+38761000011', name: 'Later' });
    await place([{ menu_item_id: BURGER }], null, { phone: '+38761000012', name: 'Now' });
    const b = (await board(WAITER)).data!;
    expect(b.enabled).toBe(true);
    expect(b.orders.map((o) => o.guest_name)).toEqual(['Now', 'Later']);
    expect(b.orders[0]).toMatchObject({ due_minor: 1850, guest_phone: '+38761000012', item_count: 1 });
  });
});

describe('staff_pause_pickup', () => {
  it('any member of staff may pause; a guest and another restaurant\'s staff cannot touch this one; replay by key', async () => {
    expect((await pause(null, 30)).error?.message).toBe('Sign in first');
    expect((await pause(WAITER, 500)).error?.message).toMatch(/0 to 240/);
    const k = key();
    const first = await pause(WAITER, 30, k);
    expect(first.error).toBeNull();
    expect((await pause(WAITER, 30, k)).data).toMatchObject({ replayed: true });
    expect((await pause(WAITER, 15, k)).error?.message).toBe('idempotency_conflict');
    // The other restaurant's waiter pauses their own restaurant, never this one.
    await header(VENUE);
    expect((await pause(OTHER_WAITER, 60)).error).toBeNull();
    const mine = (await db.query<{ until: string }>(`SELECT paused_until::text AS until FROM public.pickup_settings WHERE venue_id = '${VENUE}'`)).rows[0];
    expect(new Date(mine.until).toISOString()).toBe(new Date('2026-12-04T11:30:00Z').toISOString());
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.pickup_settings WHERE venue_id = '${OTHER_VENUE}' AND paused_until IS NOT NULL`)).rows[0].n).toBe(1);
  });
});

describe('admin_get_pickup / admin_save_pickup', () => {
  const save = (who: string | null, settings: unknown, hours: unknown, k = key()) =>
    as<{ settings: Record<string, unknown>; hours: { day_of_week: number; opens_at: string; closes_at: string }[] }>(
      db, who, `SELECT public.admin_save_pickup($1::jsonb, $2::jsonb, $3) AS r`, [JSON.stringify(settings), JSON.stringify(hours), k]);

  it('saves settings and hours, audits, and the slots follow', async () => {
    const k = key();
    const { data, error } = await save(MANAGER, { slot_minutes: 30, max_orders_per_slot: 4, max_items_per_slot: null, lead_minutes: 20, prep_minutes: 5, require_phone: true },
      [{ day_of_week: 5, opens_at: '07:00', closes_at: '11:00' }, { day_of_week: 5, opens_at: '16:00', closes_at: '18:00' }], k);
    expect(error).toBeNull();
    expect(data!.settings).toMatchObject({ slot_minutes: 30, max_orders_per_slot: 4, lead_minutes: 20, prep_minutes: 5 });
    expect(data!.hours).toEqual([
      { day_of_week: 5, opens_at: '07:00', closes_at: '11:00' }, { day_of_week: 5, opens_at: '16:00', closes_at: '18:00' }]);
    const a = await audits(db, 'pickup.settings_saved');
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ correlation_id: k, actor_user_id: MANAGER, venue_id: VENUE });
    // 12:00 now: the morning window is over, the afternoon one gives 16:00, 16:30, 17:00, 17:30.
    const g = await as<{ slots: { start: string }[] }>(db, null, `SELECT public.guest_get_pickup() AS r`);
    expect(g.data!.slots.map((s) => new Date(s.start).toISOString())).toEqual(
      ['15:00', '15:30', '16:00', '16:30'].map((h) => new Date(`2026-12-04T${h}:00Z`).toISOString()));
    expect((await save(MANAGER, {}, [], k)).error?.message).toBe('idempotency_conflict');
    expect((await save(MANAGER, { slot_minutes: 30, max_orders_per_slot: 4, max_items_per_slot: null, lead_minutes: 20, prep_minutes: 5, require_phone: true },
      [{ day_of_week: 5, opens_at: '07:00', closes_at: '11:00' }, { day_of_week: 5, opens_at: '16:00', closes_at: '18:00' }], k)).data).toMatchObject({ replayed: true });
  });

  it('refuses bad numbers, a window that closes before it opens, and overlapping windows, changing nothing', async () => {
    expect((await save(MANAGER, { slot_minutes: 7 }, [])).error?.message).toMatch(/Check the numbers/);
    expect((await save(MANAGER, {}, [{ day_of_week: 1, opens_at: '12:00', closes_at: '09:00' }])).error?.message).toMatch(/Check the numbers/);
    expect((await save(MANAGER, {}, [{ day_of_week: 1, opens_at: 'noon', closes_at: '13:00' }])).error?.message).toMatch(/not readable/);
    expect((await save(MANAGER, {}, [{ day_of_week: 2, opens_at: '08:00', closes_at: '12:00' }, { day_of_week: 2, opens_at: '11:00', closes_at: '14:00' }])).error?.message)
      .toMatch(/overlap/);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.pickup_hours WHERE venue_id = '${VENUE}'`)).rows[0].n).toBe(1);
  });

  it('is for a manager of this restaurant only', async () => {
    expect((await save(WAITER, {}, [])).error?.message).toMatch(/Only a manager of this restaurant/);
    expect((await save(null, {}, [])).error?.message).toBe('Sign in first');
    expect((await as(db, WAITER, `SELECT public.admin_get_pickup() AS r`)).error?.message).toMatch(/Only a manager/);
    // The other restaurant's manager reads and writes their own restaurant, never this one.
    await header(VENUE);
    const theirs = await as<{ hours: unknown[] }>(db, OTHER_MANAGER, `SELECT public.admin_get_pickup() AS r`);
    expect(theirs.data!.hours).toHaveLength(1);
    expect((await save(OTHER_MANAGER, { slot_minutes: 60 }, [])).error).toBeNull();
    expect((await db.query<{ n: number }>(`SELECT slot_minutes AS n FROM public.pickup_settings WHERE venue_id = '${VENUE}'`)).rows[0].n).toBe(15);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.pickup_hours WHERE venue_id = '${VENUE}'`)).rows[0].n).toBe(1);
  });
});

describe('feature switch and retention', () => {
  it('appears on the Features page, off by default, and the admin switches it', async () => {
    await db.exec(`DELETE FROM public.venue_features`);
    const list = await as<{ features: { feature: string; enabled: boolean; default_on: boolean }[] }>(db, MANAGER, `SELECT public.admin_get_features() AS r`);
    expect(list.data!.features.find((f) => f.feature === 'pickup')).toMatchObject({ enabled: false, default_on: false });
    expect((await as(db, MANAGER, `SELECT public.admin_set_feature('pickup', true, $1) AS r`, [key()])).error).toBeNull();
    expect((await as<{ enabled: boolean }>(db, null, `SELECT public.guest_get_pickup() AS r`)).data!.enabled).toBe(true);
  });

  it('the 90-day retention job clears the pickup name and phone with the order\'s name', async () => {
    const { data } = await place([{ menu_item_id: BURGER }], null);
    await db.exec(`SELECT set_config('tirumi.scheduled_job', 'on', false)`);
    try {
      await db.query(`SELECT public.legal_retention_sweep(now() + interval '91 days')`);
    } finally { await db.exec(`SELECT set_config('tirumi.scheduled_job', '', false)`); }
    expect(await pickupRow(data!.pickup_id)).toMatchObject({ guest_name: null, guest_phone: null });
    // The order and its money stay.
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.orders`)).rows[0].n).toBe(1);
  });
});
