/**
 * @vitest-environment node
 *
 * Phase 1 integration: the till (E) with stock counts (D)
 * (supabase/migrations/20261215000100_integration_till_stock.sql).
 * Only what the kitchen had not started goes back to the count, on a cancel
 * and on a void, and never twice.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';
import { as, key, order, seedMenuTime, BURGER, CAKE, MANAGER, VENUE, WAITER, type Db } from './d-harness';

let db: Db;
beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(() => seedMenuTime(db));

const setStock = (n: number) =>
  as(db, MANAGER, `SELECT public.admin_set_stock($1, $2, NULL, NULL, NULL, $3) AS r`, [CAKE, n, key()]);
const remaining = async () =>
  (await db.query<{ n: number | null }>(`SELECT remaining AS n FROM public.menu_item_stock WHERE menu_item_id = $1`, [CAKE])).rows[0]?.n ?? null;
const lineOf = async (orderId: string, item = CAKE) =>
  (await db.query<{ id: string }>(`SELECT id FROM public.order_items WHERE order_id = $1 AND menu_item_id = $2`, [orderId, item])).rows[0].id;
const startLine = async (lineId: string) => {
  await actAs(db, MANAGER);
  await db.query(`SELECT public.staff_bump_order_item($1, 'preparing')`, [lineId]);
  await actAs(db, null);
};

describe('cancelling an order', () => {
  it('gives back the portions of an order the kitchen had not started, once', async () => {
    await setStock(5);
    const placed = await order(db, [{ menu_item_id: CAKE, quantity: 2 }]);
    expect(await remaining()).toBe(3);
    const r = await as(db, WAITER, `SELECT public.cancel_order($1, 'Guest left') AS r`, [placed.data!.order_id]);
    expect(r.error).toBeNull();
    expect(await remaining()).toBe(5);
  });

  it('keeps the portions of a line the kitchen had started', async () => {
    await setStock(5);
    const placed = await order(db, [{ menu_item_id: CAKE, quantity: 2 }]);
    await startLine(await lineOf(placed.data!.order_id));
    const r = await as(db, MANAGER, `SELECT public.cancel_order($1, 'Burnt') AS r`, [placed.data!.order_id]);
    expect(r.error).toBeNull();
    expect(await remaining()).toBe(3);
  });
});

describe('voiding a line', () => {
  it('gives back what is voided from a pending line, and the rest when the order is then cancelled', async () => {
    await setStock(5);
    const placed = await order(db, [{ menu_item_id: CAKE, quantity: 3 }, { menu_item_id: BURGER, quantity: 1 }]);
    expect(await remaining()).toBe(2);
    const line = await lineOf(placed.data!.order_id);
    const v = await as(db, MANAGER, `SELECT public.void_order_line($1, 1, 'Mis-tap', $2) AS r`, [line, key()]);
    expect(v.error).toBeNull();
    expect(await remaining()).toBe(3);
    await as(db, MANAGER, `SELECT public.cancel_order($1, 'Guest left') AS r`, [placed.data!.order_id]);
    expect(await remaining()).toBe(5);
  });

  it('keeps the portions of a voided line the kitchen had started, also when that empties the order', async () => {
    await setStock(5);
    const placed = await order(db, [{ menu_item_id: CAKE, quantity: 2 }]);
    const line = await lineOf(placed.data!.order_id);
    await startLine(line);
    const v = await as<{ order_cancelled: boolean }>(db, MANAGER,
      `SELECT public.void_order_line($1, 2, 'Dropped', $2) AS r`, [line, key()]);
    expect(v.error).toBeNull();
    expect(v.data!.order_cancelled).toBe(true);
    expect(await remaining()).toBe(3);
  });

  it('works for a dish that is not counted, and where stock counting is off', async () => {
    const placed = await order(db, [{ menu_item_id: BURGER, quantity: 2 }]);
    const v = await as(db, MANAGER, `SELECT public.void_order_line($1, 1, 'Mis-tap', $2) AS r`,
      [await lineOf(placed.data!.order_id, BURGER), key()]);
    expect(v.error).toBeNull();
    await db.query(`UPDATE public.venue_features SET enabled = false WHERE venue_id = $1 AND feature = 'stock_86'`, [VENUE]);
    const again = await order(db, [{ menu_item_id: CAKE, quantity: 1 }]);
    const w = await as(db, MANAGER, `SELECT public.void_order_line($1, 1, 'Mis-tap', $2) AS r`,
      [await lineOf(again.data!.order_id), key()]);
    expect(w.error).toBeNull();
  });
});
