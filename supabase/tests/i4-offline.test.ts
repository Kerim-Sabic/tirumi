/**
 * @vitest-environment node
 *
 * Offline replay (docs/offline.md): every RPC a staff screen sends again after
 * an outage applies once per idempotency key. For each one: the same key twice
 * is one effect (the second answer is the first, `replayed: true`), and the
 * same key with a different request is `idempotency_conflict`. The kitchen
 * and floor wrappers of 20261226000100_offline_replay.sql never move anything
 * backwards when a replay arrives late.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';

type Db = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
};
let db: Db;

const VENUE = 'a5000000-0000-4000-8000-000000000001';
const OTHER_VENUE = 'a5000000-0000-4000-8000-000000000002';
const MANAGER = '33333333-3333-3333-3333-333333333333';
const WAITER = '22222222-2222-2222-2222-222222222222';
const COOK = '55555555-5555-5555-5555-555555555555';
const STRANGER = '44444444-4444-4444-4444-444444444444';
const T7 = 'dddddddd-0000-0000-0000-000000000007';
const T8 = 'dddddddd-0000-0000-0000-000000000008';
const S7 = 'eeeeeeee-0000-0000-0000-000000000007';
const BURGER = 'cccccccc-0000-0000-0000-000000000001';
const FRIES = 'cccccccc-0000-0000-0000-000000000002';
const BEER = 'cccccccc-0000-0000-0000-000000000003';

let n = 0;
const key = () => `key-off-${(++n).toString().padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;

async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []): Promise<T> {
  await actAs(db, user);
  try {
    const { rows } = await db.query<{ r: T }>(sql, params);
    return rows[0]?.r;
  } finally {
    await actAs(db, null);
  }
}
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const count = async (sql: string, params: unknown[] = []) => Number((await rows<{ n: number }>(sql, params))[0].n);

async function seed() {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.financial_ctx', 'on', false);
    TRUNCATE public.z_reports, public.cash_movements, public.payment_allocations, public.payments, public.shifts,
             public.check_adjustments, public.domain_events, public.idempotency_keys, public.venue_features,
             public.staff_permissions, public.audit_log, public.order_ticket_events, public.order_items, public.orders,
             public.waiter_calls, public.bill_requests, public.table_sessions, public.tables, public.menu_item_stock,
             public.menu_items, public.subcategories, public.categories, public.order_code_counters, public.waiters
      RESTART IDENTITY CASCADE;
    SELECT set_config('tirumi.financial_ctx', '', false);
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    UPDATE public.restaurant_settings
       SET ordering_enabled = true, online_card_enabled = false, pay_at_table_enabled = true,
           fiscal_jurisdiction = 'ba-fbih', currency = 'BAM', require_fiscal_number = false,
           hold_first_order_km = NULL, hold_first_order_items = NULL, service_open = NULL, service_close = NULL;
    INSERT INTO auth.users(id, email) VALUES
      ('${MANAGER}', 'manager@zelenabasta.example'), ('${WAITER}', 'amra@zelenabasta.example'),
      ('${COOK}', 'kitchen@zelenabasta.example'), ('${STRANGER}', 'waiter@starimlin.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${MANAGER}', 'admin', '${VENUE}'), ('${WAITER}', 'staff', '${VENUE}'), ('${COOK}', 'staff', '${VENUE}'),
      ('${STRANGER}', 'staff', '${OTHER_VENUE}');
    INSERT INTO public.waiters(id, user_id, display_name, venue_id) VALUES
      ('f0000000-0000-0000-0000-000000000001', '${WAITER}', 'Amra', '${VENUE}');
    INSERT INTO public.categories(id, name, sort_order) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Food', 1);
    INSERT INTO public.subcategories(id, category_id, name, sort_order)
      VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Grill', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available, station) VALUES
      ('${BURGER}', 'bbbbbbbb-0000-0000-0000-000000000001', 'House Burger', 18.00, true, 'kitchen'),
      ('${FRIES}', 'bbbbbbbb-0000-0000-0000-000000000001', 'French Fries', 6.00, true, 'kitchen'),
      ('${BEER}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Draught Beer', 4.00, true, 'bar');
    INSERT INTO public.tables(id, table_number) VALUES ('${T7}', 7), ('${T8}', 8);
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name) VALUES ('${S7}', '${T7}', 'tok-7', true, 'Amina');
    -- A waiter's rounds follow one another faster in a test than the guest limits allow.
    ALTER TABLE public.orders DISABLE TRIGGER trg_enforce_order_limits;
  `);
}

const place = (items: { menu_item_id: string; quantity: number }[], k = key(), check = S7, user = WAITER) =>
  as<{ order_id: string; order_code: string; total_minor: number; replayed?: boolean }>(user,
    `SELECT public.staff_place_order($1, $2::jsonb, $3, NULL) AS r`, [check, JSON.stringify(items), k]);
const linesOf = (orderId: string) => rows<{ id: string; menu_item_id: string; status: string; quantity: number }>(
  `SELECT id, menu_item_id, status::text AS status, quantity FROM public.order_items WHERE order_id = $1 ORDER BY menu_item_id`, [orderId]);
const due = async (check = S7) => (await as<{ due_minor: number }>(MANAGER, `SELECT public.check_view($1) AS r`, [check])).due_minor;

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(seed);

describe('a round sent again after an outage (staff_open_check, staff_place_order)', () => {
  it('opening a free table twice with one key opens one check; the same key for another table is a conflict', async () => {
    const k = key();
    const first = await as<{ check_id: string; opened: boolean }>(WAITER, `SELECT public.staff_open_check($1, NULL, $2) AS r`, [T8, k]);
    const again = await as<{ check_id: string; replayed?: boolean }>(WAITER, `SELECT public.staff_open_check($1, NULL, $2) AS r`, [T8, k]);
    expect(first.opened).toBe(true);
    expect(again.check_id).toBe(first.check_id);
    expect(again.replayed).toBe(true);
    expect(await count(`SELECT count(*) AS n FROM public.table_sessions WHERE table_id = $1`, [T8])).toBe(1);
    await expect(as(WAITER, `SELECT public.staff_open_check($1, NULL, $2) AS r`, [T7, k])).rejects.toThrow(/idempotency_conflict/);
  });

  it('a second open of a table someone opened meanwhile (another key) lands on the same check', async () => {
    const a = await as<{ check_id: string; opened: boolean }>(WAITER, `SELECT public.staff_open_check($1, NULL, $2) AS r`, [T8, key()]);
    const b = await as<{ check_id: string; opened: boolean }>(MANAGER, `SELECT public.staff_open_check($1, NULL, $2) AS r`, [T8, key()]);
    expect(b.check_id).toBe(a.check_id);
    expect(b.opened).toBe(false);
  });

  it('the same round with the same key is one order, one set of lines and one ticket', async () => {
    const k = key();
    const items = [{ menu_item_id: BURGER, quantity: 2 }, { menu_item_id: BEER, quantity: 1 }];
    const first = await place(items, k);
    const again = await place(items, k);
    expect(again.order_id).toBe(first.order_id);
    expect(again.replayed).toBe(true);
    expect(await count(`SELECT count(*) AS n FROM public.orders WHERE table_session_id = $1`, [S7])).toBe(1);
    expect(await count(`SELECT count(*) AS n FROM public.order_items WHERE order_id = $1`, [first.order_id])).toBe(2);
    expect(await count(`SELECT count(*) AS n FROM public.domain_events WHERE type = 'order.placed'`)).toBe(1);
    expect(await due()).toBe(4000);
  });

  it('the same key with a different round is refused as a conflict, and nothing more is ordered', async () => {
    const k = key();
    await place([{ menu_item_id: BURGER, quantity: 1 }], k);
    await expect(place([{ menu_item_id: BURGER, quantity: 2 }], k)).rejects.toThrow(/idempotency_conflict/);
    expect(await count(`SELECT count(*) AS n FROM public.order_items`)).toBe(1);
  });

  it('a dish sold out during the outage refuses the round with its id, and the key is not used up', async () => {
    const k = key();
    await as(MANAGER, `SELECT public.staff_set_item_availability($1, 'manual', $2) AS r`, [FRIES, key()]);
    const err = await place([{ menu_item_id: BURGER, quantity: 1 }, { menu_item_id: FRIES, quantity: 1 }], k)
      .then(() => null, (e: { message: string; code?: string; detail?: string }) => e);
    expect(err?.message).toMatch(/Unavailable: French Fries/);
    expect(err?.code).toBe('P0002');
    expect(JSON.parse(err?.detail ?? '[]')).toEqual([FRIES]);
    expect(await count(`SELECT count(*) AS n FROM public.orders`)).toBe(0);
    expect(await count(`SELECT count(*) AS n FROM public.idempotency_keys WHERE key = $1`, [k])).toBe(0);
  });

  it('a round for a table freed during the outage is refused with a sentence', async () => {
    await db.exec(`UPDATE public.table_sessions SET is_active = false, closed_at = now() WHERE id = '${S7}'`);
    await expect(place([{ menu_item_id: BURGER, quantity: 1 }])).rejects.toThrow(/freed/);
  });
});

describe('a payment recorded offline (record_payment)', () => {
  it('the same key twice is one payment; the same key for another amount is a conflict', async () => {
    await place([{ menu_item_id: BURGER, quantity: 1 }, { menu_item_id: FRIES, quantity: 1 }]); // 24.00
    const k = key();
    const pay = (amount: number, kk = k) => as<{ payment_id: string; due_minor: number; replayed?: boolean }>(WAITER,
      `SELECT public.record_payment($1, 'cash', $2, 0, NULL, NULL, NULL, $3) AS r`, [S7, amount, kk]);
    const first = await pay(2400);
    const again = await pay(2400);
    expect(again.payment_id).toBe(first.payment_id);
    expect(again.replayed).toBe(true);
    expect(await count(`SELECT count(*) AS n FROM public.payments WHERE check_id = $1`, [S7])).toBe(1);
    expect(await count(`SELECT count(*) AS n FROM public.domain_events WHERE type = 'payment.recorded'`)).toBe(1);
    expect(await due()).toBe(0);
    await expect(pay(1200)).rejects.toThrow(/idempotency_conflict/);
  });

  it('a second device that took the same money during the outage is refused, not counted twice', async () => {
    await place([{ menu_item_id: BURGER, quantity: 1 }]); // 18.00
    await as(WAITER, `SELECT public.record_payment($1, 'cash', 1800, 0, NULL, NULL, NULL, $2) AS r`, [S7, key()]);
    await expect(as(MANAGER, `SELECT public.record_payment($1, 'cash', 1800, 0, NULL, NULL, NULL, $2) AS r`, [S7, key()]))
      .rejects.toThrow(/owes only 0\.00/);
    expect(await count(`SELECT count(*) AS n FROM public.payments`)).toBe(1);
  });
});

describe('voids and discounts made offline (void_order_line, apply_adjustment)', () => {
  it('a void sent twice with one key voids once; another quantity under the same key is a conflict', async () => {
    const order = await place([{ menu_item_id: BURGER, quantity: 2 }]);
    const [line] = await linesOf(order.order_id);
    const k = key();
    const v = (qty: number) => as(MANAGER, `SELECT public.void_order_line($1, $2, 'Mis-tap', $3) AS r`, [line.id, qty, k]);
    await v(1);
    const again = await v(1) as { replayed?: boolean };
    expect(again.replayed).toBe(true);
    expect(Number((await rows<{ q: number }>(`SELECT voided_quantity AS q FROM public.order_items WHERE id = $1`, [line.id]))[0].q)).toBe(1);
    expect(await count(`SELECT count(*) AS n FROM public.domain_events WHERE type = 'line.voided'`)).toBe(1);
    await expect(v(2)).rejects.toThrow(/idempotency_conflict/);
  });

  it('a discount sent twice with one key is one adjustment; another value under the key is a conflict', async () => {
    await place([{ menu_item_id: BURGER, quantity: 1 }]);
    const k = key();
    const d = (value: number) => as<{ amount_minor: number; replayed?: boolean }>(MANAGER,
      `SELECT public.apply_adjustment($1, NULL, 'discount_amount', $2, 'Regular guest', NULL, $3) AS r`, [S7, value, k]);
    await d(200);
    expect((await d(200)).replayed).toBe(true);
    expect(await count(`SELECT count(*) AS n FROM public.check_adjustments WHERE check_id = $1`, [S7])).toBe(1);
    expect(await due()).toBe(1600);
    await expect(d(300)).rejects.toThrow(/idempotency_conflict/);
  });
});

describe('sold out and stock changes made offline (staff_set_item_availability, staff_adjust_stock)', () => {
  it('86 sent twice with one key is one change; "back on" under the same key is a conflict', async () => {
    const k = key();
    const set = (until: string) => as<{ replayed?: boolean }>(COOK, `SELECT public.staff_set_item_availability($1, $2, $3) AS r`, [FRIES, until, k]);
    await set('manual');
    expect((await set('manual')).replayed).toBe(true);
    expect(await count(`SELECT count(*) AS n FROM public.audit_log WHERE action = 'menu_item.availability_set'`)).toBe(1);
    await expect(set('on')).rejects.toThrow(/idempotency_conflict/);
    expect((await rows<{ a: boolean }>(`SELECT is_available AS a FROM public.menu_items WHERE id = $1`, [FRIES]))[0].a).toBe(false);
  });

  it('a stock step sent twice with one key counts once', async () => {
    await db.exec(`INSERT INTO public.menu_item_stock(menu_item_id, venue_id, remaining) VALUES ('${BURGER}', '${VENUE}', 10)`);
    const k = key();
    const step = (delta: number) => as<{ remaining: number; replayed?: boolean }>(COOK, `SELECT public.staff_adjust_stock($1, $2, $3) AS r`, [BURGER, delta, k]);
    await step(-1);
    expect((await step(-1)).replayed).toBe(true);
    expect(Number((await rows<{ r: number }>(`SELECT remaining AS r FROM public.menu_item_stock WHERE menu_item_id = $1`, [BURGER]))[0].r)).toBe(9);
    await expect(step(-2)).rejects.toThrow(/idempotency_conflict/);
  });
});

describe('kitchen moves replayed late (offline_bump_items)', () => {
  const bump = (ids: string[], status: string, k = key(), user = COOK) =>
    as<{ items: { id: string; outcome: string; status: string | null; reason: string | null }[]; updated: number; already: number; refused: number; replayed?: boolean }>(
      user, `SELECT public.offline_bump_items($1::uuid[], $2::public.order_item_status, $3) AS r`, [`{${ids.join(',')}}`, status, k]);

  it('the same bump twice with one key moves the lines once; another target under the key is a conflict', async () => {
    const order = await place([{ menu_item_id: BURGER, quantity: 1 }, { menu_item_id: FRIES, quantity: 1 }]);
    const ids = (await linesOf(order.order_id)).map((l) => l.id);
    const k = key();
    const first = await bump(ids, 'preparing', k);
    expect(first.updated).toBe(2);
    const again = await bump(ids, 'preparing', k);
    expect(again.replayed).toBe(true);
    expect(again.updated).toBe(2);
    expect(await count(`SELECT count(*) AS n FROM public.audit_log WHERE action = 'order_item.bumped'`)).toBe(2);
    expect((await linesOf(order.order_id)).every((l) => l.status === 'preparing')).toBe(true);
    await expect(bump(ids, 'ready', k)).rejects.toThrow(/idempotency_conflict/);
  });

  it('a "start" that arrives after another screen marked the dish ready leaves it ready (never backwards)', async () => {
    const order = await place([{ menu_item_id: BURGER, quantity: 1 }]);
    const [line] = await linesOf(order.order_id);
    // The bar's screen, online, marks it ready (the plain bump, inside the undo window).
    await as(MANAGER, `SELECT public.staff_bump_order_item($1, 'ready') AS r`, [line.id]);
    const late = await bump([line.id], 'preparing');
    expect(late.items[0]).toMatchObject({ outcome: 'already', status: 'ready' });
    expect((await linesOf(order.order_id))[0].status).toBe('ready');
  });

  it('lines of an order cancelled during the outage are refused one by one; the others still move', async () => {
    const keep = await place([{ menu_item_id: BURGER, quantity: 1 }]);
    const gone = await place([{ menu_item_id: FRIES, quantity: 1 }]);
    const [a] = await linesOf(keep.order_id);
    const [b] = await linesOf(gone.order_id);
    await as(MANAGER, `SELECT public.cancel_order($1, 'Guest left') AS r`, [gone.order_id]);
    const r = await bump([a.id, b.id], 'preparing');
    expect(r.items.find((i) => i.id === a.id)?.outcome).toBe('done');
    expect(r.items.find((i) => i.id === b.id)).toMatchObject({ outcome: 'refused', reason: 'cancelled' });
  });

  it('only forward targets, only staff of the restaurant', async () => {
    const order = await place([{ menu_item_id: BURGER, quantity: 1 }]);
    const [line] = await linesOf(order.order_id);
    await expect(bump([line.id], 'pending')).rejects.toThrow(/forward/);
    await expect(bump([line.id], 'preparing', key(), STRANGER)).rejects.toThrow(/do not work at this restaurant/);
  });
});

describe('an order served offline (offline_set_order_status)', () => {
  const setStatus = (orderId: string, status: string, k = key()) =>
    as<{ outcome: string; status: string; replayed?: boolean }>(WAITER,
      `SELECT public.offline_set_order_status($1, $2::public.order_status, $3) AS r`, [orderId, status, k]);

  const readyOrder = async () => {
    const order = await place([{ menu_item_id: BEER, quantity: 1 }]);
    await as(COOK, `SELECT public.staff_update_order_status($1, 'ready') AS r`, [order.order_id]);
    return order;
  };

  it('served twice with one key is one change; "ready" under the same key is a conflict', async () => {
    const order = await readyOrder();
    const k = key();
    expect((await setStatus(order.order_id, 'served', k)).outcome).toBe('done');
    const again = await setStatus(order.order_id, 'served', k);
    expect(again.replayed).toBe(true);
    expect(await count(`SELECT count(*) AS n FROM public.audit_log WHERE action = 'order.status_changed' AND entity_id = $1 AND after_state->>'status' = 'served'`, [order.order_id])).toBe(1);
    await expect(setStatus(order.order_id, 'ready', k)).rejects.toThrow(/idempotency_conflict/);
  });

  it('a late "ready" on a served order is already done; a cancelled order is refused', async () => {
    const order = await readyOrder();
    expect((await setStatus(order.order_id, 'served')).outcome).toBe('done');
    expect(await setStatus(order.order_id, 'ready')).toMatchObject({ outcome: 'already', status: 'served' });
    const other = await place([{ menu_item_id: BURGER, quantity: 1 }]);
    await as(MANAGER, `SELECT public.cancel_order($1, 'Guest left') AS r`, [other.order_id]);
    expect(await setStatus(other.order_id, 'served')).toMatchObject({ outcome: 'refused', reason: 'cancelled' });
  });
});

describe('calls and bill requests answered offline (offline_alert)', () => {
  const alert = (kind: string, action: string, id: string, k = key(), user = WAITER) =>
    as<{ outcome: string; mine?: boolean; claimed_by?: string; replayed?: boolean }>(user,
      `SELECT public.offline_alert($1, $2, $3, $4) AS r`, [kind, action, id, k]);
  const newCall = async () => (await rows<{ id: string }>(`INSERT INTO public.waiter_calls(table_session_id, venue_id) VALUES ($1, $2) RETURNING id`, [S7, VENUE]))[0].id;
  const newBill = async () => (await rows<{ id: string }>(`INSERT INTO public.bill_requests(table_session_id, venue_id) VALUES ($1, $2) RETURNING id`, [S7, VENUE]))[0].id;

  it('"I\'m going" twice with one key is one claim; "Done" under the same key is a conflict', async () => {
    const call = await newCall();
    const k = key();
    expect((await alert('call', 'ack', call, k)).outcome).toBe('done');
    const first = (await rows<{ at: string }>(`SELECT acknowledged_at::text AS at FROM public.waiter_calls WHERE id = $1`, [call]))[0].at;
    const again = await alert('call', 'ack', call, k);
    expect(again.replayed).toBe(true);
    expect((await rows<{ at: string }>(`SELECT acknowledged_at::text AS at FROM public.waiter_calls WHERE id = $1`, [call]))[0].at).toBe(first);
    await expect(alert('call', 'resolve', call, k)).rejects.toThrow(/idempotency_conflict/);
  });

  it('a claim that arrives after a colleague took the call says who has it', async () => {
    const bill = await newBill();
    await as(MANAGER, `SELECT public.staff_ack_bill_request($1) AS r`, [bill]);
    expect(await alert('bill', 'ack', bill)).toMatchObject({ outcome: 'already', mine: false, claimed_by: MANAGER });
  });

  it('"Done" on a call cleared meanwhile is already done, and a bill request is never closed with the table', async () => {
    const call = await newCall();
    await as(MANAGER, `SELECT public.staff_resolve_waiter_call($1) AS r`, [call]);
    expect((await alert('call', 'resolve', call)).outcome).toBe('already');
    const bill = await newBill();
    expect(await alert('bill', 'resolve', bill)).toMatchObject({ outcome: 'done', closed: false });
    expect((await rows<{ a: boolean }>(`SELECT is_active AS a FROM public.table_sessions WHERE id = $1`, [S7]))[0].a).toBe(true);
  });
});
