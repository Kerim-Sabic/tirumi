/**
 * @vitest-environment node
 *
 * Phase 1, workstream D: stock-based 86ing
 * (supabase/migrations/20261206000100_d_menu_time.sql). Counts, the order
 * trigger, sold out at 0, give-back on cancel and void (stock_restore, which
 * workstream E calls), the reset job, and who may do what.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import {
  BURGER, CAKE, MANAGER, OTHER_DISH, OTHER_MANAGER, OTHER_WAITER, SESSION_2, TOKEN_2, VENUE, WAITER,
  as, at, audits, events, key, order, orderable, seedMenuTime, type Db,
} from './d-harness';

let db: Db;

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(() => seedMenuTime(db));

type Stock = { remaining: number | null; reset_to: number | null; reset_policy: string; low_threshold: number | null;
  closed_by_stock: boolean; is_available: boolean; low_stock: boolean; orderable: boolean; replayed?: boolean };

const setStock = (who: string | null, item: string, remaining: number | null, opts: { reset_to?: number | null; policy?: string | null; low?: number | null } = {}, k = key()) =>
  as<Stock>(db, who, `SELECT public.admin_set_stock($1, $2, $3, $4, $5, $6) AS r`,
    [item, remaining, opts.reset_to ?? null, opts.policy ?? null, opts.low ?? null, k]);
const adjust = (who: string | null, item: string, delta: number, k = key()) =>
  as<Stock>(db, who, `SELECT public.staff_adjust_stock($1, $2, $3) AS r`, [item, delta, k]);
const remaining = async (item: string) =>
  (await db.query<{ n: number | null }>(`SELECT remaining AS n FROM public.menu_item_stock WHERE menu_item_id = $1`, [item])).rows[0]?.n ?? null;
const lineOf = async (orderId: string) =>
  (await db.query<{ id: string }>(`SELECT id FROM public.order_items WHERE order_id = $1`, [orderId])).rows[0].id;
const restore = (line: string, qty: number | null) =>
  db.query<{ r: Record<string, unknown> }>(`SELECT public.stock_restore($1, $2) AS r`, [line, qty]).then((x) => x.rows[0].r);

describe('admin_set_stock', () => {
  it('sets a count, audits "stock.set", replays, refuses a conflicting replay', async () => {
    const k = key();
    const { data, error } = await setStock(MANAGER, CAKE, 5, { reset_to: 8, policy: 'daily', low: 2 }, k);
    expect(error).toBeNull();
    expect(data).toMatchObject({ remaining: 5, reset_to: 8, reset_policy: 'daily', low_threshold: 2, low_stock: false, orderable: true });
    const audit = await audits(db, 'stock.set');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: CAKE, correlation_id: k, actor_user_id: MANAGER, venue_id: VENUE });
    expect((await setStock(MANAGER, CAKE, 5, { reset_to: 8, policy: 'daily', low: 2 }, k)).data).toMatchObject({ replayed: true });
    expect((await setStock(MANAGER, CAKE, 6, { reset_to: 8, policy: 'daily', low: 2 }, k)).error?.message).toBe('idempotency_conflict');
    expect(await audits(db, 'stock.set')).toHaveLength(1);
  });

  it('is for the restaurant\'s managers only', async () => {
    expect((await setStock(WAITER, CAKE, 5)).error?.message).toMatch(/do not work at this restaurant/);
    expect((await setStock(null, CAKE, 5)).error?.message).toMatch(/Sign in first/);
    expect((await setStock(OTHER_MANAGER, CAKE, 5)).error?.message).toMatch(/do not work at this restaurant/);
    expect((await setStock(MANAGER, OTHER_DISH, 5)).error?.message).toMatch(/do not work at this restaurant/);
    expect((await setStock(MANAGER, CAKE, 5, { policy: 'daily' })).error?.message).toMatch(/resets to/);
    expect((await setStock(MANAGER, CAKE, -1)).error?.message).toMatch(/below zero/);
    await db.exec('SET ROLE anon');
    try {
      await expect(db.query(`SELECT public.admin_set_stock('${CAKE}', 1, NULL, NULL, NULL, 'anon-key-0001')`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`SELECT public.stock_restore('${CAKE}', 1)`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`SELECT public.stock_daily_reset()`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
    await db.exec('SET ROLE authenticated');
    try {
      await expect(db.query(`SELECT public.stock_restore('${CAKE}', 1)`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
  });

  it('a count of 0 sells the dish out; a new count brings it back', async () => {
    await setStock(MANAGER, CAKE, 0);
    expect(await orderable(db, CAKE)).toBe(false);
    expect((await events(db, 'item.availability_changed')).map((e) => e.payload))
      .toEqual([{ menu_item_id: CAKE, available: false, until: null, reason: 'stock' }]);
    expect((await setStock(MANAGER, CAKE, 4)).data).toMatchObject({ is_available: true, closed_by_stock: false, orderable: true });
    expect((await events(db, 'item.availability_changed')).at(-1)!.payload).toMatchObject({ available: true, reason: 'stock' });
  });
});

describe('orders take from the count', () => {
  it('decrements; at 0 the dish is sold out with reason "stock" and an event', async () => {
    await setStock(MANAGER, CAKE, 3, { low: 2 });
    expect((await order(db, [{ menu_item_id: CAKE, quantity: 2 }, { menu_item_id: BURGER }])).error).toBeNull();
    expect(await remaining(CAKE)).toBe(1);
    expect(await events(db, 'item.availability_changed')).toHaveLength(0);

    // The guest menu says "1 left" when it is low.
    const guest = await as<{ items: { menu_item_id: string; remaining: number | null; low_stock: boolean }[] }>(db, null, `SELECT public.guest_get_menu_time() AS r`);
    expect(guest.data!.items.find((i) => i.menu_item_id === CAKE)).toMatchObject({ remaining: 1, low_stock: true });

    expect((await order(db, [{ menu_item_id: CAKE }])).error).toBeNull();
    expect(await remaining(CAKE)).toBe(0);
    const { rows } = await db.query<{ is_available: boolean; closed_by_stock: boolean }>(
      `SELECT mi.is_available, s.closed_by_stock FROM public.menu_items mi JOIN public.menu_item_stock s ON s.menu_item_id = mi.id WHERE mi.id = $1`, [CAKE]);
    expect(rows[0]).toEqual({ is_available: false, closed_by_stock: true });
    expect((await events(db, 'item.availability_changed')).map((e) => [e.payload, e.venue_id]))
      .toEqual([[{ menu_item_id: CAKE, available: false, until: null, reason: 'stock' }, VENUE]]);
    const after = await as<{ items: { menu_item_id: string; reason: string | null; orderable: boolean }[] }>(db, null, `SELECT public.guest_get_menu_time() AS r`);
    expect(after.data!.items.find((i) => i.menu_item_id === CAKE)).toMatchObject({ reason: 'stock', orderable: false });

    const refused = await order(db, [{ menu_item_id: CAKE }]);
    expect(refused.error?.message).toBe('Unavailable: Lava Cake');
    expect(JSON.parse(refused.error!.detail!)).toEqual([CAKE]);
  });

  it('refuses an order for more than is left, with the sold-out error shape, and takes nothing', async () => {
    await setStock(MANAGER, CAKE, 2);
    const refused = await order(db, [{ menu_item_id: BURGER }, { menu_item_id: CAKE, quantity: 3 }]);
    expect(refused.error?.message).toBe('Unavailable: Lava Cake');
    expect(refused.error?.code).toBe('P0002');
    expect(JSON.parse(refused.error!.detail!)).toEqual([CAKE]);
    expect(await remaining(CAKE)).toBe(2);
    expect((await db.query(`SELECT count(*)::int AS n FROM public.orders`)).rows[0]).toEqual({ n: 0 });
  });

  it('two orders for the last portion: one gets it, the other is refused', async () => {
    // PGlite runs one connection, so the two arrive one after the other; on
    // Postgres the row lock in take_menu_item_stock makes the second wait and
    // then re-check "remaining >= quantity", with the same outcome.
    await setStock(MANAGER, CAKE, 1);
    const first = await order(db, [{ menu_item_id: CAKE }]);
    const second = await order(db, [{ menu_item_id: CAKE }], SESSION_2, TOKEN_2);
    expect(first.error).toBeNull();
    expect(second.error?.message).toBe('Unavailable: Lava Cake');
    expect(await remaining(CAKE)).toBe(0);
    expect((await db.query(`SELECT count(*)::int AS n FROM public.order_items WHERE menu_item_id = $1`, [CAKE])).rows[0]).toEqual({ n: 1 });
  });

  it('does nothing where the venue has stock_86 off, or for a dish that is not counted', async () => {
    await setStock(MANAGER, CAKE, 1);
    await db.exec(`UPDATE public.venue_features SET enabled = false WHERE feature = 'stock_86'`);
    expect((await order(db, [{ menu_item_id: CAKE, quantity: 3 }])).error).toBeNull();
    expect(await remaining(CAKE)).toBe(1);
    expect((await order(db, [{ menu_item_id: BURGER, quantity: 5 }])).error).toBeNull();
  });
});

describe('giving stock back', () => {
  it('a cancelled order gives back its lines and reopens a dish stock had closed', async () => {
    await setStock(MANAGER, CAKE, 2);
    const placed = await order(db, [{ menu_item_id: CAKE, quantity: 2 }]);
    expect(await orderable(db, CAKE)).toBe(false);
    const cancelled = await as(db, WAITER, `SELECT public.cancel_order($1, 'Guest left') AS r`, [placed.data!.order_id]);
    expect(cancelled.error).toBeNull();
    expect(await remaining(CAKE)).toBe(2);
    expect(await orderable(db, CAKE)).toBe(true);
    expect((await events(db, 'item.availability_changed')).map((e) => [e.payload.available, e.payload.reason]))
      .toEqual([[false, 'stock'], [true, 'stock']]);
    // E's cancel_order will also call stock_restore: nothing is given back twice.
    expect(await restore(await lineOf(placed.data!.order_id), 2)).toMatchObject({ restored: 0 });
    expect(await remaining(CAKE)).toBe(2);
  });

  it('stock_restore(_order_item_id uuid, _quantity integer): capped, once, and only into the same count', async () => {
    const { rows: sig } = await db.query<{ p: string | null }>(`SELECT to_regprocedure('public.stock_restore(uuid,integer)')::text AS p`);
    expect(sig[0].p).toBe('stock_restore(uuid,integer)');

    await setStock(MANAGER, CAKE, 5);
    const placed = await order(db, [{ menu_item_id: CAKE, quantity: 3 }]);
    const line = await lineOf(placed.data!.order_id);
    expect(await restore(line, 1)).toMatchObject({ restored: 1, remaining: 3, reopened: false });
    expect(await restore(line, 5)).toMatchObject({ restored: 2, remaining: 5 });
    expect(await restore(line, 1)).toMatchObject({ restored: 0, reason: 'nothing_left_to_restore' });

    const again = await order(db, [{ menu_item_id: CAKE, quantity: 2 }]);
    await setStock(MANAGER, CAKE, 10); // a new count: yesterday's portion is not added to it
    expect(await restore(await lineOf(again.data!.order_id), 2)).toMatchObject({ restored: 0, reason: 'counted_again_since' });
    expect(await remaining(CAKE)).toBe(10);

    const burger = await order(db, [{ menu_item_id: BURGER }]);
    expect(await restore(await lineOf(burger.data!.order_id), 1)).toMatchObject({ restored: 0, reason: 'not_counted' });
  });

  it('does not switch on a dish a person switched off', async () => {
    await setStock(MANAGER, CAKE, 1);
    const placed = await order(db, [{ menu_item_id: CAKE }]);
    // The kitchen switches it off itself, in the menu editor: now a person owns the "off".
    await db.exec(`UPDATE public.menu_items SET is_available = true WHERE id = '${CAKE}'`);
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${CAKE}'`);
    expect(await restore(await lineOf(placed.data!.order_id), 1)).toMatchObject({ restored: 1, reopened: false });
    expect(await orderable(db, CAKE)).toBe(false);
  });
});

describe('staff_adjust_stock', () => {
  it('+/- by any staff of the restaurant; at 0 sold out, above 0 back; audit "stock.adjusted"', async () => {
    await setStock(MANAGER, CAKE, 1);
    const k = key();
    expect((await adjust(WAITER, CAKE, -1, k)).data).toMatchObject({ remaining: 0, orderable: false, closed_by_stock: true });
    expect((await adjust(WAITER, CAKE, -1, k)).data).toMatchObject({ replayed: true });
    expect((await adjust(WAITER, CAKE, 1, k)).error?.message).toBe('idempotency_conflict');
    expect((await adjust(WAITER, CAKE, -5)).data).toMatchObject({ remaining: 0 });
    expect((await adjust(WAITER, CAKE, 3)).data).toMatchObject({ remaining: 3, orderable: true });
    expect((await audits(db, 'stock.adjusted')).map((a) => a.actor_user_id)).toEqual([WAITER, WAITER, WAITER]);
    expect((await events(db, 'item.availability_changed')).map((e) => [e.payload.available, e.payload.reason, e.idempotency_key]))
      .toEqual([[false, 'stock', k], [true, 'stock', expect.any(String)]]);
  });

  it('refuses a dish that is not counted, another restaurant, and guests', async () => {
    expect((await adjust(WAITER, BURGER, 1)).error?.message).toMatch(/not counted/);
    await setStock(MANAGER, CAKE, 1);
    expect((await adjust(OTHER_WAITER, CAKE, 1)).error?.message).toMatch(/do not work at this restaurant/);
    expect((await adjust(null, CAKE, 1)).error?.message).toMatch(/Sign in first/);
    expect((await adjust(WAITER, CAKE, 0)).error?.message).toMatch(/whole number/);
  });

  it('"on" from the kitchen brings back a dish sold out by stock (the count stops)', async () => {
    await setStock(MANAGER, CAKE, 0);
    const { data } = await as<Record<string, unknown>>(db, WAITER, `SELECT public.staff_set_item_availability($1, 'on', $2) AS r`, [CAKE, key()]);
    expect(data).toMatchObject({ available: true, orderable: true });
    expect(await remaining(CAKE)).toBeNull();
  });
});

describe('stock_daily_reset and the job', () => {
  const reset = async () => (await db.query<{ r: { reset: number; reopened: number; business_day: string } }>(`SELECT public.stock_daily_reset() AS r`)).rows[0].r;

  it('runs once per business day', async () => {
    await at(db, '2026-12-04 10:00');
    await setStock(MANAGER, CAKE, 1, { reset_to: 6, policy: 'daily' });
    await order(db, [{ menu_item_id: CAKE }]);
    expect(await orderable(db, CAKE)).toBe(false);
    // Set today: nothing to reset until the next business day.
    expect(await reset()).toMatchObject({ reset: 0, business_day: '2026-12-04' });
    await at(db, '2026-12-05 03:00'); // still the 4th's business day
    expect(await reset()).toMatchObject({ reset: 0 });
    await at(db, '2026-12-05 05:10');
    expect(await reset()).toMatchObject({ reset: 1, reopened: 1, business_day: '2026-12-05' });
    expect(await remaining(CAKE)).toBe(6);
    expect(await orderable(db, CAKE)).toBe(true);
    await order(db, [{ menu_item_id: CAKE, quantity: 2 }]);
    expect(await reset()).toMatchObject({ reset: 0 });
    expect(await remaining(CAKE)).toBe(4);
    const audit = await audits(db, 'stock.reset');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: VENUE, after_state: { business_day: '2026-12-05', dishes: 1 } });
  });

  it('"service" counts also reset when one of the venue\'s dayparts starts', async () => {
    await as(db, MANAGER, `SELECT public.admin_save_daypart($1::jsonb, $2) AS r`,
      [JSON.stringify({ name: 'Dinner', starts_at: '18:00', ends_at: '23:00', item_ids: [] }), key()]);
    await at(db, '2026-12-04 12:00');
    await setStock(MANAGER, CAKE, 1, { reset_to: 4, policy: 'service' });
    await order(db, [{ menu_item_id: CAKE }]);
    await at(db, '2026-12-04 17:59');
    expect(await reset()).toMatchObject({ reset: 0 });
    await at(db, '2026-12-04 18:05');
    expect(await reset()).toMatchObject({ reset: 1 });
    expect(await remaining(CAKE)).toBe(4);
    await at(db, '2026-12-04 19:00');
    expect(await reset()).toMatchObject({ reset: 0 });
  });

  it('has its own pg_cron job where pg_cron exists, and none here', async () => {
    const sql = (await import('node:fs')).readFileSync(
      (await import('node:path')).join(__dirname, '..', 'migrations', '20261206000100_d_menu_time.sql'), 'utf8');
    expect(sql).toMatch(/cron\.schedule\('tirumi-stock-reset'/);
    expect(sql).not.toMatch(/tirumi-daily-maintenance'/);
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM pg_extension WHERE extname = 'pg_cron'`);
    expect(rows[0].n).toBe(0);
  });
});
