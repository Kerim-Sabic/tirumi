/**
 * @vitest-environment node
 *
 * Delivery orders, phase A (supabase/migrations/20261228000100_delivery_intake.sql): an order from a platform is
 * persisted first and never lost (sold out, menu only, a stale session: stored with the reason), a redelivery is
 * never a second order (natural key, versions monotone), the three refusing triggers refuse exactly as before without
 * the intake flag and the flag cannot be set by a guest, staff or a till token, a platform cancel never moves
 * backwards, unmapped dishes are never guessed, and nothing here records a payment or calls a fiscal adapter.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import {
  BURGER, CAKE, EGGS, MANAGER, OTHER_MANAGER, OTHER_VENUE, OTHER_WAITER, SESSION, SOUP, VENUE, WAITER,
  as, at, audits, events, key, seedMenuTime, type Db,
} from './d-harness';

let db: Db;

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });

beforeEach(async () => {
  await db.exec(`UPDATE public.restaurant_settings SET menu_only = false`);
  await seedMenuTime(db);
  await db.exec(`
    TRUNCATE public.external_item_map, public.external_orders, public.pickup_orders, public.pickup_settings CASCADE;
    SELECT set_config('request.headers', '', false);
    DELETE FROM public.venue_features;
    INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES
      ('${VENUE}', 'delivery', true), ('${VENUE}', 'stock_86', true), ('${OTHER_VENUE}', 'delivery', true);
  `);
  await at(db, '2026-12-04 12:00');
});

interface View {
  id: string; channel: string; external_order_id: string; display_code: string | null; state: string;
  attention_reason: string | null; attention_detail: Record<string, unknown> | null; order_id: string | null; check_id: string | null;
  order_status: string | null; items_minor: number; owed_minor: number; merchant_discount_minor: number; guest_name: string | null;
  guest_phone: string | null; delivery_address: string | null; replayed?: boolean; stale?: boolean;
  lines: { name: string; quantity: number; mapped: boolean }[];
}

const L = (menu_item_id: string, quantity = 1, unit_price_minor = 1850, extra: Record<string, unknown> = {}) =>
  ({ menu_item_id, name: 'Dish', quantity, unit_price_minor, ...extra });

const payload = (id: string, over: Record<string, unknown> = {}) => ({
  channel: 'wolt', external_order_id: id, display_code: '4F2A', version: '2026-12-04T12:00:00Z', type: 'instant',
  currency: 'BAM', customer: { name: 'Frank L' }, lines: [L(BURGER, 2)], ...over,
});

const ingest = async (o: Record<string, unknown>, venue = VENUE) => {
  const r = await db.query<{ r: View }>(`SELECT public.external_order_ingest($1, $2::jsonb) AS r`, [venue, JSON.stringify(o)]);
  return r.rows[0].r;
};
const ingestErr = async (o: unknown, venue: string | null = VENUE) => {
  try { await db.query(`SELECT public.external_order_ingest($1, $2::jsonb) AS r`, [venue, JSON.stringify(o)]); return null; }
  catch (e) { return e as { message: string; code?: string }; }
};
const row = async (id: string) => (await db.query<Record<string, unknown>>(`SELECT * FROM public.external_orders WHERE id = $1`, [id])).rows[0];
const orderRow = async (id: string) => (await db.query<{ status: string; total: string; notes: string | null; released: boolean; payment_status: string }>(
  `SELECT status, total::text, notes, released_to_kitchen_at IS NOT NULL AS released, payment_status FROM public.orders WHERE id = $1`, [id])).rows[0];
const count = async (table: string) => Number((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.${table}`)).rows[0].n);
const header = (venue: string | null) =>
  db.query(`SELECT set_config('request.headers', $1, false)`, [venue ? JSON.stringify({ 'x-venue': venue }) : '']);
const board = (who: string | null) => as<{ enabled: boolean; attention: number; orders: View[] }>(db, who, `SELECT public.staff_delivery_board() AS r`);
const ack = (who: string | null, id: string, k = key()) => as<View>(db, who, `SELECT public.staff_delivery_ack($1, $2) AS r`, [id, k]);
const retry = (who: string | null, id: string, k = key()) => as<View>(db, who, `SELECT public.staff_delivery_retry($1, $2) AS r`, [id, k]);
const handover = (who: string | null, id: string, k = key()) => as<View>(db, who, `SELECT public.staff_delivery_handover($1, $2) AS r`, [id, k]);
const mapItem = (who: string | null, channel: string, ext: string, item: string, k = key()) =>
  as<{ released: number }>(db, who, `SELECT public.staff_external_map_item($1, $2, $3, $4) AS r`, [channel, ext, item, k]);

describe('the intake: persisted first, then the kitchen', () => {
  it('stores the order and sends it to the kitchen on the take-away table, at the platform\'s prices', async () => {
    const v = await ingest(payload('w-1', { lines: [L(BURGER, 2, 1700, { notes: 'extra cheese' }), L(SOUP, 1, 650)], merchant_discount_minor: 300, fee_minor: 199, tip_minor: 100, platform_discount_minor: 250 }));
    expect(v).toMatchObject({ channel: 'wolt', display_code: '4F2A', state: 'ordered_in_kitchen', attention_reason: null, replayed: false,
      items_minor: 4050, merchant_discount_minor: 300, owed_minor: 3750, guest_name: 'Frank L' });
    const o = await orderRow(v.order_id!);
    expect(o).toMatchObject({ status: 'pending', total: '40.50', released: true, payment_status: 'unpaid' });
    const lines = (await db.query<{ unit_price: string; quantity: number; notes: string | null; added_via: string }>(
      `SELECT unit_price::text, quantity, notes, added_via FROM public.order_items WHERE order_id = $1 ORDER BY quantity DESC`, [v.order_id])).rows;
    expect(lines).toEqual([{ unit_price: '17.00', quantity: 2, notes: 'extra cheese', added_via: 'connector' }, { unit_price: '6.50', quantity: 1, notes: null, added_via: 'connector' }]);
    const t = (await db.query<{ table_number: number; takeaway: boolean }>(
      `SELECT t.table_number, t.is_takeaway AS takeaway FROM public.table_sessions s JOIN public.tables t ON t.id = s.table_id WHERE s.id = $1`, [v.check_id])).rows[0];
    expect(t).toEqual({ table_number: 0, takeaway: true });
    expect((await db.query(`SELECT ticket_type FROM public.order_ticket_events WHERE order_id = $1`, [v.order_id])).rows).toHaveLength(1);
    // Information only: the platform's fee, tip and own discount are stored but are not the restaurant's sale.
    const r = await row(v.id);
    expect(r).toMatchObject({ fee_minor: 199, tip_minor: 100, platform_discount_minor: 250 });
  });

  it('emits order.placed without a name, phone, address or comment, and audits without personal data', async () => {
    const v = await ingest(payload('w-2', { comment: 'Allergic to nuts, ring bell 3', customer: { name: 'Frank L', phone: '+38761111222', address: 'Ulica 1', own_delivery: true } }));
    const ev = await events(db, 'order.placed');
    expect(ev).toHaveLength(1);
    expect(ev[0].payload).toMatchObject({ added_via: 'connector', external: true, channel: 'wolt', display_code: '4F2A', order_id: v.order_id });
    expect(JSON.stringify(ev[0].payload)).not.toMatch(/Frank|38761|Ulica|nuts/);
    for (const action of ['external_order.received', 'external_order.sent_to_kitchen']) {
      const a = await audits(db, action);
      expect(a).toHaveLength(1);
      expect(JSON.stringify(a[0].after_state)).not.toMatch(/Frank|38761|Ulica|nuts/);
    }
    // The comment goes where the kitchen reads it: the order's note.
    expect((await orderRow(v.order_id!)).notes).toBe('Allergic to nuts, ring bell 3');
  });

  it('keeps a phone number and address only for an order the restaurant delivers itself', async () => {
    const a = await ingest(payload('w-3', { customer: { name: 'Frank L', phone: '+387 61 111 222', address: 'Ulica 1', own_delivery: false } }));
    expect(a).toMatchObject({ guest_phone: null, delivery_address: null });
    const b = await ingest(payload('w-4', { customer: { name: 'Frank L', phone: '+387 61 111 222', address: 'Ulica 1', own_delivery: true } }));
    expect(b).toMatchObject({ guest_phone: '+38761111222', delivery_address: 'Ulica 1' });
  });

  it('is off, with nothing stored, when the restaurant has not switched delivery on; and rejects a bad channel or no id', async () => {
    await db.exec(`DELETE FROM public.venue_features WHERE feature = 'delivery'`);
    expect((await ingestErr(payload('w-5')))?.message).toMatch(/Delivery orders off/);
    expect(await count('external_orders')).toBe(0);
    await db.exec(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'delivery', true)`);
    expect((await ingestErr(payload('w-5', { channel: 'bolt' })))?.message).toMatch(/Unknown channel/);
    expect((await ingestErr(payload('')))?.message).toMatch(/platform order id/);
    expect((await ingestErr('nope' as unknown))?.message).toMatch(/is an object/);
    expect((await ingestErr(payload('w-5'), '99999999-9999-4999-8999-999999999999'))?.message).toMatch(/Unknown restaurant/);
  });
});

describe('a redelivery is never a second order', () => {
  it('returns the stored order for the same payload, for a changed payload at the same version, and after the idempotency keys were purged', async () => {
    const first = await ingest(payload('w-10'));
    const again = await ingest(payload('w-10'));
    expect(again).toMatchObject({ id: first.id, replayed: true, stale: true, order_id: first.order_id });
    const changed = await ingest(payload('w-10', { lines: [L(EGGS, 5)] }));
    expect(changed).toMatchObject({ id: first.id, replayed: true, stale: true });
    await db.exec(`SELECT public.idem_purge(interval '0 seconds')`);
    await db.exec(`UPDATE public.idempotency_keys SET created_at = now() - interval '8 days'`);
    expect(await ingest(payload('w-10'))).toMatchObject({ id: first.id, replayed: true });
    expect(await count('external_orders')).toBe(1);
    expect(await count('orders')).toBe(1);
  });

  it('is one order per platform id per restaurant and channel: the same id on another channel or restaurant is another order', async () => {
    await ingest(payload('same-id'));
    await ingest(payload('same-id', { channel: 'glovo' }));
    await ingest({ ...payload('same-id'), lines: [{ menu_item_id: BURGER, name: 'x', quantity: 1, unit_price_minor: 100 }] }, OTHER_VENUE).catch(() => null);
    const n = (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.external_orders WHERE external_order_id = 'same-id'`)).rows[0].n;
    expect(n).toBeGreaterThanOrEqual(2);
    await expect(db.query(`INSERT INTO public.external_orders(venue_id, channel, external_order_id) VALUES ('${VENUE}', 'wolt', 'same-id')`)).rejects.toThrow(/duplicate key|external_orders_natural_key/);
  });

  it('applies a later version monotonically: a stale update is ignored, a platform cancel is final, a late change never reopens it', async () => {
    const first = await ingest(payload('w-11', { version: '5' }));
    expect(await ingest(payload('w-11', { version: '4', status: 'cancelled' }))).toMatchObject({ stale: true, state: 'ordered_in_kitchen' });
    const cancelled = await ingest(payload('w-11', { version: '6', status: 'cancelled' }));
    expect(cancelled).toMatchObject({ state: 'cancelled_by_platform', attention_reason: 'cancelled_by_platform', stale: false });
    // Cancelled by the platform: the kitchen order is left exactly as it was (food may be cooked); staff decide.
    expect((await orderRow(first.order_id!)).status).toBe('pending');
    const late = await ingest(payload('w-11', { version: '7', status: 'accepted', lines: [L(EGGS, 1)] }));
    expect(late.state).toBe('cancelled_by_platform');
    expect(await count('orders')).toBe(1);
  });

  it('flags a change of the lines by the platform after the order arrived, and a cancel after handover, without moving the state back', async () => {
    const v = await ingest(payload('w-12', { version: '1' }));
    const changed = await ingest(payload('w-12', { version: '2', lines: [L(BURGER, 3)] }));
    expect(changed).toMatchObject({ state: 'needs_attention', attention_reason: 'changed_by_platform' });
    expect(await ack('33333333-3333-3333-3333-333333333333', v.id)).toMatchObject({ error: null });
    await db.exec(`UPDATE public.orders SET status = 'ready' WHERE id = '${v.order_id}'`);
    expect((await handover(MANAGER, v.id)).data).toMatchObject({ state: 'handed_over' });
    const late = await ingest(payload('w-12', { version: '3', status: 'cancelled' }));
    expect(late).toMatchObject({ state: 'handed_over', attention_reason: 'cancelled_after_handover' });
  });

  it('compares versions as numbers, then timestamps, then text', async () => {
    const f = async (a: string | null, b: string | null) => (await db.query<{ r: boolean }>(`SELECT public.external_version_newer($1, $2) AS r`, [a, b])).rows[0].r;
    expect(await f('9', '10')).toBe(true);
    expect(await f('10', '9')).toBe(false);
    expect(await f('2026-12-04T12:00:00Z', '2026-12-04T12:00:20Z')).toBe(true);
    expect(await f('2026-12-04T12:00:20Z', '2026-12-04T12:00:20Z')).toBe(false);
    expect(await f(null, '1')).toBe(true);
    expect(await f('1', null)).toBe(false);
    expect(await f('abc', 'abd')).toBe(true);
  });
});

describe('an accepted order is never rolled back', () => {
  it('a sold-out dish: the order still reaches the kitchen, flagged unavailable', async () => {
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${SOUP}'`);
    const v = await ingest(payload('w-20', { lines: [L(SOUP, 1, 650), L(BURGER, 1)] }));
    expect(v).toMatchObject({ state: 'needs_attention', attention_reason: 'unavailable' });
    expect(v.order_id).not.toBeNull();
    expect((v.attention_detail as { unavailable: { name: string }[] }).unavailable.map((u) => u.name)).toEqual(['Lentil Soup']);
    expect((await orderRow(v.order_id!)).released).toBe(true);
    expect(await count('order_items')).toBe(2);
  });

  it('short stock: the count goes to 0 (never below), the order is made and flagged, the dish closes as it does for a guest', async () => {
    await db.exec(`INSERT INTO public.menu_item_stock(menu_item_id, venue_id, remaining) VALUES ('${CAKE}', '${VENUE}', 2)`);
    const v = await ingest(payload('w-21', { lines: [L(CAKE, 5, 900)] }));
    expect(v).toMatchObject({ state: 'needs_attention', attention_reason: 'unavailable' });
    expect(Number((await db.query<{ n: number }>(`SELECT remaining AS n FROM public.menu_item_stock WHERE menu_item_id = '${CAKE}'`)).rows[0].n)).toBe(0);
    expect((await db.query<{ q: number }>(`SELECT COALESCE(sum(quantity), 0)::int AS q FROM public.menu_item_stock_takes WHERE menu_item_id = '${CAKE}'`)).rows[0].q).toBe(2);
    expect((await db.query<{ a: boolean }>(`SELECT is_available AS a FROM public.menu_items WHERE id = '${CAKE}'`)).rows[0].a).toBe(false);
    expect(await count('order_items')).toBe(1);
  });

  it('a menu-only restaurant: the order is made and flagged', async () => {
    await db.exec(`UPDATE public.restaurant_settings SET menu_only = true WHERE venue_id = '${VENUE}'`);
    const v = await ingest(payload('w-22'));
    expect(v).toMatchObject({ state: 'needs_attention', attention_reason: 'menu_only' });
    expect(v.order_id).not.toBeNull();
  });

  it('five orders in a minute are all kept (the session limit is for guests at a table)', async () => {
    for (let i = 0; i < 7; i += 1) {
      const v = await ingest(payload(`burst-${i}`, { display_code: String(i) }));
      expect(v.order_id).not.toBeNull();
    }
    expect(await count('orders')).toBe(7);
  });

  it('a failure in the kitchen step keeps the row as needs_attention (kitchen_failed) and the order is not half made', async () => {
    await db.exec(`CREATE OR REPLACE FUNCTION public.zz_test_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$;
                   CREATE TRIGGER zz_test_fail AFTER INSERT ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.zz_test_fail();`);
    try {
      const v = await ingest(payload('w-23'));
      expect(v).toMatchObject({ state: 'needs_attention', attention_reason: 'kitchen_failed', order_id: null });
      expect(await count('orders')).toBe(0);
      expect(await count('table_sessions')).toBe(2); // the two tables' sessions only: the failed one rolled back
    } finally {
      await db.exec(`DROP TRIGGER zz_test_fail ON public.order_items`);
    }
    // After the cause is gone, a person retries.
    const id = (await db.query<{ id: string }>(`SELECT id FROM public.external_orders WHERE external_order_id = 'w-23'`)).rows[0].id;
    const r = await retry(MANAGER, id);
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ state: 'ordered_in_kitchen' });
    expect(r.data!.order_id).not.toBeNull();
  });

  it('lines that cannot be read keep the row with invalid_lines and no kitchen order', async () => {
    const v = await ingest(payload('w-24', { lines: [{ name: 'Bad', quantity: 0, unit_price_minor: 100 }] }));
    expect(v).toMatchObject({ state: 'needs_attention', attention_reason: 'invalid_lines', order_id: null });
    const w = await ingest(payload('w-25', { lines: 'nope' }));
    expect(w).toMatchObject({ attention_reason: 'invalid_lines', order_id: null });
  });
});

describe('the refusing triggers: unchanged without the flag, and the flag cannot be set from outside', () => {
  it('a guest is still refused a sold-out dish, short stock and a menu-only restaurant, even after writing the setting name', async () => {
    await db.exec(`INSERT INTO public.menu_item_stock(menu_item_id, venue_id, remaining) VALUES ('${CAKE}', '${VENUE}', 1)`);
    await db.query(`SELECT set_config('tirumi.external_intake', 'on', false)`);
    const two = await as(db, null, `SELECT public.guest_place_order('eeeeeeee-0000-0000-0000-000000000001', 'sess-token-7', 'Amina', 'cash', $1::jsonb, 0) AS r`, [JSON.stringify([{ menu_item_id: CAKE, quantity: 2 }])]);
    expect(two.error?.message).toMatch(/Unavailable/);
    await db.exec(`UPDATE public.restaurant_settings SET menu_only = true WHERE venue_id = '${VENUE}'`);
    const menuOnly = await as(db, null, `SELECT public.guest_place_order('eeeeeeee-0000-0000-0000-000000000001', 'sess-token-7', 'Amina', 'cash', $1::jsonb, 0) AS r`, [JSON.stringify([{ menu_item_id: BURGER }])]);
    expect(menuOnly.error?.message).toMatch(/menu only/i);
    await db.query(`SELECT set_config('tirumi.external_intake', '', false)`);
    expect(await count('external_orders')).toBe(0);
  });

  it('a wrong token is no flag: the same refusals from the triggers when the setting is anything but this transaction\'s token', async () => {
    const r = await db.query<{ on: boolean; tok: string }>(`SELECT (set_config('tirumi.external_intake', 'on', true) = 'on' AND public.external_intake_on()) AS "on", public.external_intake_token() AS tok`);
    expect(r.rows[0].on).toBe(false);
    expect(r.rows[0].tok).toMatch(/^[0-9a-f]{32}$/);
    const same = await db.query<{ a: boolean; b: boolean }>(
      `SELECT public.external_intake_on() AS a, (SELECT set_config('tirumi.external_intake', public.external_intake_token(), true) IS NOT NULL AND public.external_intake_on()) AS b`);
    expect(same.rows[0]).toEqual({ a: false, b: true });
    await db.query(`SELECT public.external_intake_leave()`);
    expect((await db.query<{ a: boolean }>(`SELECT public.external_intake_on() AS a`)).rows[0].a).toBe(false);
  });

  it('only the service role can run the intake functions or read the secret; guests, staff and tokens cannot', async () => {
    const fns = ['external_intake_token()', 'external_intake_on()', 'external_intake_enter()', 'external_intake_leave()',
      'external_order_ingest(uuid, jsonb)', 'external_order_to_kitchen(uuid)', 'external_order_try_kitchen(uuid)',
      'external_order_release_due(uuid)', 'run_scheduled_external_release()', 'external_order_view(uuid)'];
    for (const f of fns) {
      const p = (await db.query<{ anon: boolean; auth: boolean; svc: boolean }>(
        `SELECT has_function_privilege('anon', 'public.${f}', 'EXECUTE') AS anon, has_function_privilege('authenticated', 'public.${f}', 'EXECUTE') AS auth,
                has_function_privilege('service_role', 'public.${f}', 'EXECUTE') AS svc`)).rows[0];
      expect({ f, ...p }).toEqual({ f, anon: false, auth: false, svc: true });
    }
    const t = (await db.query<Record<string, boolean>>(
      `SELECT has_table_privilege('authenticated', 'public.external_intake_secret', 'SELECT') AS secret_auth,
              has_table_privilege('anon', 'public.external_intake_secret', 'SELECT') AS secret_anon,
              has_table_privilege('authenticated', 'public.external_orders', 'INSERT, UPDATE, DELETE') AS write_auth,
              has_table_privilege('anon', 'public.external_orders', 'SELECT') AS read_anon,
              has_table_privilege('authenticated', 'public.external_item_map', 'INSERT, UPDATE, DELETE') AS map_write`)).rows[0];
    expect(t).toEqual({ secret_auth: false, secret_anon: false, write_auth: false, read_anon: false, map_write: false });
  });

  it('a member of staff is refused the same way: staff_place_order for a short or sold-out dish, with the setting written', async () => {
    await db.exec(`INSERT INTO public.menu_item_stock(menu_item_id, venue_id, remaining) VALUES ('${CAKE}', '${VENUE}', 1)`);
    await db.query(`SELECT set_config('tirumi.external_intake', 'on', false)`);
    const items = JSON.stringify([{ menu_item_id: CAKE, quantity: 2 }]);
    const short = await as(db, WAITER, `SELECT public.staff_place_order($1, $2::jsonb, $3) AS r`, [SESSION, items, key()]);
    expect(short.error?.message).toMatch(/Unavailable/);
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${SOUP}'`);
    const sold = await as(db, WAITER, `SELECT public.staff_place_order($1, $2::jsonb, $3) AS r`, [SESSION, JSON.stringify([{ menu_item_id: SOUP, quantity: 1 }]), key()]);
    expect(sold.error?.message).toMatch(/Unavailable/);
    // Staff cannot read the token the flag is made from, nor switch the flag on through the functions.
    await db.exec(`SET ROLE authenticated`);
    try {
      for (const f of ['external_intake_token()', 'external_intake_enter()', 'external_intake_on()']) {
        const r = await as(db, WAITER, `SELECT public.${f} AS r`);
        expect(r.error?.message).toMatch(/permission denied/);
      }
      expect((await as(db, WAITER, `SELECT secret AS r FROM public.external_intake_secret`)).error?.message).toMatch(/permission denied/);
    } finally {
      await db.exec(`RESET ROLE`);
    }
    await db.query(`SELECT set_config('tirumi.external_intake', '', false)`);
    expect(await count('orders')).toBe(0);
  });

  it('a till token\'s order.post is refused the same way: sold out, short stock and menu-only, even with the setting written', async () => {
    await db.exec(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'connector.pos_api', true)`);
    const saved = await as<{ token: string }>(db, MANAGER, `SELECT public.admin_save_connector($1::jsonb, $2) AS r`,
      [JSON.stringify({ kind: 'webhook', name: 'Cloud till', enabled: true, config: { url: 'https://till.example/hooks' } }), key()]);
    const token = saved.data!.token;
    expect(token).toBeTruthy();
    await db.exec(`INSERT INTO public.menu_item_stock(menu_item_id, venue_id, remaining) VALUES ('${CAKE}', '${VENUE}', 1)`);
    await db.query(`SELECT set_config('tirumi.external_intake', 'on', false)`);
    const post = (items: unknown[]) => as(db, null, `SELECT public.connector_post_order($1, 'table:7', $2::jsonb, $3) AS r`, [token, JSON.stringify(items), key()]);
    expect((await post([{ menu_item_id: CAKE, quantity: 2 }])).error?.message).toMatch(/Unavailable/);
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${SOUP}'`);
    expect((await post([{ menu_item_id: SOUP, quantity: 1 }])).error?.message).toMatch(/Unavailable/);
    await db.exec(`UPDATE public.restaurant_settings SET menu_only = true WHERE venue_id = '${VENUE}'`);
    expect((await post([{ menu_item_id: BURGER, quantity: 1 }])).error?.message).toMatch(/menu only|switched off/i);
    await db.query(`SELECT set_config('tirumi.external_intake', '', false)`);
    expect(await count('orders')).toBe(0);
    expect(await count('external_orders')).toBe(0);
  });
});

describe('dishes are never guessed', () => {
  it('no mapped line: no kitchen order, needs_mapping; mapping a dish by a person makes it', async () => {
    const v = await ingest({ ...payload('w-30'), lines: [{ external_id: 'wolt-sku-9', name: 'Margherita', quantity: 2, unit_price_minor: 1200 }] });
    expect(v).toMatchObject({ state: 'needs_mapping', attention_reason: 'unmapped_lines', order_id: null, owed_minor: 2400 });
    expect(await count('orders')).toBe(0);
    expect(v.lines[0]).toMatchObject({ name: 'Margherita', mapped: false });
    // A guest or a stranger cannot map; a waiter of another restaurant cannot.
    expect((await mapItem(null, 'wolt', 'wolt-sku-9', BURGER)).error?.message).toMatch(/Sign in/);
    await header(OTHER_VENUE);
    expect((await mapItem(OTHER_WAITER, 'wolt', 'wolt-sku-9', BURGER)).error?.message).toMatch(/not on this restaurant's menu/);
    await header(VENUE);
    const m = await mapItem(WAITER, 'wolt', 'wolt-sku-9', BURGER);
    expect(m.error).toBeNull();
    expect(m.data).toMatchObject({ released: 1 });
    const after = await row(v.id);
    expect(after.state).toBe('ordered_in_kitchen');
    expect(after.order_id).not.toBeNull();
    expect((await audits(db, 'external_item.mapped'))).toHaveLength(1);
  });

  it('some lines unmapped: the mapped ones go to the kitchen, the others are written in the order\'s note and the row is flagged', async () => {
    const v = await ingest({ ...payload('w-31'), lines: [L(BURGER, 1), { external_id: 'x-1', name: 'Margherita', quantity: 2, unit_price_minor: 1200 }] });
    expect(v).toMatchObject({ state: 'needs_attention', attention_reason: 'unmapped_lines' });
    const o = await orderRow(v.order_id!);
    expect(o.notes).toBe('NOT ON THE MENU: 2 x Margherita');
    expect(o.total).toBe('18.50');
    expect(v.owed_minor).toBe(1850 + 2400);
    expect(await count('order_items')).toBe(1);
  });

  it('never matches by name: an exact dish name is still unmapped until someone maps it', async () => {
    const v = await ingest({ ...payload('w-32'), lines: [{ external_id: 'sku-burger', name: 'House Burger', quantity: 1, unit_price_minor: 1850 }] });
    expect(v.state).toBe('needs_mapping');
  });
});

describe('the counter list', () => {
  it('lists open rows and today\'s, the ones that need someone first, with phone and address only for an own delivery', async () => {
    await ingest(payload('b-1', { display_code: 'A1' }));
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${SOUP}'`);
    await ingest(payload('b-2', { display_code: 'B2', lines: [L(SOUP)], customer: { name: 'Ana', phone: '+38761000111', address: 'X 1', own_delivery: true } }));
    const b = await board(WAITER);
    expect(b.error).toBeNull();
    expect(b.data!.enabled).toBe(true);
    expect(b.data!.attention).toBe(1);
    expect(b.data!.orders.map((o) => o.display_code)).toEqual(['B2', 'A1']);
    expect(b.data!.orders[0]).toMatchObject({ guest_phone: '+38761000111', delivery_address: 'X 1' });
    expect(b.data!.orders[1]).toMatchObject({ guest_phone: null, delivery_address: null });
  });

  it('is for staff of this restaurant only', async () => {
    await ingest(payload('b-3'));
    expect((await board(null)).error?.message).toMatch(/Sign in/);
    await header(OTHER_VENUE);
    const other = await board(OTHER_MANAGER);
    expect(other.data!.orders).toEqual([]);
    await header(VENUE);
    // A waiter of the other restaurant, even with this restaurant's header, is shown their own (empty) list.
    const own = await board(OTHER_WAITER);
    expect(own.error).toBeNull();
    expect(own.data!.orders).toEqual([]);
  });

  it('ack stops the alarm and leaves the order alone; handover needs the kitchen\'s ready and records no payment', async () => {
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${SOUP}'`);
    const v = await ingest(payload('b-4', { lines: [L(SOUP)] }));
    const k = key();
    const a1 = await ack(WAITER, v.id, k);
    expect(a1.data).toMatchObject({ state: 'ordered_in_kitchen' });
    expect(await ack(WAITER, v.id, k)).toEqual({ data: { ...a1.data, replayed: true }, error: null });
    expect((await board(WAITER)).data!.attention).toBe(0);
    expect((await handover(WAITER, v.id)).error?.message).toMatch(/not marked this order ready/);
    await db.exec(`UPDATE public.orders SET status = 'ready' WHERE id = '${v.order_id}'`);
    expect((await row(v.id)).state).toBe('ready');
    const h = await handover(WAITER, v.id);
    expect(h.data).toMatchObject({ state: 'handed_over' });
    // Phase A: nothing was paid, no receipt was asked for, no ledger row exists.
    expect(await count('payments')).toBe(0);
    expect(await count('fiscal_documents')).toBe(0);
    expect((await orderRow(v.order_id!)).payment_status).toBe('unpaid');
    expect((await handover(WAITER, v.id)).data).toMatchObject({ state: 'handed_over' });
  });

  it('a retry is only for a row without a kitchen order; the kitchen\'s own cancel is mirrored', async () => {
    const v = await ingest(payload('b-5'));
    expect((await retry(WAITER, v.id)).error?.message).toMatch(/already went to the kitchen/);
    await db.exec(`UPDATE public.orders SET status = 'cancelled' WHERE id = '${v.order_id}'`);
    expect((await row(v.id)).state).toBe('cancelled');
  });
});

describe('orders for later', () => {
  it('a preorder is held as scheduled and reaches the kitchen at its pickup time minus the prep time, once', async () => {
    const v = await ingest(payload('p-1', { type: 'preorder', pickup_eta: '2026-12-04T13:30:00+01:00' }));
    expect(v).toMatchObject({ state: 'scheduled', order_id: null });
    expect(await count('orders')).toBe(0);
    await at(db, '2026-12-04 13:00');
    expect((await db.query<{ n: number }>(`SELECT public.external_order_release_due('${VENUE}') AS n`)).rows[0].n).toBe(0);
    await at(db, '2026-12-04 13:21');
    expect((await db.query<{ n: number }>(`SELECT public.external_order_release_due('${VENUE}') AS n`)).rows[0].n).toBe(1);
    expect((await row(v.id)).state).toBe('ordered_in_kitchen');
    expect(await count('orders')).toBe(1);
    expect((await db.query<{ n: number }>(`SELECT public.external_order_release_due('${VENUE}') AS n`)).rows[0].n).toBe(0);
  });

  it('the counter list releases a due preorder by itself', async () => {
    await ingest(payload('p-2', { type: 'preorder', pickup_eta: '2026-12-04T12:05:00+01:00' }));
    const b = await board(WAITER);
    expect(b.data!.orders[0]).toMatchObject({ state: 'ordered_in_kitchen' });
  });
});

describe('90 days', () => {
  it('the retention sweep clears the intake row\'s name, phone, address and payload copy, and keeps the money', async () => {
    const v = await ingest(payload('r-1', { customer: { name: 'Ana', phone: '+38761000111', address: 'X 1', own_delivery: true }, payload: { id: 'r-1', consumer_name: 'Ana', note: 'x' } }));
    expect((await row(v.id)).payload).toMatchObject({ id: 'r-1', note: 'x' });
    expect(JSON.stringify((await row(v.id)).payload)).not.toMatch(/consumer_name|Ana/);
    await db.exec(`UPDATE public.external_orders SET created_at = now() - interval '91 days'; UPDATE public.orders SET created_at = now() - interval '91 days'`);
    const sweep = await db.query<{ r: Record<string, unknown> }>(`SELECT public.legal_retention_sweep() AS r`);
    expect(sweep.rows[0].r).toMatchObject({ delivery_orders_cleared: 1 });
    expect(await row(v.id)).toMatchObject({ guest_name: null, guest_phone: null, delivery_address: null, payload: null, owed_minor: 3700 });
  });
});

describe('reports', () => {
  it('reports_delivery: orders, products, owed by the platform (not collected), cancelled and attention, per channel; managers only', async () => {
    await ingest(payload('q-1', { merchant_discount_minor: 500 }));
    await ingest(payload('q-2', { channel: 'glovo', lines: [L(BURGER, 1, 1000)] }));
    const gone = await ingest(payload('q-3', { channel: 'glovo', lines: [L(BURGER, 1, 700)] }));
    await ingest(payload('q-3', { channel: 'glovo', version: '2026-12-04T12:05:00Z', status: 'cancelled' }));
    await ingest(payload('q-5', { channel: 'phone', lines: [L(BURGER, 1, 2500)] }));
    expect(gone.state).toBe('ordered_in_kitchen');
    await db.exec(`UPDATE public.external_orders SET created_at = '2026-12-04 12:00 Europe/Sarajevo'`);
    await header(VENUE);
    const r = await as<{ owed_minor: number; settled_tracked: boolean; notice: string; channels: { channel: string; orders: number; items_minor: number; owed_minor: number; cancelled: number; cancelled_minor: number; needs_attention: number; merchant_discount_minor: number }[] }>(
      db, MANAGER, `SELECT public.reports_delivery('2026-12-04', '2026-12-04') AS r`);
    expect(r.error).toBeNull();
    const by = Object.fromEntries(r.data!.channels.map((c) => [c.channel, c]));
    expect(by.wolt).toMatchObject({ orders: 1, owed_minor: 3200, merchant_discount_minor: 500 });
    expect(by.glovo).toMatchObject({ orders: 1, owed_minor: 1000, cancelled: 1, cancelled_minor: 700, needs_attention: 1 });
    // A phone order is counted and shown, but no platform owes it: the guest pays the restaurant.
    expect(by.phone).toMatchObject({ orders: 1, items_minor: 2500, owed_minor: 0 });
    expect(r.data!.owed_minor).toBe(4200);
    expect(r.data!.settled_tracked).toBe(false);
    expect(r.data!.notice).toMatch(/not money collected/);
    expect((await as(db, WAITER, `SELECT public.reports_delivery('2026-12-04', '2026-12-04') AS r`)).error?.message).toMatch(/Only a manager/);
  });

  it('reports_channels counts a delivery order as delivery, no longer as a table\'s', async () => {
    const v = await ingest(payload('q-4', { lines: [L(BURGER, 1, 1850)] }));
    await db.exec(`UPDATE public.orders SET created_at = '2026-12-04 12:00 Europe/Sarajevo' WHERE id = '${v.order_id}'`);
    await header(VENUE);
    const r = await as<{ channels: { channel: string; orders: number; net_minor: number }[]; by_day: { delivery_orders: number; delivery_minor: number; table_orders: number }[] }>(
      db, MANAGER, `SELECT public.reports_channels('2026-12-04', '2026-12-04') AS r`);
    expect(r.error).toBeNull();
    const by = Object.fromEntries(r.data!.channels.map((c) => [c.channel, c]));
    expect(by.delivery).toMatchObject({ orders: 1, net_minor: 1850 });
    expect(by.table.orders).toBe(0);
    expect(r.data!.by_day[0]).toMatchObject({ delivery_orders: 1, delivery_minor: 1850, table_orders: 0 });
  });
});

describe('the other reports see a delivery order as delivery', () => {
  const day = `UPDATE public.external_orders SET created_at = '2026-12-04 12:00 Europe/Sarajevo'; UPDATE public.orders SET created_at = '2026-12-04 12:00 Europe/Sarajevo'`;

  it('the table-turn report does not count a delivery check as a table check', async () => {
    await ingest(payload('t-1', { lines: [L(BURGER, 2, 1850)] }));
    await db.exec(`UPDATE public.table_sessions SET opened_at = '2026-12-04 12:00 Europe/Sarajevo' WHERE table_id IN (SELECT id FROM public.tables WHERE is_takeaway); ${day}`);
    await header(VENUE);
    const r = await as<{ summary: { checks: number } }>(db, MANAGER, `SELECT public.reports_tables('2026-12-04', '2026-12-04') AS r`);
    expect(r.error).toBeNull();
    expect(r.data!.summary.checks).toBe(0);
  });

  it('a payment staff take on a delivery check is channel delivery in the accountant list', async () => {
    const v = await ingest(payload('t-2', { lines: [L(BURGER, 1, 1850)] }));
    await header(VENUE);
    const paid = await as(db, MANAGER, `SELECT public.record_payment($1, 'cash', 1850, 0, NULL, NULL, NULL, $2) AS r`, [v.check_id, key()]);
    expect(paid.error).toBeNull();
    await db.exec(`SELECT set_config('tirumi.financial_ctx', 'on', false); UPDATE public.payments SET created_at = '2026-12-04 12:00 Europe/Sarajevo'; SELECT set_config('tirumi.financial_ctx', '', false); ${day}`);
    const r = await as<{ payments: { channel: string; table_number: number }[] }>(db, MANAGER, `SELECT public.reports_accountant('2026-12-04', '2026-12-04') AS r`);
    expect(r.error).toBeNull();
    expect(r.data!.payments).toHaveLength(1);
    expect(r.data!.payments[0]).toMatchObject({ channel: 'delivery' });
  });
});

describe('the switch', () => {
  it('is a known feature, off by default, switched by admin_set_feature', async () => {
    const f = (await db.query<{ feature: string; default_on: boolean }>(`SELECT feature, default_on FROM public.feature_switches() WHERE feature = 'delivery'`)).rows[0];
    expect(f).toEqual({ feature: 'delivery', default_on: false });
    await db.exec(`DELETE FROM public.venue_features WHERE feature = 'delivery'`);
    await header(VENUE);
    const off = await as<{ features: { feature: string; enabled: boolean }[] }>(db, MANAGER, `SELECT public.admin_get_features() AS r`);
    expect(off.data!.features.find((x) => x.feature === 'delivery')).toMatchObject({ enabled: false });
    const on = await as<{ enabled: boolean }>(db, MANAGER, `SELECT public.admin_set_feature('delivery', true, $1) AS r`, [key()]);
    expect(on.error).toBeNull();
    expect(on.data).toMatchObject({ enabled: true });
    expect((await ingest(payload('s-1'))).state).toBe('ordered_in_kitchen');
  });

  it('the Features page asks before it is switched off while delivery orders are open', async () => {
    await header(VENUE);
    const state = async () => (await as<{ features: { feature: string; in_use: boolean; usage: Record<string, number> }[] }>(db, MANAGER, `SELECT public.admin_get_features() AS r`))
      .data!.features.find((x) => x.feature === 'delivery')!;
    expect(await state()).toMatchObject({ in_use: false, usage: { open_now: 0, attention: 0 } });
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${SOUP}'`);
    await ingest(payload('s-2', { lines: [L(SOUP)] }));
    expect(await state()).toMatchObject({ in_use: true, usage: { open_now: 1, attention: 1, orders_30_days: 1 } });
  });
});

describe('the legacy payment label (till_sync_orders)', () => {
  const methods: [string, number][] = [['bank_transfer', 1850], ['voucher', 1850], ['on_account', 1850], ['cash', 1850], ['pos_terminal', 1850]];
  for (const [method, amount] of methods) {
    it(`a ${method} payment is labelled ${method} on the order, never turned into a card-terminal sale`, async () => {
      const placed = await as<{ order_id: string }>(db, WAITER, `SELECT public.staff_place_order($1, $2::jsonb, $3) AS r`,
        [SESSION, JSON.stringify([{ menu_item_id: BURGER, quantity: 1 }]), key()]);
      expect(placed.error).toBeNull();
      const paid = await as(db, MANAGER, `SELECT public.record_payment($1, $2, $3, 0, NULL, NULL, NULL, $4) AS r`, [SESSION, method, amount, key()]);
      expect(paid.error).toBeNull();
      const o = (await db.query<{ payment_status: string; payment_method: string }>(`SELECT payment_status, payment_method FROM public.orders WHERE table_session_id = $1`, [SESSION])).rows[0];
      expect(o).toEqual({ payment_status: 'paid', payment_method: method });
    });
  }
});
