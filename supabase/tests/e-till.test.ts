/**
 * @vitest-environment node
 *
 * Phase 1, workstream E: the till core (docs/architecture/phase1.md 3E and E's
 * must-pass cases in 4.5), against a real PostgreSQL (PGlite).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';
import { allocate } from '../../src/contracts/money';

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
const STRANGER = '44444444-4444-4444-4444-444444444444';
const S1 = 'eeeeeeee-0000-0000-0000-000000000001';
const S2 = 'eeeeeeee-0000-0000-0000-000000000002';
const BURGER = 'cccccccc-0000-0000-0000-000000000001';
const FRIES = 'cccccccc-0000-0000-0000-000000000002';
const COLA = 'cccccccc-0000-0000-0000-000000000003';

let keyN = 0;
const key = () => `key-e-${(++keyN).toString().padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;

async function seed() {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.financial_ctx', 'on', false);
    TRUNCATE public.z_reports, public.cash_movements, public.payment_allocations, public.payments, public.shifts,
             public.check_adjustments, public.domain_events, public.idempotency_keys, public.venue_features,
             public.staff_permissions, public.audit_log, public.order_ticket_events, public.order_items, public.orders,
             public.bill_requests, public.table_sessions, public.tables, public.menu_items, public.subcategories,
             public.categories, public.order_code_counters, public.waiters
      RESTART IDENTITY CASCADE;
    SELECT set_config('tirumi.financial_ctx', '', false);
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    UPDATE public.restaurant_settings
       SET ordering_enabled = true, online_card_enabled = false, pay_at_table_enabled = true,
           fiscal_jurisdiction = 'ba-fbih', currency = 'BAM', require_fiscal_number = false;
    INSERT INTO auth.users(id, email) VALUES
      ('${MANAGER}', 'manager@zelenabasta.example'), ('${WAITER}', 'amra@zelenabasta.example'),
      ('${STRANGER}', 'waiter@starimlin.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${MANAGER}', 'admin', '${VENUE}'), ('${WAITER}', 'staff', '${VENUE}'), ('${STRANGER}', 'staff', '${OTHER_VENUE}');
    INSERT INTO public.waiters(id, user_id, display_name, venue_id) VALUES
      ('f0000000-0000-0000-0000-000000000001', '${WAITER}', 'Amra', '${VENUE}');
    INSERT INTO public.categories(id, name, sort_order) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Food', 1);
    INSERT INTO public.subcategories(id, category_id, name, sort_order)
      VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Burgers', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available, tax_rate_bp) VALUES
      ('${BURGER}', 'bbbbbbbb-0000-0000-0000-000000000001', 'House Burger', 18.50, true, 1700),
      ('${FRIES}', 'bbbbbbbb-0000-0000-0000-000000000001', 'French Fries', 6.00, true, 1700),
      ('${COLA}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Coca-Cola', 3.50, true, 1700);
    INSERT INTO public.tables(id, table_number) VALUES
      ('dddddddd-0000-0000-0000-000000000001', 7), ('dddddddd-0000-0000-0000-000000000002', 8);
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name) VALUES
      ('${S1}', 'dddddddd-0000-0000-0000-000000000001', 'tok-7', true, 'Amina'),
      ('${S2}', 'dddddddd-0000-0000-0000-000000000002', 'tok-8', true, 'Haris');
  `);
}

async function order(session: string, items: { menu_item_id: string; quantity: number }[]) {
  await actAs(db, null);
  const { rows } = await db.query<{ r: { order_id: string } }>(
    `SELECT public.guest_place_order($1, $2, 'Guest', 'cash', $3::jsonb, 0) AS r`,
    [session, session === S1 ? 'tok-7' : 'tok-8', JSON.stringify(items)]);
  return rows[0].r.order_id;
}

async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []): Promise<T> {
  await actAs(db, user);
  try {
    const { rows } = await db.query<{ r: T }>(sql, params);
    return rows[0]?.r;
  } finally {
    await actAs(db, null);
  }
}

const view = (session = S1) => as<{ gross_minor: number; adjustments_minor: number; paid_minor: number; due_minor: number;
  orders: { id: string; payment_status: string; lines: { id: string; menu_item_id: string; voided_quantity: number }[] }[] }>(
  MANAGER, `SELECT public.check_view($1) AS r`, [session]);

const lineOf = async (orderId: string, item: string) =>
  (await db.query<{ id: string }>(`SELECT id FROM public.order_items WHERE order_id = $1 AND menu_item_id = $2`, [orderId, item])).rows[0].id;

const pay = (user: string, session: string, method: string, amount: number, opts: { tip?: number; allocations?: unknown; fiscal?: string; k?: string } = {}) =>
  as<{ payment_id: string; due_minor: number; replayed?: boolean }>(user,
    `SELECT public.record_payment($1, $2, $3, $4, $5::jsonb, NULL, $6, $7) AS r`,
    [session, method, amount, opts.tip ?? 0, opts.allocations ? JSON.stringify(opts.allocations) : null, opts.fiscal ?? null, opts.k ?? key()]);

const openShift = (float = 10000) => as<{ shift_id: string }>(MANAGER, `SELECT public.open_shift('main', $1, $2) AS r`, [float, key()]);

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(seed);

describe('split and pay (E must-pass)', () => {
  it('split equally: largest-remainder shares sum exactly to the check, and the orders end up paid', async () => {
    await order(S1, [{ menu_item_id: BURGER, quantity: 1 }, { menu_item_id: COLA, quantity: 1 }]); // 22.00
    const { due_minor } = await view();
    expect(due_minor).toBe(2200);
    const shares = allocate(due_minor, [1, 1, 1]);
    expect(shares).toEqual([734, 733, 733]);
    for (const s of shares) await pay(WAITER, S1, 'cash', s);
    const v = await view();
    expect(v.due_minor).toBe(0);
    expect(v.paid_minor).toBe(2200);
    expect(v.orders.every((o) => o.payment_status === 'paid')).toBe(true);
  });

  it('split by item: allocations must add up; an order is paid once all its lines are covered', async () => {
    const o1 = await order(S1, [{ menu_item_id: BURGER, quantity: 2 }]);
    const o2 = await order(S1, [{ menu_item_id: FRIES, quantity: 1 }]);
    const burger = await lineOf(o1, BURGER);
    const fries = await lineOf(o2, FRIES);
    await expect(pay(WAITER, S1, 'cash', 1000, { allocations: [{ order_item_id: burger, quantity: 1 }] })).rejects.toThrow(/come to 18\.50/);
    await pay(WAITER, S1, 'cash', 1850, { allocations: [{ order_item_id: burger, quantity: 1 }] });
    let v = await view();
    expect(v.due_minor).toBe(3700 + 600 - 1850);
    expect(v.orders.find((o) => o.id === o1)!.payment_status).toBe('unpaid');
    await pay(WAITER, S1, 'pos_terminal', 600, { allocations: [{ order_item_id: fries, quantity: 1 }] });
    v = await view();
    expect(v.orders.find((o) => o.id === o2)!.payment_status).toBe('paid');
    // By guest is the same call, with the guest's lines.
    await pay(WAITER, S1, 'cash', 1850, { allocations: [{ order_item_id: burger, quantity: 1 }] });
    v = await view();
    expect(v.due_minor).toBe(0);
    await expect(pay(WAITER, S1, 'cash', 1850, { allocations: [{ order_item_id: burger, quantity: 1 }] })).rejects.toThrow(/left to pay/);
  });

  it('never takes more than is owed without allocations (the rest is change)', async () => {
    await order(S1, [{ menu_item_id: COLA, quantity: 2 }]);
    await expect(pay(WAITER, S1, 'cash', 1000)).rejects.toThrow(/owes only 7\.00/);
  });

  it('replays an idempotent payment and refuses the same key with another amount', async () => {
    await order(S1, [{ menu_item_id: COLA, quantity: 2 }]);
    const k = key();
    const first = await pay(WAITER, S1, 'cash', 700, { k });
    const again = await pay(WAITER, S1, 'cash', 700, { k });
    expect(again.payment_id).toBe(first.payment_id);
    expect(again.replayed).toBe(true);
    await expect(pay(WAITER, S1, 'cash', 600, { k })).rejects.toThrow(/idempotency_conflict/);
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.payments`);
    expect(rows[0].n).toBe(1);
  });

  it('writes the audit row and the event for every payment', async () => {
    await order(S1, [{ menu_item_id: COLA, quantity: 1 }]);
    const { payment_id } = await pay(WAITER, S1, 'cash', 350);
    const { rows: ev } = await db.query<{ type: string; payload: { amount_minor: number } }>(
      `SELECT type, payload FROM public.domain_events WHERE aggregate_id = $1`, [payment_id]);
    expect(ev).toEqual([{ type: 'payment.recorded', payload: expect.objectContaining({ amount_minor: 350, method: 'cash' }) }]);
    const { rows: au } = await db.query<{ action: string }>(`SELECT action FROM public.audit_log WHERE entity_id = $1`, [payment_id]);
    expect(au.map((a) => a.action)).toEqual(['payment.recorded']);
  });

  it('refuses a waiter of another restaurant', async () => {
    await order(S1, [{ menu_item_id: COLA, quantity: 1 }]);
    await expect(pay(STRANGER, S1, 'cash', 350)).rejects.toThrow(/do not work at this restaurant/);
  });
});

describe('legal guards', () => {
  it('refuses a card tip in a BiH venue without the opinion flag; a cash tip is fine', async () => {
    await order(S1, [{ menu_item_id: BURGER, quantity: 1 }]);
    await expect(pay(WAITER, S1, 'pos_terminal', 2050, { tip: 200 })).rejects.toThrow(/Card tips are not switched on/);
    const r = await pay(WAITER, S1, 'cash', 2050, { tip: 200 });
    expect(r.due_minor).toBe(0);
  });

  it('asks for the fiscal device\'s receipt number when the venue requires it (FBiH)', async () => {
    await db.query(`UPDATE public.restaurant_settings SET require_fiscal_number = true WHERE venue_id = $1`, [VENUE]);
    await order(S1, [{ menu_item_id: COLA, quantity: 1 }]);
    await expect(pay(WAITER, S1, 'cash', 350)).rejects.toThrow(/receipt number from the fiscal device/);
    const r = await pay(WAITER, S1, 'cash', 350, { fiscal: '000123' });
    expect(r.due_minor).toBe(0);
    const { rows } = await db.query<{ f: string }>(`SELECT fiscal_receipt_number AS f FROM public.payments`);
    expect(rows[0].f).toBe('000123');
  });

  it('offers no surcharge: there is no such adjustment kind', async () => {
    await order(S1, [{ menu_item_id: COLA, quantity: 1 }]);
    await expect(as(MANAGER, `SELECT public.apply_adjustment($1, NULL, 'surcharge', 100, 'card fee', NULL, $2) AS r`, [S1, key()]))
      .rejects.toThrow(/Unknown adjustment/);
  });
});

describe('shifts', () => {
  it('needs an open shift when the till is on, and refuses voiding a payment of a closed shift', async () => {
    await db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1, 'till', true)`, [VENUE]);
    await order(S1, [{ menu_item_id: COLA, quantity: 2 }]);
    await expect(pay(WAITER, S1, 'cash', 350)).rejects.toThrow(/Open a shift/);
    const { shift_id } = await openShift(5000);
    const { payment_id } = await pay(WAITER, S1, 'cash', 350);
    await as(MANAGER, `SELECT public.move_cash($1, 'pay_out', 1000, 'ice from the shop', $2) AS r`, [shift_id, key()]);
    const x = await as<{ cash: { expected_minor: number }; payments: Record<string, number> }>(MANAGER, `SELECT public.x_report($1) AS r`, [shift_id]);
    expect(x.payments.cash).toBe(350);
    expect(x.cash.expected_minor).toBe(5000 + 350 - 1000);
    const closed = await as<{ difference_minor: number }>(MANAGER, `SELECT public.close_shift_v2($1, 4300, 'short by 0.50', $2) AS r`, [shift_id, key()]);
    expect(closed.difference_minor).toBe(-50);
    await expect(pay(WAITER, S1, 'cash', 350)).rejects.toThrow(/Open a shift/);
    await expect(as(MANAGER, `SELECT public.void_payment($1, 'wrong table', $2) AS r`, [payment_id, key()])).rejects.toThrow(/shift of this payment is closed/);
  });

  it('allows one open shift per register, and only to those with shift.manage', async () => {
    await openShift();
    await expect(openShift()).rejects.toThrow(/already open/);
    await expect(as(WAITER, `SELECT public.open_shift('bar', 0, $1) AS r`, [key()])).rejects.toThrow(/not allowed to open a shift/);
  });
});

describe('voids, refunds, discounts (E must-pass)', () => {
  it('void before payment needs line.void and a reason; after payment it is a refund', async () => {
    const o = await order(S1, [{ menu_item_id: COLA, quantity: 3 }]);
    const cola = await lineOf(o, COLA);
    await expect(as(WAITER, `SELECT public.void_order_line($1, 1, 'mis-tap', $2) AS r`, [cola, key()])).rejects.toThrow(/not allowed/);
    await db.query(`INSERT INTO public.staff_permissions(venue_id, user_id, permission) VALUES ($1, $2, 'line.void')`, [VENUE, WAITER]);
    await expect(as(WAITER, `SELECT public.void_order_line($1, 1, '  ', $2) AS r`, [cola, key()])).rejects.toThrow(/reason is required/);
    await as(WAITER, `SELECT public.void_order_line($1, 1, 'mis-tap', $2) AS r`, [cola, key()]);
    let v = await view();
    expect(v.gross_minor).toBe(700);
    expect(v.orders[0].lines[0].voided_quantity).toBe(1);
    const { rows: [o1] } = await db.query<{ total: string }>(`SELECT total::text FROM public.orders WHERE id = $1`, [o]);
    expect(o1.total).toBe('7.00');

    const { payment_id } = await pay(WAITER, S1, 'cash', 700, { allocations: [{ order_item_id: cola, quantity: 2 }] });
    await expect(as(MANAGER, `SELECT public.void_order_line($1, 1, 'guest changed mind', $2) AS r`, [cola, key()])).rejects.toThrow(/refund it instead/);
    await expect(as(WAITER, `SELECT public.record_refund($1, 350, $2::jsonb, 'flat cola', $3) AS r`,
      [payment_id, JSON.stringify([{ order_item_id: cola, quantity: 1 }]), key()])).rejects.toThrow(/not allowed/);
    await as(MANAGER, `SELECT public.record_refund($1, 350, $2::jsonb, 'flat cola', $3) AS r`,
      [payment_id, JSON.stringify([{ order_item_id: cola, quantity: 1 }]), key()]);
    v = await view();
    expect(v.paid_minor).toBe(350);
    const { rows: [after] } = await db.query<{ s: string; r: string }>(`SELECT payment_status AS s, refunded_amount::text AS r FROM public.orders WHERE id = $1`, [o]);
    expect(after).toEqual({ s: 'partially_refunded', r: '3.50' });
    const { rows: ev } = await db.query<{ type: string }>(`SELECT type FROM public.domain_events ORDER BY id`);
    // With workstream A on main, placing the order emits 'order.placed' first.
    expect(ev.map((e) => e.type)).toEqual(['order.placed', 'line.voided', 'payment.recorded', 'refund.recorded']);
  });

  it('a manager voids a line the kitchen has started; a waiter cannot', async () => {
    const o = await order(S1, [{ menu_item_id: BURGER, quantity: 1 }]);
    await actAs(db, MANAGER);
    await db.query(`SELECT public.staff_update_order_status($1, 'preparing')`, [o]);
    await actAs(db, null);
    await db.query(`INSERT INTO public.staff_permissions(venue_id, user_id, permission) VALUES ($1, $2, 'line.void')`, [VENUE, WAITER]);
    const burger = await lineOf(o, BURGER);
    await expect(as(WAITER, `SELECT public.void_order_line($1, 1, 'burnt', $2) AS r`, [burger, key()])).rejects.toThrow(/manager must void/);
    const r = await as<{ order_cancelled: boolean }>(MANAGER, `SELECT public.void_order_line($1, 1, 'burnt', $2) AS r`, [burger, key()]);
    expect(r.order_cancelled).toBe(true);
  });

  it('discounts need discount.apply, never exceed what is owed, and can be removed', async () => {
    await order(S1, [{ menu_item_id: BURGER, quantity: 2 }]); // 37.00
    await expect(as(WAITER, `SELECT public.apply_adjustment($1, NULL, 'discount_percent', 1000, 'regular', NULL, $2) AS r`, [S1, key()])).rejects.toThrow(/not allowed/);
    const d = await as<{ adjustment_id: string; amount_minor: number }>(MANAGER,
      `SELECT public.apply_adjustment($1, NULL, 'discount_percent', 1000, 'regular', NULL, $2) AS r`, [S1, key()]);
    expect(d.amount_minor).toBe(370);
    await expect(as(MANAGER, `SELECT public.apply_adjustment($1, NULL, 'discount_amount', 99999, 'too much', NULL, $2) AS r`, [S1, key()]))
      .rejects.toThrow(/more than is still owed/);
    expect((await view()).due_minor).toBe(3330);
    await as(MANAGER, `SELECT public.void_adjustment($1, 'wrong table', $2) AS r`, [d.adjustment_id, key()]);
    expect((await view()).due_minor).toBe(3700);
  });

  it('a comp of the whole check settles its orders', async () => {
    await order(S1, [{ menu_item_id: FRIES, quantity: 1 }]);
    await as(MANAGER, `SELECT public.apply_adjustment($1, NULL, 'comp', 0, 'staff meal', NULL, $2) AS r`, [S1, key()]);
    expect((await view()).due_minor).toBe(0);
  });
});

describe('transfer and merge', () => {
  it('moves whole rounds only, and nothing already paid', async () => {
    const o = await order(S1, [{ menu_item_id: BURGER, quantity: 1 }, { menu_item_id: COLA, quantity: 1 }]);
    const burger = await lineOf(o, BURGER);
    const cola = await lineOf(o, COLA);
    await expect(as(WAITER, `SELECT public.transfer_lines($1, $2, $3::uuid[], $4) AS r`, [S1, S2, `{${burger}}`, key()]))
      .rejects.toThrow(/whole rounds/);
    await as(WAITER, `SELECT public.transfer_lines($1, $2, $3::uuid[], $4) AS r`, [S1, S2, `{${burger},${cola}}`, key()]);
    expect((await view(S2)).gross_minor).toBe(2200);
    expect((await view(S1)).gross_minor).toBe(0);
  });

  it('merges a table into another and frees it', async () => {
    await order(S1, [{ menu_item_id: COLA, quantity: 1 }]);
    await order(S2, [{ menu_item_id: FRIES, quantity: 1 }]);
    await as(WAITER, `SELECT public.merge_checks($1, $2, $3) AS r`, [S1, S2, key()]);
    expect((await view(S2)).gross_minor).toBe(950);
    const { rows } = await db.query<{ a: boolean }>(`SELECT is_active AS a FROM public.table_sessions WHERE id = $1`, [S1]);
    expect(rows[0].a).toBe(false);
  });
});

describe('the old waiter button (record_table_payment) on the ledger', () => {
  it('writes a ledger payment for the order and the check owes nothing more', async () => {
    const o = await order(S1, [{ menu_item_id: BURGER, quantity: 1 }]);
    await as(WAITER, `SELECT public.record_table_payment($1, 'pos_terminal') AS r`, [o]);
    const { rows } = await db.query<{ amount_minor: string; method: string }>(`SELECT amount_minor::text, method FROM public.payments`);
    expect(rows).toEqual([{ amount_minor: '1850', method: 'pos_terminal' }]);
    const v = await view();
    expect(v.due_minor).toBe(0);
    expect(v.paid_minor).toBe(1850);
    const closed = await as<{ closed: boolean }>(WAITER, `SELECT public.staff_close_session($1) AS r`, [S1]);
    expect(closed.closed).toBe(true);
    const { rows: ev } = await db.query<{ type: string }>(`SELECT type FROM public.domain_events WHERE type = 'check.closed'`);
    expect(ev).toHaveLength(1);
  });

  it('is replay-safe: a second tap says already paid and writes nothing', async () => {
    const o = await order(S1, [{ menu_item_id: COLA, quantity: 1 }]);
    await as(WAITER, `SELECT public.record_table_payment($1, 'cash') AS r`, [o]);
    const again = await as<{ status: string }>(WAITER, `SELECT public.record_table_payment($1, 'cash') AS r`, [o]);
    expect(again.status).toBe('already_paid');
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.payments`);
    expect(rows[0].n).toBe(1);
  });
});

describe('day close (Z) and export', () => {
  it('numbers Z reports without gaps, refuses a second close of the same day and an open shift', async () => {
    await order(S1, [{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(WAITER, S1, 'cash', 1850);
    const { shift_id } = await openShift(0);
    await expect(as(MANAGER, `SELECT public.close_day(NULL, $1) AS r`, [key()])).rejects.toThrow(/Close every open shift/);
    await as(MANAGER, `SELECT public.close_shift_v2($1, 0, NULL, $2) AS r`, [shift_id, key()]);
    const z1 = await as<{ z_number: number; totals: { title: string; payments: Record<string, number>; vat: { rate_bp: number; vat_minor: number }[] } }>(
      MANAGER, `SELECT public.close_day(NULL, $1) AS r`, [key()]);
    expect(z1.z_number).toBe(1);
    expect(z1.totals.title).toBe('Dnevni izvještaj (tirumi)');
    expect(z1.totals.title).not.toMatch(/fiskal/i);
    expect(z1.totals.payments.cash).toBe(1850);
    expect(z1.totals.vat).toEqual([expect.objectContaining({ rate_bp: 1700, vat_minor: 1850 - Math.round(1850 * 10000 / 11700) })]);
    await expect(as(MANAGER, `SELECT public.close_day(NULL, $1) AS r`, [key()])).rejects.toThrow(/already closed/);
    const z2 = await as<{ z_number: number }>(MANAGER, `SELECT public.close_day(public.business_day() - 1, $1) AS r`, [key()]);
    expect(z2.z_number).toBe(2);
    await expect(as(WAITER, `SELECT public.close_day(public.business_day() - 2, $1) AS r`, [key()])).rejects.toThrow(/Only a manager/);
  });

  it('exports semicolon CSV with decimal commas for the accountant', async () => {
    await order(S1, [{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(WAITER, S1, 'cash', 1850);
    await as(MANAGER, `SELECT public.close_day(NULL, $1) AS r`, [key()]);
    const daily = await as<string>(MANAGER, `SELECT public.accounting_export(public.business_day() - 7, public.business_day(), 'csv_daily') AS r`);
    const [head, row] = daily.split('\n');
    expect(head.split(';')).toContain('net_sales');
    expect(row).toMatch(/;1;BAM;18,50;0,00;18,50;/);
    const lines = await as<string>(MANAGER, `SELECT public.accounting_export(public.business_day(), public.business_day(), 'csv_lines') AS r`);
    expect(lines.split('\n')[1]).toMatch(/"House Burger";1;0;18,50;18,50;17\.00;paid$/);
    await expect(as(WAITER, `SELECT public.accounting_export(public.business_day(), public.business_day(), 'csv_lines') AS r`)).rejects.toThrow(/not allowed/);
  });
});

describe('the open checks list', () => {
  it('lists each open table with what it still owes', async () => {
    await order(S1, [{ menu_item_id: BURGER, quantity: 1 }]);
    await pay(WAITER, S1, 'cash', 850);
    const list = await as<{ table_number: number; due_minor: number }[]>(WAITER, `SELECT public.till_open_checks() AS r`);
    expect(list.map((c) => [c.table_number, c.due_minor])).toEqual([[7, 1000], [8, 0]]);
  });
});
