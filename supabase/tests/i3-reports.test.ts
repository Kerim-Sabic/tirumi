/**
 * @vitest-environment node
 *
 * Detailed reports and the accountant's export (supabase/migrations/20261225000100_reports.sql), against a real
 * PostgreSQL (PGlite): the hour x weekday heat, sales by dish with options and a price for the day, refunds,
 * voids and discounts with who and why, cash tips, table turn time, pickup against table, and the export rows
 * (which must agree with the till's own Z-report totals). Every function is for the restaurant's manager only
 * and never shows another restaurant's rows.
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
const OTHER_MANAGER = '55555555-5555-5555-5555-555555555555';
const S1 = 'eeeeeeee-0000-0000-0000-000000000001';
const S2 = 'eeeeeeee-0000-0000-0000-000000000002';
const T1 = 'dddddddd-0000-0000-0000-000000000001';
const T2 = 'dddddddd-0000-0000-0000-000000000002';
const BURGER = 'cccccccc-0000-0000-0000-000000000001';
const FRIES = 'cccccccc-0000-0000-0000-000000000002';
const COLA = 'cccccccc-0000-0000-0000-000000000003';
const G_EXTRA = '99999999-0000-0000-0000-000000000001';
const O_CHEESE = '88888888-0000-0000-0000-000000000001';

let keyN = 0;
const key = () => `key-r-${(++keyN).toString().padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;

async function seed() {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.financial_ctx', 'on', false);
    SELECT set_config('tirumi.now', '', false);
    TRUNCATE public.z_reports, public.cash_movements, public.payment_allocations, public.payments, public.shifts,
             public.check_adjustments, public.domain_events, public.idempotency_keys, public.venue_features,
             public.staff_permissions, public.audit_log, public.order_ticket_events, public.order_items, public.orders,
             public.bill_requests, public.table_sessions, public.tables, public.menu_item_modifier_groups,
             public.modifier_options, public.modifier_groups, public.daily_menu_entries, public.daily_menus,
             public.pickup_signals, public.pickup_orders, public.pickup_hours, public.pickup_settings,
             public.menu_items, public.subcategories, public.categories, public.order_code_counters, public.waiters
      RESTART IDENTITY CASCADE;
    SELECT set_config('tirumi.financial_ctx', '', false);
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    UPDATE public.restaurant_settings
       SET ordering_enabled = true, online_card_enabled = false, pay_at_table_enabled = true,
           fiscal_jurisdiction = 'ba-fbih', currency = 'BAM', require_fiscal_number = false;
    INSERT INTO auth.users(id, email) VALUES
      ('${MANAGER}', 'manager@zelenabasta.example'), ('${WAITER}', 'amra@zelenabasta.example'),
      ('${OTHER_MANAGER}', 'owner@starimlin.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${MANAGER}', 'admin', '${VENUE}'), ('${WAITER}', 'staff', '${VENUE}'), ('${OTHER_MANAGER}', 'admin', '${OTHER_VENUE}');
    INSERT INTO public.waiters(id, user_id, display_name, venue_id) VALUES
      ('f0000000-0000-0000-0000-000000000001', '${WAITER}', 'Amra', '${VENUE}');
    INSERT INTO public.categories(id, name, sort_order) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Food', 1);
    INSERT INTO public.subcategories(id, category_id, name, sort_order)
      VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Burgers', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available, tax_rate_bp, station) VALUES
      ('${BURGER}', 'bbbbbbbb-0000-0000-0000-000000000001', 'House Burger', 18.50, true, 1700, 'kitchen'),
      ('${FRIES}', 'bbbbbbbb-0000-0000-0000-000000000001', 'French Fries', 6.00, true, 1700, 'kitchen'),
      ('${COLA}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Coca-Cola', 3.50, true, 1700, 'bar');
    INSERT INTO public.modifier_groups(id, venue_id, name, name_bs, min_select, max_select, sort_order, is_active)
      VALUES ('${G_EXTRA}', '${VENUE}', 'Extras', 'Dodaci', 0, 3, 1, true);
    INSERT INTO public.modifier_options(id, group_id, name, name_bs, price_delta_minor, is_default, max_quantity, is_available, sort_order)
      VALUES ('${O_CHEESE}', '${G_EXTRA}', 'Extra cheese', 'Dodatni sir', 150, false, 1, true, 1);
    INSERT INTO public.menu_item_modifier_groups(menu_item_id, group_id, sort_order) VALUES ('${BURGER}', '${G_EXTRA}', 1);
    INSERT INTO public.tables(id, table_number) VALUES ('${T1}', 7), ('${T2}', 8);
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name, covers) VALUES
      ('${S1}', '${T1}', 'tok-7', true, 'Amina', 4),
      ('${S2}', '${T2}', 'tok-8', true, 'Haris', 2);
  `);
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

async function order(session: string, lines: Record<string, unknown>[]) {
  await actAs(db, null);
  const { rows } = await db.query<{ r: { order_id: string } }>(
    `SELECT public.guest_place_order($1, $2, 'Guest', 'cash', $3::jsonb, 0) AS r`,
    [session, session === S1 ? 'tok-7' : 'tok-8', JSON.stringify(lines)]);
  return rows[0].r.order_id;
}

const lineOf = async (orderId: string, item: string) =>
  (await db.query<{ id: string }>(`SELECT id FROM public.order_items WHERE order_id = $1 AND menu_item_id = $2`, [orderId, item])).rows[0].id;

const pay = (user: string, session: string, method: string, amount: number, tip = 0, allocations: { order_item_id: string; quantity: number }[] | null = null) =>
  as<{ payment_id: string }>(user, `SELECT public.record_payment($1, $2, $3, $4, $5::jsonb, NULL, NULL, $6) AS r`,
    [session, method, amount, tip, allocations ? JSON.stringify(allocations) : null, key()]);

/** Today's trading day as a "from"/"to" pair every report takes. */
const TODAY = `public.business_day()`;

/** When today's trading day began. */
const DAY_START = `(SELECT starts_at FROM public.business_day_range(${TODAY}))`;

/** A trading day/time on the restaurant's wall clock, as a timestamp: day offset from today, then 'HH:MM' (past 24:00 = the next calendar day). */
const at = (daysAgo: number, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `(((${TODAY} - ${daysAgo})::timestamp + interval '${h} hours ${m} minutes') AT TIME ZONE 'Europe/Sarajevo')`;
};

/** The day's real data: a burger with cheese x2, fries at the day's price, three colas of which one is voided; a discount; payments with a tip, a refund and a voided payment. */
async function seedDay() {
  await db.exec(`
    INSERT INTO public.daily_menus(id, venue_id, day, published, published_at)
      VALUES ('77777777-0000-0000-0000-000000000001', '${VENUE}', ${TODAY}, true, now());
    INSERT INTO public.daily_menu_entries(daily_menu_id, menu_item_id, venue_id, price_override_minor)
      VALUES ('77777777-0000-0000-0000-000000000001', '${FRIES}', '${VENUE}', 400);
  `);
  const a = await order(S1, [{ menu_item_id: BURGER, quantity: 2, modifiers: [{ option_id: O_CHEESE }] }]);
  const b = await order(S1, [{ menu_item_id: FRIES, quantity: 1 }]);
  const c = await order(S2, [{ menu_item_id: COLA, quantity: 3 }]);
  await as(MANAGER, `SELECT public.void_order_line($1, 1, 'spilled', $2) AS r`, [await lineOf(c, COLA), key()]);
  await as(MANAGER, `SELECT public.apply_adjustment($1, NULL, 'discount_amount', 100, 'regular guest', NULL, $2) AS r`, [S2, key()]);
  // S1 pays cash with a 3.00 tip; S2 first on the terminal (voided: wrong method), then in cash.
  const burger = await lineOf(a, BURGER);
  const fries = await lineOf(b, FRIES);
  const cola = await lineOf(c, COLA);
  const p1 = await pay(WAITER, S1, 'cash', 4700, 300, [{ order_item_id: burger, quantity: 2 }, { order_item_id: fries, quantity: 1 }]);
  const p2 = await pay(WAITER, S2, 'pos_terminal', 600);
  await as(MANAGER, `SELECT public.void_payment($1, 'wrong method', $2) AS r`, [p2.payment_id, key()]);
  await pay(WAITER, S2, 'cash', 600);
  void cola;
  // The fries were cold: 4.00 back to the guest.
  await as(MANAGER, `SELECT public.record_refund($1, 400, $2::jsonb, 'cold fries', $3) AS r`,
    [p1.payment_id, JSON.stringify([{ order_item_id: fries, quantity: 1 }]), key()]);
  return { a, b, c };
}

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(seed);

// A report's answer is deep JSON the tests read freely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
const call = (fn: string, who: string | null = MANAGER, from = TODAY, to = TODAY) =>
  as<Json>(who, `SELECT public.${fn}(${from}, ${to}) AS r`);

describe('who may read the reports', () => {
  const FUNCTIONS = ['reports_sales', 'reports_exceptions', 'reports_tips', 'reports_tables', 'reports_channels', 'reports_accountant'];

  it('refuses a waiter and a guest, for every report', async () => {
    for (const fn of FUNCTIONS) {
      await expect(call(fn, WAITER)).rejects.toThrow(/Only a manager/);
      await expect(call(fn, null)).rejects.toThrow(/Sign in first/);
    }
    await expect(as(WAITER, `SELECT public.reports_heat(4) AS r`)).rejects.toThrow(/Only a manager/);
    await expect(as(null, `SELECT public.reports_heat(4) AS r`)).rejects.toThrow(/Sign in first/);
    await expect(as(WAITER, `SELECT public.reports_log_export('accountant', ${TODAY}, ${TODAY}, 'csv', $1) AS r`, [key()])).rejects.toThrow(/Only a manager/);
  });

  it('never shows another restaurant\'s rows to its manager, and shows each manager their own', async () => {
    await seedDay();
    const mine = await call('reports_sales');
    expect(mine.items.length).toBe(3);
    const theirs = await call('reports_sales', OTHER_MANAGER);
    expect(theirs.items).toEqual([]);
    expect(theirs.totals.net_minor).toBe(0);
    for (const fn of ['reports_exceptions', 'reports_tips', 'reports_channels', 'reports_accountant']) {
      const r = await call(fn, OTHER_MANAGER);
      expect(JSON.stringify(r)).not.toMatch(/House Burger|Amra|spilled|cold fries/);
    }
    expect((await call('reports_accountant', OTHER_MANAGER)).daily).toEqual([]);
  });

  it('refuses a period that ends before it starts or runs longer than a year', async () => {
    await expect(as(MANAGER, `SELECT public.reports_sales(${TODAY}, ${TODAY} - 1) AS r`)).rejects.toThrow(/end must not be before the start/);
    await expect(as(MANAGER, `SELECT public.reports_sales(${TODAY} - 400, ${TODAY}) AS r`)).rejects.toThrow(/at most 366 days/);
    await expect(as(MANAGER, `SELECT public.reports_accountant(NULL, ${TODAY}) AS r`)).rejects.toThrow(/Pick a period/);
  });
});

describe('busy hours: orders and revenue by hour x weekday', () => {
  it('puts each order in its trading day\'s weekday and its wall-clock hour, for the last 4 whole weeks only', async () => {
    const mk = async (when: string) => {
      const id = await order(S1, [{ menu_item_id: COLA, quantity: 1 }]);
      await db.exec(`SELECT set_config('tirumi.financial_ctx', 'on', false)`);
      await db.query(`UPDATE public.orders SET created_at = ${when} WHERE id = $1`, [id]);
      await db.exec(`SELECT set_config('tirumi.financial_ctx', '', false)`);
    };
    await mk(at(2, '13:10'));
    await mk(at(2, '13:50'));
    await mk(at(2, '20:15'));
    await mk(at(9, '14:30'));
    await mk(at(3, '25:30'));   // 01:30 after the night of the trading day 3 days ago
    await mk(at(40, '13:00'));  // outside the window
    // today's own order (the seed one) is outside too: the window ends yesterday.
    await order(S1, [{ menu_item_id: COLA, quantity: 1 }]);

    const heat = await as<Json>(MANAGER, `SELECT public.reports_heat(4) AS r`);
    const wd = async (days: number) => (await db.query<{ w: number }>(`SELECT extract(isodow FROM ${TODAY} - ${days})::int AS w`)).rows[0].w;
    const cell = (w: number, h: number) => heat.cells.find((c: Json) => c.weekday === w && c.hour === h);
    expect(heat.currency).toBe('BAM');
    expect(heat.weeks).toBe(4);
    expect(cell(await wd(2), 13)).toEqual({ weekday: await wd(2), hour: 13, orders: 2, revenue_minor: 700 });
    expect(cell(await wd(2), 20)).toEqual({ weekday: await wd(2), hour: 20, orders: 1, revenue_minor: 350 });
    // 4 weeks hold 4 of each weekday: 9 days ago has the same weekday as 2 days ago.
    expect(await wd(9)).toBe(await wd(2));
    expect(cell(await wd(2), 14)).toEqual({ weekday: await wd(2), hour: 14, orders: 1, revenue_minor: 350 });
    expect(heat.cells.filter((c: Json) => c.weekday === 0)).toHaveLength(0);
    // The 01:30 order belongs to the evening before (its trading day), at hour 1.
    expect(cell(await wd(3), 1)).toMatchObject({ orders: 1, revenue_minor: 350 });
    // Nothing from today or 40 days ago.
    const total = heat.cells.reduce((n: number, c: Json) => n + c.orders, 0);
    expect(total).toBe(5);
    expect(Object.values(heat.days_per_weekday)).toEqual([4, 4, 4, 4, 4, 4, 4]);
  });
});

describe('sales by dish, with options and the price for the day', () => {
  it('counts quantity net of voids, splits menu price / price for the day / options, and adds up', async () => {
    await seedDay();
    const r = await call('reports_sales');
    const by = Object.fromEntries(r.items.map((i: Json) => [i.name, i]));
    expect(by['House Burger']).toMatchObject({ quantity: 2, gross_minor: 3700, price_rule_minor: 0, options_minor: 300, net_minor: 4000, category: 'Food', station: 'kitchen', day_price_qty: 0 });
    expect(by['French Fries']).toMatchObject({ quantity: 1, gross_minor: 600, price_rule_minor: 200, options_minor: 0, net_minor: 400, day_price_qty: 1 });
    // One of three colas was voided: it is not sold.
    expect(by['Coca-Cola']).toMatchObject({ quantity: 2, gross_minor: 700, net_minor: 700, station: 'bar' });
    expect(r.totals).toMatchObject({ quantity: 5, orders: 3, gross_minor: 5000, price_rule_minor: 200, options_minor: 300, net_minor: 5100, voided_quantity: 1, discounts_minor: 100, net_after_discounts_minor: 5000 });
    for (const i of r.items) expect(i.gross_minor - i.price_rule_minor + i.options_minor).toBe(i.net_minor);
    expect(r.items.map((i: Json) => i.name)).toEqual(['House Burger', 'Coca-Cola', 'French Fries']); // by net, highest first
    expect(r.options).toEqual([{ name: 'Extra cheese', group: 'Extras', quantity: 2, revenue_minor: 300 }]);
  });

  it('agrees with the till\'s own totals for the day (net sales and gross)', async () => {
    await seedDay();
    const r = await call('reports_sales');
    const { rows: [t] } = await db.query<{ r: Json }>(
      `SELECT public.till_totals($1, a.starts_at, a.ends_at, NULL) AS r FROM public.business_day_range(${TODAY}) a`, [VENUE]);
    expect(Number(t.r.sales.gross_minor)).toBe(r.totals.net_minor);
    expect(Number(t.r.net_sales_minor)).toBe(r.totals.net_after_discounts_minor);
  });

  it('treats a line with no recorded menu price (older or seeded orders) as charged at its price: no price rule, never a negative one', async () => {
    await seedDay();
    // The integrity trigger keeps a line's price from being changed: switch triggers off to make history that predates the column.
    await db.exec(`SET session_replication_role = replica; UPDATE public.order_items SET regular_unit_price = NULL; SET session_replication_role = origin;`);
    const r = await call('reports_sales');
    expect(r.totals.price_rule_minor).toBe(0);
    expect(r.totals.gross_minor).toBe(r.totals.net_minor - r.totals.options_minor);
    for (const i of r.items) {
      expect(i.price_rule_minor).toBe(0);
      expect(i.gross_minor).toBeGreaterThan(0);
      expect(i.gross_minor - i.price_rule_minor + i.options_minor).toBe(i.net_minor);
    }
    expect(r.totals.net_minor).toBe(5100); // the same sales as with the menu prices recorded
  });

  it('is empty, not an error, for a day with no sales', async () => {
    const r = await call('reports_sales');
    expect(r.items).toEqual([]);
    expect(r.options).toEqual([]);
    expect(r.totals).toMatchObject({ quantity: 0, net_minor: 0, discounts_minor: 0 });
  });
});

describe('refunds, voids and discounts: who and why', () => {
  it('lists each with its amount, reason, who did it and the table, newest first, and sums them by kind and by person', async () => {
    await seedDay();
    const r = await call('reports_exceptions');
    const kinds = Object.fromEntries(r.by_kind.map((k: Json) => [k.kind, k]));
    expect(kinds.refund).toEqual({ kind: 'refund', count: 1, amount_minor: 400 });
    expect(kinds.line_void).toEqual({ kind: 'line_void', count: 1, amount_minor: 350 });
    expect(kinds.payment_void).toEqual({ kind: 'payment_void', count: 1, amount_minor: 600 });
    expect(kinds.discount).toEqual({ kind: 'discount', count: 1, amount_minor: 100 });

    const row = (kind: string) => r.rows.find((x: Json) => x.kind === kind);
    expect(row('refund')).toMatchObject({ amount_minor: 400, reason: 'cold fries', by: 'manager', channel: 'table', table_number: 7, method: 'cash' });
    expect(row('line_void')).toMatchObject({ amount_minor: 350, quantity: 1, reason: 'spilled', by: 'manager', item: 'Coca-Cola', table_number: 8 });
    expect(row('payment_void')).toMatchObject({ amount_minor: 600, reason: 'wrong method', method: 'pos_terminal', table_number: 8 });
    expect(row('discount')).toMatchObject({ amount_minor: 100, reason: 'regular guest', adjustment: 'discount_amount', voided: false, by: 'manager' });
    // Newest first.
    const times = r.rows.map((x: Json) => new Date(x.at).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);

    expect(r.by_person).toHaveLength(1);
    expect(r.by_person[0]).toMatchObject({ by: 'manager', count: 4, amount_minor: 1450 });
    expect(r.by_person[0].by_kind).toEqual({ refund: 400, line_void: 350, payment_void: 600, discount: 100 });
    expect(r.truncated).toBe(false);
  });

  it('shows a voided discount in the list but not in the sums, and a staff cancel with its reason', async () => {
    const o = await order(S1, [{ menu_item_id: COLA, quantity: 2 }]);
    const adj = await as<{ adjustment_id: string }>(MANAGER, `SELECT public.apply_adjustment($1, NULL, 'discount_amount', 50, 'birthday', NULL, $2) AS r`, [S1, key()]);
    await as(MANAGER, `SELECT public.void_adjustment($1, 'entered twice', $2) AS r`, [adj.adjustment_id, key()]);
    const o2 = await order(S2, [{ menu_item_id: FRIES, quantity: 1 }]);
    await as(MANAGER, `SELECT public.cancel_order($1, 'guest left') AS r`, [o2]);
    void o;
    const r = await call('reports_exceptions');
    expect(r.rows.find((x: Json) => x.kind === 'discount')).toMatchObject({ voided: true, reason: 'birthday' });
    expect(r.by_kind.find((k: Json) => k.kind === 'discount')).toBeUndefined();
    expect(r.rows.find((x: Json) => x.kind === 'order_cancel')).toMatchObject({ reason: 'guest left', amount_minor: 600, table_number: 8, by: 'manager' });
  });
});

describe('cash tips', () => {
  it('sums the tips recorded at the till by method, waiter and day, and says card tips are not taken in BiH', async () => {
    await seedDay();
    const r = await call('reports_tips');
    expect(r.jurisdiction).toBe('ba-fbih');
    expect(r.card_tips_allowed).toBe(false);
    expect(r.currency).toBe('BAM');
    expect(r.totals).toMatchObject({ tips_minor: 300, cash_minor: 300, payments: 1, avg_tip_pct: 6.8 });
    expect(r.by_method).toEqual([{ method: 'cash', tips_minor: 300, payments: 1 }]);
    expect(r.by_waiter).toEqual([{ waiter: 'Amra', tips_minor: 300, payments: 1, avg_tip_minor: 300 }]);
    expect(r.by_day).toHaveLength(1);
    expect(r.by_day[0].tips_minor).toBe(300);
  });

  it('does not count a voided payment\'s tip', async () => {
    const o = await order(S1, [{ menu_item_id: BURGER, quantity: 1 }]);
    void o;
    const p = await pay(WAITER, S1, 'cash', 2050, 200);
    await as(MANAGER, `SELECT public.void_payment($1, 'typed twice', $2) AS r`, [p.payment_id, key()]);
    expect((await call('reports_tips')).totals).toMatchObject({ tips_minor: 0, payments: 0 });
  });
});

describe('table turn time and spend', () => {
  it('measures sittings that closed within 8 hours and spend per check and per guest, for tables only', async () => {
    await seedDay();
    await db.exec(`
      UPDATE public.table_sessions SET opened_at = ${DAY_START} + interval '10 minutes', closed_at = ${DAY_START} + interval '90 minutes', is_active = false WHERE id = '${S1}';
      UPDATE public.table_sessions SET opened_at = ${DAY_START} + interval '30 minutes', closed_at = ${DAY_START} + interval '70 minutes', is_active = false WHERE id = '${S2}';
    `);
    const r = await call('reports_tables');
    const { rows: [spend] } = await db.query<{ s: string }>(
      `SELECT COALESCE(sum(public.to_minor(total - tip_amount - refunded_amount)), 0)::text AS s FROM public.completed_orders`);
    expect(r.summary).toMatchObject({ checks: 2, turned: 2, left_open: 0, avg_minutes: 60, median_minutes: 60, checks_with_guests: 2, guests: 6 });
    expect(r.summary.spend_minor).toBe(Number(spend.s));
    expect(r.summary.avg_spend_minor).toBe(Math.round(Number(spend.s) / 2));
    expect(r.summary.spend_per_guest_minor).toBe(Math.round(Number(spend.s) / 6));
    expect(r.buckets).toEqual([
      { label: 'under_30', checks: 0 }, { label: '30_60', checks: 1 }, { label: '60_90', checks: 1 }, { label: '90_120', checks: 0 }, { label: 'over_120', checks: 0 }]);
    expect(r.by_table.map((t: Json) => [t.table_number, t.checks, t.avg_minutes])).toEqual([[7, 1, 80], [8, 1, 40]]);
  });

  it('leaves a check that sat open all night out of the minutes, and a check that sold nothing out entirely', async () => {
    await order(S1, [{ menu_item_id: COLA, quantity: 1 }]);
    await db.exec(`UPDATE public.table_sessions SET opened_at = ${DAY_START} + interval '10 minutes', closed_at = ${DAY_START} + interval '14 hours' WHERE id = '${S1}'`);
    const r = await call('reports_tables');
    expect(r.summary).toMatchObject({ checks: 1, turned: 0, left_open: 1, avg_minutes: null });
    expect(r.by_table.map((t: Json) => t.table_number)).toEqual([7]);
  });
});

describe('pickup against table', () => {
  const placePickup = async () => {
    await db.exec(`
      SELECT set_config('tirumi.now', public.business_day()::text || ' 12:00 Europe/Sarajevo', false);
      INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'pickup', true);
      INSERT INTO public.pickup_settings(venue_id, slot_minutes, max_orders_per_slot, lead_minutes, prep_minutes) VALUES ('${VENUE}', 15, 5, 15, 10);
      INSERT INTO public.pickup_hours(venue_id, day_of_week, opens_at, closes_at) SELECT '${VENUE}', d, '08:00', '20:00' FROM generate_series(1, 7) d;
    `);
    await actAs(db, null);
    const { rows } = await db.query<{ r: { pickup_id: string } }>(
      `SELECT public.guest_place_pickup_order($1::jsonb, NULL, 'Amra', '+38761234567', $2::uuid) AS r`,
      [JSON.stringify([{ menu_item_id: BURGER, quantity: 1 }]), '00000000-0000-4000-8000-0000000000aa']);
    await db.exec(`SELECT set_config('tirumi.now', '', false)`);
    return rows[0].r.pickup_id;
  };

  it('splits orders and net sales by channel with shares, and counts pickup orders by how they were placed', async () => {
    await seedDay();
    await placePickup();
    const r = await call('reports_channels');
    const ch = Object.fromEntries(r.channels.map((c: Json) => [c.channel, c]));
    expect(ch.table).toMatchObject({ orders: 3, items: 5 });
    expect(ch.pickup).toMatchObject({ orders: 1, items: 1, net_minor: 1850, avg_order_minor: 1850 });
    expect(ch.table.net_minor + ch.pickup.net_minor).toBe(
      (await db.query<{ s: string }>(`SELECT sum(public.to_minor(total - tip_amount - refunded_amount))::text AS s FROM public.completed_orders`)).rows[0].s * 1);
    expect(ch.table.share_pct + ch.pickup.share_pct).toBeCloseTo(100, 0);
    expect(r.pickup).toMatchObject({ asap: 1, ahead: 0, placed_for_later_day: 0, cancelled: 0 });
    expect(r.by_day).toHaveLength(1);
    expect(r.by_day[0]).toMatchObject({ pickup_minor: 1850, pickup_orders: 1, table_orders: 3 });
  });

  it('keeps take-away out of the table report, and counts a cancelled pickup order with its value', async () => {
    await seedDay();
    const id = await placePickup();
    const before = await call('reports_tables');
    expect(before.by_table.map((t: Json) => t.table_number)).not.toContain(0);
    expect(before.summary.checks).toBe(2);
    await db.exec(`SELECT set_config('tirumi.financial_ctx', 'on', false)`);
    await db.query(`UPDATE public.orders SET status = 'cancelled', cancelled_at = now() WHERE id = (SELECT order_id FROM public.pickup_orders WHERE id = $1)`, [id]);
    await db.exec(`SELECT set_config('tirumi.financial_ctx', '', false)`);
    expect((await call('reports_channels')).pickup).toMatchObject({ cancelled: 1, cancelled_minor: 1850 });
  });
});

describe('the accountant\'s export', () => {
  it('has one row per trading day that agrees with the till\'s totals, with the money by method and the VAT by rate', async () => {
    await seedDay();
    const r = await call('reports_accountant');
    expect(r.currency).toBe('BAM');
    expect(r.jurisdiction).toBe('ba-fbih');
    expect(r.notice).toMatch(/^Not a fiscal document/);
    expect(r.daily).toHaveLength(1);
    const { rows: [t] } = await db.query<{ r: Json }>(
      `SELECT public.till_totals($1, a.starts_at, a.ends_at, NULL) AS r FROM public.business_day_range(${TODAY}) a`, [VENUE]);
    const d = r.daily[0];
    expect(d).toMatchObject({
      orders: 3, gross_minor: 5100, discounts_minor: 100, net_sales_minor: 5000,
      refunds_minor: 400, tips_minor: 300, cash_tips_minor: 300, voids_minor: 350, voids_count: 1,
    });
    expect(d.net_sales_minor).toBe(Number(t.r.net_sales_minor));
    expect(d.gross_minor).toBe(Number(t.r.sales.gross_minor));
    // Received by method: cash 4400 (S1 less its tip) + 600 (S2) - 400 refunded; nothing on the terminal (that payment was voided).
    expect(d.payments).toEqual({ cash: 4600 });
    expect(d.vat_minor).toBe(r.vat.reduce((n: number, v: Json) => n + v.vat_minor, 0));
    expect(r.vat).toHaveLength(1);
    expect(r.vat[0]).toMatchObject({ rate_bp: 1700, gross_minor: 5100 });
    expect(r.vat[0].net_minor + r.vat[0].vat_minor).toBe(5100);
  });

  it('lists the till\'s payments and refunds (not the voided one) with the order numbers and who took them', async () => {
    await seedDay();
    const r = await call('reports_accountant');
    expect(r.payments_total).toBe(3);
    expect(r.payments_truncated).toBe(false);
    const sale = r.payments.find((p: Json) => p.kind === 'sale' && p.tip_minor === 300);
    expect(sale).toMatchObject({ method: 'cash', amount_minor: 4700, channel: 'table', table_number: 7, by: 'Amra' });
    expect(sale.orders.split(', ')).toHaveLength(2);
    expect(r.payments.filter((p: Json) => p.kind === 'refund')).toMatchObject([{ amount_minor: 400, reason: 'cold fries' }]);
    expect(r.payments.every((p: Json) => p.method !== 'pos_terminal')).toBe(true);
    expect(r.items).toHaveLength(3);
    expect(r.sales_totals.net_minor).toBe(5100);
    expect(r.exceptions.by_kind.length).toBe(4);
  });

  it('skips the days with nothing and covers a longer period', async () => {
    await seedDay();
    const r = await call('reports_accountant', MANAGER, `${TODAY} - 6`, TODAY);
    expect(r.daily).toHaveLength(1);
    expect(r.from).not.toBe(r.to);
  });

  it('writes an audit row for a download, and refuses an unknown format', async () => {
    await as(MANAGER, `SELECT public.reports_log_export('accountant', ${TODAY} - 6, ${TODAY}, 'xlsx', $1) AS r`, [key()]);
    const { rows } = await db.query<{ actor_user_id: string; after_state: Json; venue_id: string }>(
      `SELECT actor_user_id, after_state, venue_id FROM public.audit_log WHERE action = 'report.exported'`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor_user_id: MANAGER, venue_id: VENUE });
    expect(rows[0].after_state).toMatchObject({ kind: 'accountant', format: 'xlsx' });
    await expect(as(MANAGER, `SELECT public.reports_log_export('accountant', ${TODAY}, ${TODAY}, 'pdf', $1) AS r`, [key()])).rejects.toThrow(/Unknown export/);
  });
});
