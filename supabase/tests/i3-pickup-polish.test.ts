/**
 * @vitest-environment node
 *
 * Take-away polish (supabase/migrations/20261223000200_pickup_polish.sql):
 *   - the hidden take-away table (tables.is_takeaway) is in no list, count or per-table report of tables;
 *   - the Features page counts open pickup orders before take-away is switched off;
 *   - guests can order ahead for the coming days (pickup_settings.max_days_ahead), and the nightly
 *     stale-order cleanup does not cancel an order that is waiting for its day.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import { BURGER, MANAGER, VENUE, WAITER, as, at, key, seedMenuTime, type Db } from './d-harness';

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
    INSERT INTO public.pickup_hours(venue_id, day_of_week, opens_at, closes_at)
      SELECT '${VENUE}', d, '08:00', '20:00' FROM generate_series(1, 7) d;
  `);
  await at(db, '2026-12-04 12:00'); // a Friday
});

interface Placed { pickup_id: string; status_token: string; scheduled: boolean; asap: boolean; pickup_at: string; slot_start: string }
let clientNo = 0;
const clientId = () => `00000000-0000-4000-8000-${String(clientNo += 1).padStart(12, '0')}`;
const place = (pickupAt: string | null, phone = '+387 61 234 567') =>
  as<Placed>(db, null, `SELECT public.guest_place_pickup_order($1::jsonb, $2::timestamptz, 'Amra', $3, $4::uuid) AS r`,
    [JSON.stringify([{ menu_item_id: BURGER, quantity: 1 }]), pickupAt, phone, clientId()]);
const saveAhead = (days: number) => db.exec(`UPDATE public.pickup_settings SET max_days_ahead = ${days} WHERE venue_id = '${VENUE}'`);
const orderOf = async (pickupId: string) => (await db.query<{ status: string; released: boolean; held_reason: string | null }>(
  `SELECT o.status, o.released_to_kitchen_at IS NOT NULL AS released, o.held_reason
     FROM public.pickup_orders po JOIN public.orders o ON o.id = po.order_id WHERE po.id = $1`, [pickupId])).rows[0];

describe('the hidden take-away table', () => {
  it('is marked, and only take-away itself may mark or unmark a table', async () => {
    await place(null);
    const rows = (await db.query<{ table_number: number; is_takeaway: boolean }>(
      `SELECT table_number, is_takeaway FROM public.tables WHERE venue_id = '${VENUE}' ORDER BY table_number`)).rows;
    expect(rows).toEqual([{ table_number: 0, is_takeaway: true }, { table_number: 7, is_takeaway: false }, { table_number: 8, is_takeaway: false }]);

    // A manager (any signed-in role) can neither hide a real table nor reveal the take-away one.
    const msg = async (sql: string) => (await as(db, MANAGER, `WITH u AS (${sql} RETURNING 1) SELECT count(*)::int AS r FROM u`)).error?.message;
    expect(await msg(`UPDATE public.tables SET is_takeaway = true WHERE table_number = 7`)).toMatch(/managed by take-away/);
    expect(await msg(`UPDATE public.tables SET is_takeaway = false WHERE table_number = 0`)).toMatch(/managed by take-away/);
    expect(await msg(`INSERT INTO public.tables(table_number, venue_id, is_takeaway) VALUES (9, '${VENUE}', true)`)).toMatch(/managed by take-away/);
    // Ordinary table edits still work.
    expect(await msg(`UPDATE public.tables SET status = 'available' WHERE table_number = 7`)).toBeUndefined();
  });

  it('one take-away table per restaurant, the same one every time', async () => {
    const a = (await place(null)).data!;
    const b = (await place(null, '+387 61 999 888')).data!;
    expect(a.pickup_id).not.toBe(b.pickup_id);
    const n = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.tables WHERE venue_id = '${VENUE}' AND is_takeaway`)).rows[0].n;
    expect(n).toBe(1);
    const sessions = (await db.query<{ n: number }>(
      `SELECT count(DISTINCT s.table_id)::int AS n FROM public.pickup_orders po JOIN public.table_sessions s ON s.id = po.check_id`)).rows[0].n;
    expect(sessions).toBe(1);
  });

  it('is left out of the table turnover report, the open tables, the till list and the setup counts', async () => {
    await place(null);
    // Report: no row for table 0.
    const analytics = await as<{ table_turnover: { table_number: number; sittings: number }[] }>(
      db, MANAGER, `SELECT public.sales_analytics(current_date - 3, current_date + 1) AS r`);
    expect(analytics.error).toBeNull();
    expect(analytics.data!.table_turnover.map((t) => t.table_number)).toEqual([7, 8]);
    // Close all tables: the two real tables, never the pickup check.
    const open = await as<{ tables: { table_number: number }[] }>(db, WAITER, `SELECT public.staff_open_tables() AS r`);
    expect(open.data!.tables.map((t) => t.table_number).sort()).toEqual([7, 8]);
    // The till lists tables; pickup has its own counter list.
    const till = await as<{ table_number: number }[]>(db, WAITER, `SELECT public.till_open_checks() AS r`);
    expect(till.data!.map((c) => c.table_number).sort()).toEqual([7, 8]);
    // Setup: two tables, not three.
    const setup = await as<{ counts: { tables: number } }>(db, MANAGER, `SELECT public.admin_get_onboarding() AS r`);
    expect(setup.data!.counts.tables).toBe(2);
  });

  it('is never the table of the onboarding test order, and does not count as "a table" for going live', async () => {
    await place(null);
    // Free the two real tables' sessions so only the take-away table could be picked.
    await db.exec(`UPDATE public.table_sessions SET is_active = false, closed_at = now() WHERE table_id IN (SELECT id FROM public.tables WHERE NOT is_takeaway)`);
    const start = await as<{ table_number: number }>(db, MANAGER, `SELECT public.admin_onboarding_test_start($1) AS r`, [key()]);
    expect(start.error).toBeNull();
    expect(start.data!.table_number).toBe(7);

    // A restaurant whose only table is the take-away one has no table yet.
    await db.exec(`DELETE FROM public.table_sessions WHERE table_id IN (SELECT id FROM public.tables WHERE NOT is_takeaway) AND id NOT IN (SELECT check_id FROM public.pickup_orders)`);
    await db.exec(`DELETE FROM public.onboarding_state`);
    await db.exec(`DELETE FROM public.tables WHERE NOT is_takeaway`);
    const live = await as(db, MANAGER, `SELECT public.admin_go_live($1) AS r`, [key()]);
    expect(live.error?.message).toMatch(/Add a table/);
  });
});

describe('the Features page asks before take-away is switched off', () => {
  const state = async () => (await as<{ features: { feature: string; enabled: boolean; in_use: boolean; usage: Record<string, number> }[] }>(
    db, MANAGER, `SELECT public.admin_get_features() AS r`)).data!.features.find((f) => f.feature === 'pickup')!;

  it('is not in use with no open order; open orders make it in use, a collected one does not', async () => {
    expect(await state()).toMatchObject({ enabled: true, in_use: false, usage: { open_now: 0, later_days: 0 } });
    const { data } = await place(null);
    expect(await state()).toMatchObject({ in_use: true, usage: { open_now: 1, later_days: 0, orders_30_days: 1 } });
    // Cancelled: no longer open.
    await db.exec(`UPDATE public.orders SET status = 'cancelled', cancelled_at = now()
                    WHERE id = (SELECT order_id FROM public.pickup_orders WHERE id = '${data!.pickup_id}')`);
    expect(await state()).toMatchObject({ in_use: false, usage: { open_now: 0, orders_30_days: 1 } });
  });

  it('counts the orders waiting for a later day, and is not "in use" once switched off', async () => {
    await saveAhead(3);
    expect((await place('2026-12-05 12:00:00+01')).error).toBeNull();
    expect((await place('2026-12-04 13:00:00+01')).error).toBeNull();
    expect(await state()).toMatchObject({ in_use: true, usage: { open_now: 2, later_days: 1 } });
    await as(db, MANAGER, `SELECT public.admin_set_feature('pickup', false, $1) AS r`, [key()]);
    expect(await state()).toMatchObject({ enabled: false, in_use: false });
  });
});

describe('order ahead', () => {
  const guest = () => as<{ max_days_ahead: number; today: string; slots: { start: string }[]; days: { date: string; slots: { start: string; available: boolean; full: boolean }[] }[] }>(
    db, null, `SELECT public.guest_get_pickup() AS r`);

  it('is today only by default: tomorrow is not offered and not accepted', async () => {
    const g = (await guest()).data!;
    expect(g).toMatchObject({ max_days_ahead: 0, days: [] });
    const r = await place('2026-12-05 12:00:00+01');
    expect(r.error?.message).toBe('Pickup slot unavailable');
  });

  it('lists the coming days that have slots, and accepts a slot of any of them', async () => {
    await saveAhead(7);
    // Sunday (7) has no window: it is not offered.
    await db.exec(`DELETE FROM public.pickup_hours WHERE day_of_week = 7`);
    const g = (await guest()).data!;
    expect(g.days.map((d) => d.date)).toEqual(['2026-12-05', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    expect(g.days[0].slots[0]).toMatchObject({ available: true, full: false });
    expect(g.days[0].slots).toHaveLength(48); // 08:00 to 20:00 in quarter hours

    const ok = await place('2026-12-11 18:30:00+01');
    expect(ok.error).toBeNull();
    expect(ok.data).toMatchObject({ asap: false, scheduled: true });
    expect(new Date(ok.data!.slot_start).toISOString()).toBe('2026-12-11T17:30:00.000Z');
    // A day beyond the allowed ones, a day with no window, a past slot, a time that is no slot.
    expect((await place('2026-12-12 12:00:00+01')).error?.message).toBe('Pickup slot unavailable');
    expect((await place('2026-12-06 12:00:00+01')).error?.message).toBe('Pickup slot unavailable');
    expect((await place('2026-12-03 12:00:00+01')).error?.message).toBe('Pickup slot unavailable');
    expect((await place('2026-12-05 12:07:00+01')).error?.message).toBe('Pickup slot unavailable');
  });

  it('keeps each day\'s capacity apart: a full slot tomorrow does not touch today\'s', async () => {
    await saveAhead(2);
    expect((await place('2026-12-05 12:00:00+01', '+387 61 111 111')).error).toBeNull();
    expect((await place('2026-12-05 12:00:00+01', '+387 61 222 222')).error).toBeNull();
    expect((await place('2026-12-05 12:00:00+01', '+387 61 333 333')).error?.message).toBe('Pickup slot full');
    expect((await place('2026-12-04 13:00:00+01', '+387 61 333 333')).error).toBeNull();
    const g = (await guest()).data!;
    expect(g.days[0].slots.find((s) => s.start === '2026-12-05T11:00:00+00:00' || new Date(s.start).toISOString() === '2026-12-05T11:00:00.000Z')).toMatchObject({ full: true, available: false });
  });

  it('holds the order until its day, then sends it to the kitchen at slot minus prep', async () => {
    await saveAhead(2);
    const { data } = await place('2026-12-05 12:00:00+01');
    expect(await orderOf(data!.pickup_id)).toMatchObject({ released: false, held_reason: 'pickup_scheduled' });
    await at(db, '2026-12-05 11:49');
    await db.query(`SELECT public.pickup_release_due('${VENUE}')`);
    expect(await orderOf(data!.pickup_id)).toMatchObject({ released: false });
    await at(db, '2026-12-05 11:50');
    await db.query(`SELECT public.pickup_release_due('${VENUE}')`);
    expect(await orderOf(data!.pickup_id)).toMatchObject({ released: true, held_reason: null });
  });

  it('is not cancelled by the nightly stale-order cleanup before its day, and not listed as needing attention', async () => {
    await saveAhead(7);
    const { data } = await place('2026-12-09 12:00:00+01');
    // The nightly cleanup, three days on (older than the 6-hour limit by placement time).
    await db.exec(`UPDATE public.orders SET created_at = now() - interval '3 days'
                    WHERE id = (SELECT order_id FROM public.pickup_orders WHERE id = '${data!.pickup_id}')`);
    await at(db, '2026-12-05 03:00');
    await db.exec(`SELECT set_config('tirumi.financial_ctx', '', false)`);
    const closed = await as<{ total: number }>(db, WAITER, `SELECT public.close_stale_orders() AS r`);
    expect(closed.error).toBeNull();
    expect(closed.data!.total).toBe(0);
    expect(await orderOf(data!.pickup_id)).toMatchObject({ status: 'pending' });
    const attention = await as<{ id: string }[]>(db, WAITER, `SELECT jsonb_agg(to_jsonb(a)) AS r FROM public.orders_needing_attention() a`);
    expect(attention.data ?? []).toHaveLength(0);
  });

  it('keeps counting an order for later days in the three-open-orders-per-phone limit', async () => {
    await saveAhead(7);
    for (const day of ['08', '09', '10']) expect((await place(`2026-12-${day} 12:00:00+01`, '+387 61 777 777')).error).toBeNull();
    expect((await place('2026-12-11 12:00:00+01', '+387 61 777 777')).error?.message).toBe('Pickup too many open orders');
  });

  it('is saved and read back by the admin (0 to 7), and refuses 8', async () => {
    const save = (days: number) => as<{ settings: { max_days_ahead: number } }>(db, MANAGER,
      `SELECT public.admin_save_pickup($1::jsonb, '[{"day_of_week":5,"opens_at":"08:00","closes_at":"20:00"}]'::jsonb, $2) AS r`,
      [JSON.stringify({ slot_minutes: 15, max_orders_per_slot: 2, lead_minutes: 15, prep_minutes: 10, require_phone: true, max_days_ahead: days }), key()]);
    expect((await save(5)).data!.settings.max_days_ahead).toBe(5);
    expect((await as<{ settings: { max_days_ahead: number } }>(db, MANAGER, `SELECT public.admin_get_pickup() AS r`)).data!.settings.max_days_ahead).toBe(5);
    expect((await save(8)).error?.message).toMatch(/order ahead 0 to 7/);
    expect((await as<{ settings: { max_days_ahead: number } }>(db, MANAGER, `SELECT public.admin_get_pickup() AS r`)).data!.settings.max_days_ahead).toBe(5);
  });
});
