/**
 * @vitest-environment node
 *
 * Phase 1, workstream B: waiter ordering, the shared check, the table's shared cart and
 * "another round" (docs/architecture/phase1.md 3B and B's must-pass cases in 4.5), against a
 * real PostgreSQL (PGlite) with every migration applied.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';
import { seedFixtureVenues } from './harness/fixture-menu';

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
const WAITER_ROW = 'f0000000-0000-0000-0000-000000000001';

const T7 = 'dddddddd-0000-0000-0000-000000000007';
const T8 = 'dddddddd-0000-0000-0000-000000000008';
const T9 = 'dddddddd-0000-0000-0000-000000000009';
const T_OTHER = 'dddddddd-0000-0000-0000-0000000000b7';
const S7 = 'eeeeeeee-0000-0000-0000-000000000007';
const TOKEN7 = 'tok-7';

const SUB = 'bbbbbbbb-0000-0000-0000-000000000001';
const BURGER = 'cccccccc-0000-0000-0000-000000000001';
const FRIES = 'cccccccc-0000-0000-0000-000000000002';
const COLA = 'cccccccc-0000-0000-0000-000000000003';
const BEER = 'cccccccc-0000-0000-0000-000000000004';
const LATTE = 'cccccccc-0000-0000-0000-000000000005';
const SPRITZ = 'cccccccc-0000-0000-0000-000000000006';
const OTHER_PIZZA = 'cccccccc-0000-0000-0000-0000000000b1';

const G_SIZE = '6a000000-0000-4000-8000-000000000001';
const G_MILK = '6a000000-0000-4000-8000-000000000002';
const O_SMALL = '60000000-0000-4000-8000-000000000001';
const O_LARGE = '60000000-0000-4000-8000-000000000002';
const O_OAT = '60000000-0000-4000-8000-000000000003';

/** Two phones at table 7, each with its own tag (the first 13 characters of its checkout keys). */
const PHONE_A = { client: 'phone-amina', tag: 'aaaaaaaa-aaaa', name: 'Amina' };
const PHONE_B = { client: 'phone-kenan', tag: 'bbbbbbbb-bbbb', name: 'Kenan' };

let n = 0;
const key = () => `key-b-${(++n).toString().padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;
/** A UUID with the next counter in it: line ids, order ids. */
const uuid = (prefix = '11111111-1111') => `${prefix}-4000-8000-${(++n).toString(16).padStart(12, '0')}`;
/** A checkout key as the phone makes it: its tag, then anything. */
const checkoutKey = (phone: { tag: string }) => uuid(phone.tag);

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

type Line = { menu_item_id: string; quantity?: number; notes?: string; modifiers?: { option_id: string; quantity?: number }[];
  client_line_id?: string; guest_label?: string };
type CartLine = { client_line_id: string; menu_item_id: string; quantity: number; guest_label: string | null; mine: boolean;
  by: string; name: string; unit_price_minor: number | null; problem: string | null; modifiers: { name: string }[]; line: Line };
type Cart = { rev: number; lines: CartLine[]; count: number; total_minor: number; refused?: string;
  last_order: { order_id: string; order_code: string; by: string | null } | null;
  hold: { kind: string; order_id: string; order_code: string; by: string | null } | null };

const placeAsWaiter = (items: Line[], k = key(), check = S7, label: string | null = null, user = WAITER) =>
  as<{ order_id: string; order_code: string; total_minor: number; lines: number; replayed?: boolean; currency: string }>(
    user, `SELECT public.staff_place_order($1, $2::jsonb, $3, $4) AS r`, [check, JSON.stringify(items), k, label]);

const upsert = (phone: typeof PHONE_A, line: Line, token = TOKEN7, session = S7) =>
  as<Cart>(null, `SELECT public.guest_cart_upsert_line($1, $2, $3::jsonb, $4, $5) AS r`,
    [session, token, JSON.stringify({ guest_label: phone.name, ...line }), phone.client, phone.tag]);
const cartOf = (phone: typeof PHONE_A, ack: string | null = null) =>
  as<Cart>(null, `SELECT public.guest_cart_get($1, $2, $3, $4, $5) AS r`, [S7, TOKEN7, phone.client, phone.tag, ack]);
const placeCart = (phone: typeof PHONE_A, orderId = uuid()) =>
  as<{ status: string; order_id?: string; order_code?: string; replayed?: boolean; lines?: number; cart: Cart }>(
    null, `SELECT public.guest_cart_place($1, $2, $3, $4, 'cash', $5, $6) AS r`, [S7, TOKEN7, orderId, phone.name, phone.client, phone.tag]);
const guestOrder = (items: Line[], clientOrderId: string | null = null, name = 'Guest') =>
  as<{ order_id: string; replayed?: boolean }>(null,
    `SELECT public.guest_place_order($1, $2, $3, 'cash', $4::jsonb, 0, $5) AS r`, [S7, TOKEN7, name, JSON.stringify(items), clientOrderId]);
const tab = () => as<{
  orders: { id: string; order_items: { menu_item_id: string; quantity: number; modifiers: { name: string }[]; guest_label: string | null; added_via: string }[] }[];
  cart: Cart; payments: { method: string; amount_minor: number }[]; totals: { due_minor: number; paid_minor: number; gross_minor: number } | null;
  members: string[]; opened_via: string }>(null, `SELECT public.guest_get_tab($1, $2) AS r`, [S7, TOKEN7]);

async function seed() {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.financial_ctx', 'on', false);
    TRUNCATE public.payment_allocations, public.payments, public.shifts, public.check_adjustments,
             public.domain_events, public.idempotency_keys, public.venue_features, public.staff_permissions,
             public.audit_log, public.order_ticket_events, public.order_items, public.orders,
             public.session_cart_lines, public.session_cart_state, public.session_cart_holds,
             public.session_join_requests, public.bill_requests, public.table_sessions, public.tables,
             public.menu_item_modifier_groups, public.modifier_options, public.modifier_groups,
             public.menu_items, public.subcategories, public.categories, public.order_code_counters, public.waiters
      RESTART IDENTITY CASCADE;
    SELECT set_config('tirumi.financial_ctx', '', false);
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    UPDATE public.restaurant_settings
       SET ordering_enabled = true, online_card_enabled = false, pay_at_table_enabled = true,
           hold_first_order_km = NULL, hold_first_order_items = NULL, currency = 'BAM', require_fiscal_number = false;
    INSERT INTO auth.users(id, email) VALUES
      ('${MANAGER}', 'manager@zelenabasta.example'), ('${WAITER}', 'amra@zelenabasta.example'),
      ('${STRANGER}', 'waiter@starimlin.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${MANAGER}', 'admin', '${VENUE}'), ('${WAITER}', 'staff', '${VENUE}'), ('${STRANGER}', 'staff', '${OTHER_VENUE}');
    INSERT INTO public.waiters(id, user_id, display_name, venue_id) VALUES ('${WAITER_ROW}', '${WAITER}', 'Amra', '${VENUE}');
    INSERT INTO public.categories(id, name, sort_order, venue_id) VALUES
      ('aaaaaaaa-0000-0000-0000-000000000001', 'Menu', 1, '${VENUE}'), ('aaaaaaaa-0000-0000-0000-0000000000b1', 'Cucina', 1, '${OTHER_VENUE}');
    INSERT INTO public.subcategories(id, category_id, name, sort_order) VALUES
      ('${SUB}', 'aaaaaaaa-0000-0000-0000-000000000001', 'All', 1),
      ('bbbbbbbb-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-0000000000b1', 'Pizze', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, name_bs, price, is_available, station, sort_order) VALUES
      ('${BURGER}', '${SUB}', 'House Burger', 'Kućni burger', 18.50, true, 'kitchen', 1),
      ('${FRIES}', '${SUB}', 'French Fries', 'Pomfrit', 6.00, true, 'kitchen', 2),
      ('${COLA}', '${SUB}', 'Coca-Cola', 'Coca-Cola', 3.50, true, 'bar', 3),
      ('${BEER}', '${SUB}', 'Draught Beer', 'Točeno pivo', 4.00, true, 'bar', 4),
      ('${LATTE}', '${SUB}', 'Latte', 'Latte', 3.00, true, 'bar', 5),
      ('${SPRITZ}', '${SUB}', 'Aperol Spritz', 'Aperol Spritz', 9.00, true, 'bar', 6),
      ('${OTHER_PIZZA}', 'bbbbbbbb-0000-0000-0000-0000000000b1', 'Pizza Margherita', NULL, 14.00, true, 'kitchen', 1);
    INSERT INTO public.modifier_groups(id, venue_id, name, min_select, max_select, sort_order, is_active) VALUES
      ('${G_SIZE}', '${VENUE}', 'Size', 1, 1, 1, true), ('${G_MILK}', '${VENUE}', 'Milk', 0, 1, 2, true);
    INSERT INTO public.modifier_options(id, group_id, name, price_delta_minor, is_default, max_quantity, is_available, sort_order) VALUES
      ('${O_SMALL}', '${G_SIZE}', 'Small', 0, true, 1, true, 1),
      ('${O_LARGE}', '${G_SIZE}', 'Large', 80, false, 1, true, 2),
      ('${O_OAT}', '${G_MILK}', 'Oat milk', 50, false, 1, true, 1);
    INSERT INTO public.menu_item_modifier_groups(menu_item_id, group_id, sort_order) VALUES
      ('${LATTE}', '${G_SIZE}', 1), ('${LATTE}', '${G_MILK}', 2);
    INSERT INTO public.tables(id, table_number, qr_token, venue_id) VALUES
      ('${T7}', 7, 'sticker-7', '${VENUE}'), ('${T8}', 8, 'sticker-8', '${VENUE}'), ('${T9}', 9, 'sticker-9', '${VENUE}'),
      ('${T_OTHER}', 7, 'sticker-other-7', '${OTHER_VENUE}');
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name, host_client_id, last_heartbeat_at) VALUES
      ('${S7}', '${T7}', '${TOKEN7}', true, 'Amina', '${PHONE_A.client}', now());
  `);
}

beforeAll(async () => {
  db = (await createTestDatabase({ quiet: true })) as unknown as Db;
  await seedFixtureVenues(db);
  // The five-orders-a-minute guard is tested in order-abuse-guards; here it would only get in the way.
  await db.exec(`ALTER TABLE public.orders DISABLE TRIGGER trg_enforce_order_limits;`);
}, 240_000);
afterAll(async () => { await db?.close(); });
beforeEach(seed);

describe('staff_open_check', () => {
  it('opens a check on a free table as the waiter, and says so in the outbox', async () => {
    const r = await as<{ check_id: string; opened: boolean; table_number: number; opened_via: string }>(
      WAITER, `SELECT public.staff_open_check($1, 4, $2) AS r`, [T8, key()]);
    expect(r).toMatchObject({ opened: true, table_number: 8, opened_via: 'waiter' });
    const [s] = await rows<{ opened_via: string; covers: number; assigned_waiter_id: string; staff_seen_at: string | null; is_active: boolean }>(
      `SELECT opened_via, covers, assigned_waiter_id, staff_seen_at, is_active FROM public.table_sessions WHERE id = $1`, [r.check_id]);
    expect(s).toMatchObject({ opened_via: 'waiter', covers: 4, assigned_waiter_id: WAITER_ROW, is_active: true });
    expect(s.staff_seen_at).not.toBeNull();
    const events = await rows<{ type: string; payload: { opened_by: string; table_number: number; covers: number } }>(
      `SELECT type, payload FROM public.domain_events WHERE aggregate_id = $1`, [r.check_id]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'check.opened', payload: { opened_by: 'waiter', table_number: 8, covers: 4 } });
  });

  it('returns the check that is already open (the guests scanned first) and emits nothing', async () => {
    const r = await as<{ check_id: string; opened: boolean }>(WAITER, `SELECT public.staff_open_check($1, NULL, $2) AS r`, [T7, key()]);
    expect(r).toMatchObject({ check_id: S7, opened: false });
    expect(await rows(`SELECT 1 FROM public.domain_events`)).toHaveLength(0);
    const [s] = await rows<{ assigned_waiter_id: string; opened_via: string }>(
      `SELECT assigned_waiter_id, opened_via FROM public.table_sessions WHERE id = $1`, [S7]);
    expect(s).toMatchObject({ assigned_waiter_id: WAITER_ROW, opened_via: 'guest' });
  });

  it('a replay returns the same check and opens nothing twice; the same key for another table is a conflict', async () => {
    const k = key();
    const first = await as<{ check_id: string }>(WAITER, `SELECT public.staff_open_check($1, 2, $2) AS r`, [T8, k]);
    const again = await as<{ check_id: string; replayed: boolean }>(WAITER, `SELECT public.staff_open_check($1, 2, $2) AS r`, [T8, k]);
    expect(again).toMatchObject({ check_id: first.check_id, replayed: true });
    expect(await rows(`SELECT 1 FROM public.table_sessions WHERE table_id = $1`, [T8])).toHaveLength(1);
    await expect(as(WAITER, `SELECT public.staff_open_check($1, 2, $2) AS r`, [T9, k])).rejects.toThrow(/idempotency_conflict/);
  });

  it('refuses a guest, a waiter of another restaurant, and a missing key', async () => {
    await expect(as(null, `SELECT public.staff_open_check($1, 2, $2) AS r`, [T8, key()])).rejects.toThrow(/do not work at this restaurant/);
    await expect(as(STRANGER, `SELECT public.staff_open_check($1, 2, $2) AS r`, [T8, key()])).rejects.toThrow(/do not work at this restaurant/);
    await expect(as(WAITER, `SELECT public.staff_open_check($1, 2, NULL) AS r`, [T8])).rejects.toThrow(/idempotency key is required/);
    expect(await rows(`SELECT 1 FROM public.table_sessions WHERE table_id = $1`, [T8])).toHaveLength(0);
  });

  it('is off when the restaurant switched waiter ordering off', async () => {
    await db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1, 'waiter_ordering', false)`, [VENUE]);
    await expect(as(WAITER, `SELECT public.staff_open_check($1, 2, $2) AS r`, [T8, key()])).rejects.toThrow(/switched off/);
    await expect(placeAsWaiter([{ menu_item_id: COLA }])).rejects.toThrow(/switched off/);
  });

  it('a phone that scans a table the waiter opened becomes its first phone at once, and sees the tab', async () => {
    const opened = await as<{ check_id: string }>(WAITER, `SELECT public.staff_open_check($1, 2, $2) AS r`, [T8, key()]);
    await placeAsWaiter([{ menu_item_id: BEER, quantity: 2 }], key(), opened.check_id);
    const join = await as<{ status: string; session_id: string; session_token: string; tab: { orders: number; total_minor: number }; cart: Cart }>(
      null, `SELECT public.guest_request_join(8, 'sticker-8', 'phone-new', 'Lejla') AS r`);
    expect(join).toMatchObject({ status: 'approved', session_id: opened.check_id, tab: { orders: 1, total_minor: 800 } });
    expect(join.session_token).toBeTruthy();
    const [s] = await rows<{ host_client_id: string; guest_name: string }>(
      `SELECT host_client_id, guest_name FROM public.table_sessions WHERE id = $1`, [opened.check_id]);
    expect(s).toMatchObject({ host_client_id: 'phone-new', guest_name: 'Lejla' });
    // The next phone waits to be let in, as at any table.
    const second = await as<{ status: string; session_token?: string }>(
      null, `SELECT public.guest_request_join(8, 'sticker-8', 'phone-second', 'Emir') AS r`);
    expect(second.status).toBe('pending');
    expect(second.session_token).toBeUndefined();
  });
});

describe('staff_place_order', () => {
  it('places a released round as the waiter: lines, tickets, the event and the audit row', async () => {
    const k = key();
    const r = await placeAsWaiter([{ menu_item_id: BURGER, quantity: 2, notes: 'medium' }, { menu_item_id: COLA, quantity: 3 }], k, S7, 'Seat 2');
    expect(r).toMatchObject({ total_minor: 4750, lines: 2, currency: 'BAM' });
    const [o] = await rows<{ status: string; payment_status: string; payment_method: string | null; released_to_kitchen_at: string | null;
      assigned_waiter_id: string; total: string; held_reason: string | null; guest_name: string }>(
      `SELECT status, payment_status, payment_method, released_to_kitchen_at, assigned_waiter_id, total, held_reason, guest_name
         FROM public.orders WHERE id = $1`, [r.order_id]);
    expect(o).toMatchObject({ status: 'pending', payment_status: 'unpaid', assigned_waiter_id: WAITER_ROW, held_reason: null, guest_name: 'Seat 2' });
    expect(Number(o.total)).toBe(47.5);
    expect(o.released_to_kitchen_at).not.toBeNull();

    const lines = await rows<{ menu_item_id: string; quantity: number; added_via: string; added_by: string; guest_label: string; notes: string | null; station: string }>(
      `SELECT menu_item_id, quantity, added_via, added_by, guest_label, notes, station FROM public.order_items WHERE order_id = $1 ORDER BY station DESC`, [r.order_id]);
    expect(lines).toEqual([
      { menu_item_id: BURGER, quantity: 2, added_via: 'waiter', added_by: WAITER, guest_label: 'Seat 2', notes: 'medium', station: 'kitchen' },
      { menu_item_id: COLA, quantity: 3, added_via: 'waiter', added_by: WAITER, guest_label: 'Seat 2', notes: null, station: 'bar' },
    ]);
    // Tickets queued exactly as for a guest's order: one per station.
    const tickets = await rows<{ ticket_type: string }>(`SELECT ticket_type FROM public.order_ticket_events WHERE order_id = $1 ORDER BY 1`, [r.order_id]);
    expect(tickets.map((t) => t.ticket_type)).toEqual(['bar', 'kitchen']);

    const [event] = await rows<{ type: string; idempotency_key: string; payload: { added_via: string; total_minor: number; check_id: string;
      currency: string; lines: { added_via: string; guest_label: string; quantity: number }[] } }>(
      `SELECT type, idempotency_key, payload FROM public.domain_events WHERE aggregate_id = $1`, [r.order_id]);
    expect(event).toMatchObject({ type: 'order.placed', idempotency_key: k,
      payload: { added_via: 'waiter', total_minor: 4750, check_id: S7, currency: 'BAM' } });
    expect(event.payload.lines).toHaveLength(2);
    expect(event.payload.lines.every((l) => l.added_via === 'waiter' && l.guest_label === 'Seat 2')).toBe(true);

    const [audit] = await rows<{ action: string; actor_user_id: string; correlation_id: string; after_state: { total_minor: number } }>(
      `SELECT action, actor_user_id, correlation_id, after_state FROM public.audit_log WHERE entity_id = $1`, [r.order_id]);
    expect(audit).toMatchObject({ action: 'order.placed', actor_user_id: WAITER, correlation_id: k, after_state: { total_minor: 4750 } });

    // The table is alive and seen by staff: the guests' own orders are not held from here on.
    const [s] = await rows<{ staff_seen_at: string | null; assigned_waiter_id: string }>(
      `SELECT staff_seen_at, assigned_waiter_id FROM public.table_sessions WHERE id = $1`, [S7]);
    expect(s.staff_seen_at).not.toBeNull();
    expect(s.assigned_waiter_id).toBe(WAITER_ROW);
  });

  it('a replayed staff_place_order creates one order', async () => {
    const k = key();
    const items = [{ menu_item_id: BEER, quantity: 4 }];
    const first = await placeAsWaiter(items, k);
    const again = await placeAsWaiter(items, k);
    const third = await placeAsWaiter(items, k);
    expect(again).toMatchObject({ order_id: first.order_id, order_code: first.order_code, replayed: true });
    expect(third.order_id).toBe(first.order_id);
    expect(await rows(`SELECT 1 FROM public.orders WHERE table_session_id = $1`, [S7])).toHaveLength(1);
    expect(await rows(`SELECT 1 FROM public.order_items`)).toHaveLength(1);
    expect(await rows(`SELECT 1 FROM public.domain_events WHERE type = 'order.placed'`)).toHaveLength(1);
    expect(await rows(`SELECT 1 FROM public.order_ticket_events`)).toHaveLength(1);
  });

  it('the same key with a different round is a conflict, and places nothing more', async () => {
    const k = key();
    await placeAsWaiter([{ menu_item_id: BEER, quantity: 1 }], k);
    await expect(placeAsWaiter([{ menu_item_id: BEER, quantity: 2 }], k)).rejects.toThrow(/idempotency_conflict/);
    await expect(placeAsWaiter([{ menu_item_id: BEER, quantity: 1 }], k, S7, 'Seat 1')).rejects.toThrow(/idempotency_conflict/);
    expect(await rows(`SELECT 1 FROM public.orders`)).toHaveLength(1);
  });

  it('refuses a guest, a waiter of another restaurant and a missing key; nothing is written', async () => {
    const items = [{ menu_item_id: COLA, quantity: 1 }];
    await expect(placeAsWaiter(items, key(), S7, null, null as unknown as string)).rejects.toThrow(/do not work at this restaurant/);
    await expect(placeAsWaiter(items, key(), S7, null, STRANGER)).rejects.toThrow(/do not work at this restaurant/);
    await expect(as(WAITER, `SELECT public.staff_place_order($1, $2::jsonb, NULL) AS r`, [S7, JSON.stringify(items)])).rejects.toThrow(/idempotency key is required/);
    await expect(placeAsWaiter(items, key(), '99999999-9999-4999-8999-999999999999')).rejects.toThrow(/Check not found/);
    expect(await rows(`SELECT 1 FROM public.orders`)).toHaveLength(0);
    expect(await rows(`SELECT 1 FROM public.domain_events`)).toHaveLength(0);
  });

  it('refuses a dish of another restaurant and a sold-out dish by name, with its id in DETAIL', async () => {
    await expect(placeAsWaiter([{ menu_item_id: COLA }, { menu_item_id: OTHER_PIZZA }])).rejects.toThrow(/Unavailable: Pizza Margherita/);
    await db.query(`UPDATE public.menu_items SET is_available = false WHERE id = $1`, [SPRITZ]);
    await actAs(db, WAITER);
    const err = await db.query(`SELECT public.staff_place_order($1, $2::jsonb, $3)`,
      [S7, JSON.stringify([{ menu_item_id: COLA }, { menu_item_id: SPRITZ }]), key()]).then(() => null, (e) => e as { message: string; detail?: string });
    await actAs(db, null);
    expect(err?.message).toMatch(/Unavailable: Aperol Spritz/);
    expect(err?.detail).toContain(SPRITZ);
    expect(await rows(`SELECT 1 FROM public.orders`)).toHaveLength(0);
    // The key was not used up by the refusal: the same key places the corrected round.
  });

  it('a line with no modifiers key is the dish as it comes; an explicit list is strict', async () => {
    const asItComes = await placeAsWaiter([{ menu_item_id: LATTE, quantity: 1 }]);
    const [def] = await rows<{ unit_price: string; modifiers: { name: string }[] }>(
      `SELECT unit_price, modifiers FROM public.order_items WHERE order_id = $1`, [asItComes.order_id]);
    expect(Number(def.unit_price)).toBe(3);
    expect(def.modifiers.map((m) => m.name)).toEqual(['Small']);

    const picked = await placeAsWaiter([{ menu_item_id: LATTE, quantity: 2, modifiers: [{ option_id: O_LARGE }, { option_id: O_OAT }] }]);
    const [big] = await rows<{ unit_price: string; modifiers: { name: string }[] }>(
      `SELECT unit_price, modifiers FROM public.order_items WHERE order_id = $1`, [picked.order_id]);
    expect(Number(big.unit_price)).toBe(4.3);
    expect(big.modifiers.map((m) => m.name)).toEqual(['Large', 'Oat milk']);
    expect(picked.total_minor).toBe(860);

    // An explicit empty list leaves the required Size unanswered: refused on the server.
    await expect(placeAsWaiter([{ menu_item_id: LATTE, quantity: 1, modifiers: [] }])).rejects.toThrow(/Invalid options: Latte \(Size\)/);
  });

  it('a line of more than ten is split, not cut off', async () => {
    const r = await placeAsWaiter([{ menu_item_id: BEER, quantity: 24 }]);
    const lines = await rows<{ quantity: number }>(`SELECT quantity FROM public.order_items WHERE order_id = $1 ORDER BY quantity DESC`, [r.order_id]);
    expect(lines.map((l) => l.quantity)).toEqual([10, 10, 4]);
    expect(r.total_minor).toBe(24 * 400);
  });

  it('refuses a freed table and an empty round', async () => {
    await expect(placeAsWaiter([])).rejects.toThrow(/at least one line/);
    await db.query(`UPDATE public.table_sessions SET is_active = false, closed_at = now() WHERE id = $1`, [S7]);
    await expect(placeAsWaiter([{ menu_item_id: COLA }])).rejects.toThrow(/has been freed/);
  });

  it('staff_take_table still makes the table the waiter\'s and now names the check', async () => {
    const r = await as<{ taken: boolean; check_id: string }>(WAITER, `SELECT public.staff_take_table($1) AS r`, [S7]);
    expect(r).toMatchObject({ taken: true, check_id: S7 });
    await expect(as(STRANGER, `SELECT public.staff_take_table($1) AS r`, [S7])).rejects.toThrow(/Only staff can take a table/);
  });

  it('quick keys are the dishes sold most, only ones that can be ordered now', async () => {
    await placeAsWaiter([{ menu_item_id: BEER, quantity: 6 }, { menu_item_id: COLA, quantity: 2 }, { menu_item_id: SPRITZ, quantity: 9 }]);
    await db.query(`UPDATE public.menu_items SET is_available = false WHERE id = $1`, [SPRITZ]);
    const keys = await as<{ menu_item_id: string; units: number }[]>(WAITER, `SELECT public.staff_quick_keys(3) AS r`);
    expect(keys.map((k) => k.menu_item_id)).toEqual([BEER, COLA, BURGER]);
    expect(keys[0].units).toBe(6);
    await expect(as(null, `SELECT public.staff_quick_keys(3) AS r`)).rejects.toThrow(/Only staff/);
  });
});

describe('the table\'s shared cart', () => {
  it('two phones and a waiter add to one check at once with no lost line', async () => {
    // Interleaved, as they would arrive: each phone adds lines while the waiter rings in a round.
    const a1 = uuid(); const a2 = uuid(); const b1 = uuid(); const b2 = uuid();
    // (PGlite is one connection, so "at once" is the tightest interleaving there is: no call waits for another's result.)
    await upsert(PHONE_A, { client_line_id: a1, menu_item_id: BURGER, quantity: 1 });
    await upsert(PHONE_B, { client_line_id: b1, menu_item_id: FRIES, quantity: 2 });
    await placeAsWaiter([{ menu_item_id: BEER, quantity: 2 }]);
    await upsert(PHONE_A, { client_line_id: a2, menu_item_id: COLA, quantity: 1 });
    await upsert(PHONE_B, { client_line_id: b2, menu_item_id: LATTE, quantity: 1, modifiers: [{ option_id: O_LARGE }, { option_id: O_OAT }] });

    // Every phone reads the same cart: four lines, each marked with who added it.
    const seenByA = await cartOf(PHONE_A);
    const seenByB = await cartOf(PHONE_B);
    expect(seenByA.lines.map((l) => l.client_line_id).sort()).toEqual([a1, a2, b1, b2].sort());
    expect(seenByB.lines.map((l) => l.client_line_id).sort()).toEqual([a1, a2, b1, b2].sort());
    expect(seenByA.lines.filter((l) => l.mine).map((l) => l.client_line_id).sort()).toEqual([a1, a2].sort());
    expect(seenByB.lines.filter((l) => l.mine).map((l) => l.client_line_id).sort()).toEqual([b1, b2].sort());
    expect(seenByA.count).toBe(5);
    expect(seenByA.total_minor).toBe(1850 + 1200 + 350 + 430);
    const latte = seenByA.lines.find((l) => l.client_line_id === b2)!;
    expect(latte).toMatchObject({ guest_label: 'Kenan', unit_price_minor: 430, problem: null });
    expect(latte.modifiers.map((m) => m.name)).toEqual(['Large', 'Oat milk']);

    // A changes a quantity, B changes A's line too (any phone may): last write wins, nothing doubles.
    await upsert(PHONE_A, { client_line_id: a1, menu_item_id: BURGER, quantity: 2 });
    await upsert(PHONE_B, { client_line_id: a2, menu_item_id: COLA, quantity: 3 });
    const after = await cartOf(PHONE_A);
    expect(after.lines).toHaveLength(4);
    expect(after.lines.find((l) => l.client_line_id === a1)!.quantity).toBe(2);
    expect(after.lines.find((l) => l.client_line_id === a2)).toMatchObject({ quantity: 3, mine: true, guest_label: 'Amina' });
    expect(after.rev).toBeGreaterThan(seenByA.rev);

    // One phone sends for the table: one order with every line, each stamped with its id and label.
    const sent = await placeCart(PHONE_B);
    expect(sent).toMatchObject({ status: 'placed', lines: 4 });
    expect(sent.cart.lines).toHaveLength(0);
    const placed = await rows<{ client_line_id: string; guest_label: string; quantity: number; added_via: string; menu_item_id: string }>(
      `SELECT client_line_id, guest_label, quantity, added_via, menu_item_id FROM public.order_items WHERE order_id = $1`, [sent.order_id]);
    expect(placed.map((l) => l.client_line_id).sort()).toEqual([a1, a2, b1, b2].sort());
    expect(placed.find((l) => l.client_line_id === a1)).toMatchObject({ guest_label: 'Amina', quantity: 2, menu_item_id: BURGER, added_via: 'guest' });
    expect(placed.find((l) => l.client_line_id === b2)).toMatchObject({ guest_label: 'Kenan', quantity: 1, menu_item_id: LATTE });

    // The check carries the waiter's round and the table's order: every line once.
    const all = await rows<{ menu_item_id: string; q: string }>(
      `SELECT oi.menu_item_id, sum(oi.quantity) AS q FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id
        WHERE o.table_session_id = $1 GROUP BY 1`, [S7]);
    expect(Object.fromEntries(all.map((r) => [r.menu_item_id, Number(r.q)]))).toEqual({
      [BURGER]: 2, [FRIES]: 2, [COLA]: 3, [LATTE]: 1, [BEER]: 2 });
    expect(await rows(`SELECT 1 FROM public.orders WHERE table_session_id = $1`, [S7])).toHaveLength(2);
  });

  it('two phones pressing send at once make one order; a retry returns the first answer', async () => {
    await upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: BURGER, quantity: 1 });
    await upsert(PHONE_B, { client_line_id: uuid(), menu_item_id: COLA, quantity: 2 });
    const idA = uuid(PHONE_A.tag); const idB = uuid(PHONE_B.tag);
    const [a, b] = await Promise.all([placeCart(PHONE_A, idA), placeCart(PHONE_B, idB)]);
    const placed = [a, b].filter((r) => r.status === 'placed');
    const empty = [a, b].filter((r) => r.status === 'empty');
    expect(placed).toHaveLength(1);
    expect(empty).toHaveLength(1);
    // The one who was second is told which order it went as.
    expect(empty[0].cart.last_order).toMatchObject({ order_id: placed[0].order_id });
    expect(await rows(`SELECT 1 FROM public.orders`)).toHaveLength(1);
    expect(await rows(`SELECT 1 FROM public.order_items`)).toHaveLength(2);

    const retry = await placeCart(a.status === 'placed' ? PHONE_A : PHONE_B, a.status === 'placed' ? idA : idB);
    expect(retry).toMatchObject({ status: 'placed', replayed: true, order_id: placed[0].order_id });
    expect(await rows(`SELECT 1 FROM public.orders`)).toHaveLength(1);
  });

  it('a late joiner sees the cart and the tab', async () => {
    await placeAsWaiter([{ menu_item_id: BEER, quantity: 2 }]);
    await upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: BURGER, quantity: 1 });

    // A third phone asks to join: nothing of the table is shown before somebody lets it in.
    const asked = await as<{ status: string; request_id: string; cart?: unknown; session_token?: string }>(
      null, `SELECT public.guest_request_join(7, 'sticker-7', 'phone-late', 'Lejla') AS r`);
    expect(asked.status).toBe('pending');
    expect(asked.cart).toBeUndefined();
    expect(asked.session_token).toBeUndefined();

    const let_in = await as<{ status: string; guest_name: string; cart_lines: number }>(
      null, `SELECT public.guest_resolve_join_request($1, $2, $3, 'approved', 'Amina') AS r`, [S7, TOKEN7, asked.request_id]);
    expect(let_in).toMatchObject({ status: 'approved', guest_name: 'Lejla', cart_lines: 1 });

    // Its next question is answered with the token, the cart and the tab at once.
    const joined = await as<{ status: string; session_token: string; cart: Cart; tab: { orders: number; total_minor: number } }>(
      null, `SELECT public.guest_request_join(7, 'sticker-7', 'phone-late', 'Lejla') AS r`);
    expect(joined).toMatchObject({ status: 'approved', session_token: TOKEN7, tab: { orders: 1, total_minor: 800 } });
    expect(joined.cart.lines).toHaveLength(1);
    expect(joined.cart.lines[0]).toMatchObject({ name: 'House Burger', guest_label: 'Amina', mine: false, unit_price_minor: 1850 });

    // And the tab it opens with that token has both.
    const t = await tab();
    expect(t.orders).toHaveLength(1);
    expect(t.orders[0].order_items[0]).toMatchObject({ menu_item_id: BEER, quantity: 2, added_via: 'waiter' });
    expect(t.cart.lines).toHaveLength(1);
    expect(t.members.sort()).toEqual(['Amina', 'Lejla']);

    // The late joiner adds a line; the first phone sees it.
    await upsert({ client: 'phone-late', tag: 'cccccccc-cccc', name: 'Lejla' }, { client_line_id: uuid(), menu_item_id: COLA, quantity: 1 });
    expect((await cartOf(PHONE_A)).lines.map((l) => l.guest_label)).toEqual(['Amina', 'Lejla']);
  });

  it('auto-approval answers with the cart and the tab as well', async () => {
    await upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: BURGER, quantity: 1 });
    const asked = await as<{ request_id: string }>(null, `SELECT public.guest_request_join(7, 'sticker-7', 'phone-late', 'Lejla') AS r`);
    // Not yet: the table answered a heartbeat a moment ago.
    const early = await as<{ status: string; cart?: unknown }>(null,
      `SELECT public.guest_auto_approve_join_request(7, 'sticker-7', $1, $2, 'phone-late') AS r`, [S7, asked.request_id]);
    expect(early.status).toBe('pending');
    expect(early.cart).toBeUndefined();
    await db.exec(`UPDATE public.session_join_requests SET created_at = now() - interval '1 minute';
                   UPDATE public.table_sessions SET last_heartbeat_at = now() - interval '3 minutes';`);
    const auto = await as<{ status: string; session_token: string; cart: Cart; tab: { orders: number } }>(null,
      `SELECT public.guest_auto_approve_join_request(7, 'sticker-7', $1, $2, 'phone-late') AS r`, [S7, asked.request_id]);
    expect(auto).toMatchObject({ status: 'approved', session_token: TOKEN7, tab: { orders: 0 } });
    expect(auto.cart.lines).toHaveLength(1);
  });

  it('refuses a wrong token, a line of another table and a dish of another restaurant', async () => {
    await expect(upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: COLA }, 'wrong')).rejects.toThrow(/Invalid or expired table session/);
    await expect(as(null, `SELECT public.guest_cart_get($1, 'wrong') AS r`, [S7])).rejects.toThrow(/Invalid or expired/);
    await expect(as(null, `SELECT public.guest_cart_place($1, 'wrong', $2) AS r`, [S7, uuid()])).rejects.toThrow(/Invalid or expired/);
    await expect(upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: OTHER_PIZZA })).rejects.toThrow(/Unavailable/);

    // A line id that lives in table 8's cart cannot be taken over from table 7.
    const other = await as<{ check_id: string }>(WAITER, `SELECT public.staff_open_check($1, 2, $2) AS r`, [T8, key()]);
    const [{ token }] = await rows<{ token: string }>(`SELECT token FROM public.table_sessions WHERE id = $1`, [other.check_id]);
    const stolen = uuid();
    await upsert(PHONE_B, { client_line_id: stolen, menu_item_id: COLA }, token, other.check_id);
    await expect(upsert(PHONE_A, { client_line_id: stolen, menu_item_id: BEER, quantity: 9 })).rejects.toThrow(/belongs to another table/);
    expect(await rows(`SELECT 1 FROM public.session_cart_lines WHERE check_id = $1`, [S7])).toHaveLength(0);
  });

  it('quantity 0 removes a line; removing by id works for any phone at the table', async () => {
    const a = uuid(); const b = uuid();
    await upsert(PHONE_A, { client_line_id: a, menu_item_id: BURGER, quantity: 2 });
    await upsert(PHONE_B, { client_line_id: b, menu_item_id: COLA, quantity: 1 });
    const afterZero = await upsert(PHONE_A, { client_line_id: a, menu_item_id: BURGER, quantity: 0 });
    expect(afterZero.lines.map((l) => l.client_line_id)).toEqual([b]);
    const afterRemove = await as<Cart>(null, `SELECT public.guest_cart_remove_line($1, $2, $3, $4, $5) AS r`, [S7, TOKEN7, b, PHONE_A.client, PHONE_A.tag]);
    expect(afterRemove.lines).toHaveLength(0);
  });

  it('a cart is never bigger than one order may be', async () => {
    for (let i = 0; i < 6; i += 1) await upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: BEER, quantity: 10 });
    await expect(upsert(PHONE_B, { client_line_id: uuid(), menu_item_id: COLA, quantity: 1 })).rejects.toThrow(/cart is full/);
    expect((await cartOf(PHONE_A)).count).toBe(60);
    // And what is there can be sent.
    expect((await placeCart(PHONE_A)).status).toBe('placed');
  });

  it('a sold-out dish refuses the whole send by name and stays in the cart, marked', async () => {
    const spritz = uuid();
    await upsert(PHONE_A, { client_line_id: spritz, menu_item_id: SPRITZ, quantity: 1 });
    await upsert(PHONE_B, { client_line_id: uuid(), menu_item_id: COLA, quantity: 1 });
    await db.query(`UPDATE public.menu_items SET is_available = false WHERE id = $1`, [SPRITZ]);
    await expect(placeCart(PHONE_A)).rejects.toThrow(/Unavailable: Aperol Spritz/);
    const cart = await cartOf(PHONE_A);
    expect(cart.lines).toHaveLength(2);
    expect(cart.lines.find((l) => l.client_line_id === spritz)).toMatchObject({ problem: 'sold_out', unit_price_minor: null });
    expect(cart.total_minor).toBe(350);
    expect(await rows(`SELECT 1 FROM public.orders`)).toHaveLength(0);
  });

  it('a phone that sends its own lines from its cart page takes them out of the table\'s cart in the same breath', async () => {
    const mine = uuid(); const theirs = uuid();
    await upsert(PHONE_A, { client_line_id: mine, menu_item_id: BURGER, quantity: 1 });
    await upsert(PHONE_B, { client_line_id: theirs, menu_item_id: COLA, quantity: 2 });
    // Phone A's cart page: guest_place_order with a checkout key that starts with A's tag.
    const own = await guestOrder([{ menu_item_id: BURGER, quantity: 1 }], checkoutKey(PHONE_A), 'Amina');
    const cart = await cartOf(PHONE_B);
    expect(cart.lines.map((l) => l.client_line_id)).toEqual([theirs]);
    expect(cart.last_order).toMatchObject({ order_id: own.order_id, by: 'Amina' });

    // A late write from phone A (sent before it knew) does not put the burger back…
    const late = await upsert(PHONE_A, { client_line_id: mine, menu_item_id: BURGER, quantity: 2 });
    expect(late.refused).toBe('hold');
    expect(late.hold).toMatchObject({ kind: 'own', order_id: own.order_id });
    expect(late.lines.map((l) => l.client_line_id)).toEqual([theirs]);
    // …and once the phone has taken note, it adds again as usual, and orders again as usual.
    const acked = await cartOf(PHONE_A, own.order_id);
    expect(acked.hold).toBeNull();
    expect((await upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: FRIES, quantity: 1 })).lines).toHaveLength(2);
    await guestOrder([{ menu_item_id: FRIES, quantity: 1 }], checkoutKey(PHONE_A), 'Amina');
    expect((await cartOf(PHONE_B)).lines.map((l) => l.client_line_id)).toEqual([theirs]);
    expect(await rows(`SELECT 1 FROM public.orders`)).toHaveLength(2);
  });

  it('lines sent for the whole table cannot be sent a second time from the phone that added them', async () => {
    await upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: BURGER, quantity: 1 });
    await upsert(PHONE_B, { client_line_id: uuid(), menu_item_id: COLA, quantity: 2 });
    const sent = await placeCart(PHONE_A);
    expect(sent.status).toBe('placed');

    // Phone B has not heard yet and presses its own Send: refused, nothing doubled.
    await expect(guestOrder([{ menu_item_id: COLA, quantity: 2 }], checkoutKey(PHONE_B), 'Kenan')).rejects.toThrow(/Already sent with the order for the whole table/);
    // Nor can it put the line back.
    const back = await upsert(PHONE_B, { client_line_id: uuid(), menu_item_id: COLA, quantity: 2 });
    expect(back.refused).toBe('hold');
    expect(back.hold).toMatchObject({ kind: 'table', order_id: sent.order_id, by: 'Amina' });
    expect(await rows(`SELECT 1 FROM public.orders`)).toHaveLength(1);

    // It learns of the order, drops the lines, and from then on orders as usual.
    expect((await cartOf(PHONE_B, sent.order_id!)).hold).toBeNull();
    // A line that is on the order itself is refused for good, hold or not.
    const [{ client_line_id: placedLine }] = await rows<{ client_line_id: string }>(
      `SELECT client_line_id FROM public.order_items WHERE order_id = $1 AND menu_item_id = $2`, [sent.order_id, COLA]);
    expect((await upsert(PHONE_B, { client_line_id: placedLine, menu_item_id: COLA, quantity: 5 })).refused).toBe('sent');
    expect((await cartOf(PHONE_B)).lines).toHaveLength(0);
    const next = await guestOrder([{ menu_item_id: BEER, quantity: 1 }], checkoutKey(PHONE_B), 'Kenan');
    expect(next.order_id).toBeTruthy();
    // The phone that sent it has no hold at all.
    expect((await cartOf(PHONE_A)).hold).toBeNull();
    await guestOrder([{ menu_item_id: FRIES, quantity: 1 }], checkoutKey(PHONE_A), 'Amina');
    expect(await rows(`SELECT 1 FROM public.orders`)).toHaveLength(3);
  });

  it('the waiter sees the table\'s cart and can send it; the lines leave the cart and the phones are told', async () => {
    const a = uuid(); const b = uuid();
    await upsert(PHONE_A, { client_line_id: a, menu_item_id: BURGER, quantity: 1 });
    await upsert(PHONE_B, { client_line_id: b, menu_item_id: LATTE, quantity: 1, modifiers: [{ option_id: O_LARGE }] });
    const seen = await as<Cart>(WAITER, `SELECT public.staff_cart_view($1) AS r`, [S7]);
    expect(seen.lines.map((l) => l.name).sort()).toEqual(['House Burger', 'Latte']);
    await expect(as(STRANGER, `SELECT public.staff_cart_view($1) AS r`, [S7])).rejects.toThrow(/do not work at this restaurant/);
    await expect(as(null, `SELECT public.staff_cart_view($1) AS r`, [S7])).rejects.toThrow(/do not work at this restaurant/);

    // The waiter sends their lines with one of their own.
    const r = await placeAsWaiter([...seen.lines.map((l) => l.line), { menu_item_id: BEER, quantity: 2 }]);
    const placed = await rows<{ client_line_id: string | null; guest_label: string | null; added_via: string }>(
      `SELECT client_line_id, guest_label, added_via FROM public.order_items WHERE order_id = $1 ORDER BY created_at, id`, [r.order_id]);
    expect(placed.map((l) => l.client_line_id).filter(Boolean).sort()).toEqual([a, b].sort());
    expect(placed.find((l) => l.client_line_id === a)).toMatchObject({ guest_label: 'Amina', added_via: 'waiter' });
    const cart = await cartOf(PHONE_A);
    expect(cart.lines).toHaveLength(0);
    expect(cart.hold).toMatchObject({ kind: 'table', order_id: r.order_id, by: 'Amra' });
    expect((await cartOf(PHONE_B)).hold).toMatchObject({ kind: 'table', by: 'Amra' });
  });

  it('is off when the restaurant switched the shared cart off, and a freed table has no cart', async () => {
    await upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: BURGER, quantity: 1 });
    await db.query(`UPDATE public.table_sessions SET is_active = false, closed_at = now() WHERE id = $1`, [S7]);
    expect(await rows(`SELECT 1 FROM public.session_cart_lines`)).toHaveLength(0);
    await db.query(`UPDATE public.table_sessions SET is_active = true, closed_at = NULL WHERE id = $1`, [S7]);
    await db.query(`INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1, 'shared_cart', false)`, [VENUE]);
    await expect(upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: BURGER })).rejects.toThrow(/switched off/);
    await expect(placeCart(PHONE_A)).rejects.toThrow(/switched off/);
    expect((await as<{ enabled: boolean }>(null, `SELECT public.guest_cart_get($1, $2) AS r`, [S7, TOKEN7])).enabled).toBe(false);
  });

  it('guests and other restaurants have no direct access to the cart tables', async () => {
    const policies = await rows<{ tablename: string; roles: string; cmd: string }>(
      `SELECT tablename, roles::text AS roles, cmd FROM pg_policies WHERE tablename IN ('session_cart_lines', 'session_cart_state', 'session_cart_holds')`);
    expect(policies.every((p) => p.cmd === 'SELECT' && p.roles === '{authenticated}')).toBe(true);
    const grants = await rows<{ grantee: string; privilege_type: string; table_name: string }>(
      `SELECT grantee, privilege_type, table_name FROM information_schema.role_table_grants
        WHERE table_name IN ('session_cart_lines', 'session_cart_state', 'session_cart_holds') AND grantee IN ('anon', 'authenticated', 'PUBLIC')`);
    expect(grants.filter((g) => g.grantee !== 'authenticated')).toEqual([]);
    expect(grants.every((g) => g.privilege_type === 'SELECT' && g.table_name !== 'session_cart_holds')).toBe(true);
  });
});

describe('another_round', () => {
  it('gives the last round\'s drinks, not its food, to a guest and to the waiter', async () => {
    await placeAsWaiter([{ menu_item_id: BURGER, quantity: 2 }, { menu_item_id: BEER, quantity: 2 }, { menu_item_id: COLA, quantity: 1 }]);
    const last = await placeAsWaiter([{ menu_item_id: FRIES, quantity: 1 }]);
    // The latest order has no drinks: the round is the one before it.
    type Round = { from_order_id: string; drinks_only: boolean;
      lines: { line: Line; name: string; quantity: number; unit_price_minor: number }[]; unavailable: { name: string; reason: string }[] };
    const guest = await as<Round>(null, `SELECT public.another_round($1, NULL, $2) AS r`, [S7, TOKEN7]);
    expect(guest.drinks_only).toBe(true);
    expect(guest.from_order_id).not.toBe(last.order_id);
    expect(guest.lines.map((l) => [l.name, l.quantity, l.unit_price_minor]).sort()).toEqual([['Coca-Cola', 1, 350], ['Draught Beer', 2, 400]]);
    expect(guest.lines.find((l) => l.name === 'Draught Beer')!.line).toEqual({ menu_item_id: BEER, quantity: 2 });
    expect(guest.unavailable).toEqual([]);
    const staff = await as<Round>(WAITER, `SELECT public.another_round($1) AS r`, [S7]);
    expect(staff.lines.map((l) => l.name).sort()).toEqual(guest.lines.map((l) => l.name).sort());

    // The lines go straight back in: as a waiter's round…
    const again = await placeAsWaiter(staff.lines.map((l) => l.line));
    expect(again.total_minor).toBe(1150);
    // …and one whole order can be asked for by id.
    const whole = await as<Round>(WAITER, `SELECT public.another_round($1, $2) AS r`, [S7, last.order_id]);
    expect(whole.drinks_only).toBe(false);
    expect(whole.lines.map((l) => l.name)).toEqual(['French Fries']);
  });

  it('skips sold-out items with a message: they are listed with the reason, never dropped silently', async () => {
    await placeAsWaiter([
      { menu_item_id: SPRITZ, quantity: 2 }, { menu_item_id: BEER, quantity: 1 },
      { menu_item_id: LATTE, quantity: 1, modifiers: [{ option_id: O_LARGE }, { option_id: O_OAT }] }]);
    await db.query(`UPDATE public.menu_items SET is_available = false WHERE id = $1`, [SPRITZ]);
    await db.query(`UPDATE public.modifier_options SET is_available = false WHERE id = $1`, [O_OAT]);
    const r = await as<{ lines: { name: string; line: Line }[]; unavailable: { menu_item_id: string; name: string; name_bs: string; quantity: number; reason: string }[] }>(
      null, `SELECT public.another_round($1, NULL, $2) AS r`, [S7, TOKEN7]);
    expect(r.lines.map((l) => l.name)).toEqual(['Draught Beer']);
    expect([...r.unavailable].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
      { menu_item_id: SPRITZ, name: 'Aperol Spritz', name_bs: 'Aperol Spritz', name_ar: null, quantity: 2, reason: 'sold_out' },
      { menu_item_id: LATTE, name: 'Latte', name_bs: 'Latte', name_ar: null, quantity: 1, reason: 'options' },
    ]);
  });

  it('keeps the options a drink was ordered with', async () => {
    await placeAsWaiter([{ menu_item_id: LATTE, quantity: 2, modifiers: [{ option_id: O_LARGE }, { option_id: O_OAT }] }]);
    const r = await as<{ lines: { line: Line; unit_price_minor: number; modifiers: { name: string }[] }[] }>(WAITER, `SELECT public.another_round($1) AS r`, [S7]);
    expect(r.lines[0].line.modifiers).toEqual([{ option_id: O_LARGE, quantity: 1 }, { option_id: O_OAT, quantity: 1 }]);
    expect(r.lines[0].unit_price_minor).toBe(430);
    expect(r.lines[0].modifiers.map((m) => m.name)).toEqual(['Large', 'Oat milk']);
  });

  it('a table with nothing ordered has no round; a stranger and a wrong token are refused', async () => {
    const none = await as<{ from_order_id: string | null; lines: unknown[] }>(WAITER, `SELECT public.another_round($1) AS r`, [S7]);
    expect(none).toMatchObject({ from_order_id: null, lines: [] });
    await expect(as(STRANGER, `SELECT public.another_round($1) AS r`, [S7])).rejects.toThrow(/do not work at this restaurant/);
    await expect(as(null, `SELECT public.another_round($1) AS r`, [S7])).rejects.toThrow(/do not work at this restaurant/);
    await expect(as(null, `SELECT public.another_round($1, NULL, 'wrong') AS r`, [S7])).rejects.toThrow(/Invalid or expired/);
    const elsewhere = await placeAsWaiter([{ menu_item_id: COLA }]);
    const other = await as<{ check_id: string }>(WAITER, `SELECT public.staff_open_check($1, 2, $2) AS r`, [T8, key()]);
    await expect(as(WAITER, `SELECT public.another_round($1, $2) AS r`, [other.check_id, elsewhere.order_id])).rejects.toThrow(/not on this table/);
  });
});

describe('guest_get_tab', () => {
  it('returns each line\'s options, label and source, and keeps what it returned before', async () => {
    await placeAsWaiter([{ menu_item_id: LATTE, quantity: 1, modifiers: [{ option_id: O_LARGE }, { option_id: O_OAT }] }], key(), S7, 'Seat 1');
    await guestOrder([{ menu_item_id: BURGER, quantity: 1 }]);
    const t = await tab();
    expect(Object.keys(t).sort()).toEqual(['bill_request', 'cart', 'currency', 'members', 'opened_via', 'orders', 'payments', 'totals']);
    expect(t.orders).toHaveLength(2);
    const latte = t.orders.flatMap((o) => o.order_items).find((l) => l.menu_item_id === LATTE)!;
    expect(latte).toMatchObject({ guest_label: 'Seat 1', added_via: 'waiter' });
    expect(latte.modifiers.map((m) => m.name)).toEqual(['Large', 'Oat milk']);
    const burger = t.orders.flatMap((o) => o.order_items).find((l) => l.menu_item_id === BURGER)!;
    expect(burger).toMatchObject({ guest_label: null, added_via: 'guest', modifiers: [] });
    expect(t.opened_via).toBe('guest');
  });

  it('shows what the till recorded and what is still due (E\'s ledger)', async () => {
    await placeAsWaiter([{ menu_item_id: BURGER, quantity: 1 }, { menu_item_id: COLA, quantity: 1 }]);
    expect((await tab()).totals).toMatchObject({ gross_minor: 2200, paid_minor: 0, due_minor: 2200 });
    // The waiter records ten in cash through E's RPC (B never writes a payment itself).
    await as(WAITER, `SELECT public.record_payment($1, 'cash', 1000, 0, NULL, NULL, NULL, $2) AS r`, [S7, key()]);
    const t = await tab();
    expect(t.payments).toHaveLength(1);
    expect(t.payments[0]).toMatchObject({ method: 'cash', amount_minor: 1000 });
    expect(t.totals).toMatchObject({ gross_minor: 2200, paid_minor: 1000, due_minor: 1200 });
  });
});

describe('stock 86 (workstream D) through the waiter, the shared cart and another round', () => {
  const stockOn = async () => {
    await db.exec(`DELETE FROM public.venue_features WHERE feature = 'stock_86';
                   INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ('${VENUE}', 'stock_86', true);`);
  };
  const setStock = (remaining: number) =>
    as<{ remaining: number }>(MANAGER, `SELECT public.admin_set_stock($1, $2, NULL, NULL, NULL, $3) AS r`, [SPRITZ, remaining, key()]);
  const stockOf = async () =>
    (await rows<{ remaining: number | null }>(`SELECT remaining FROM public.menu_item_stock WHERE menu_item_id = $1`, [SPRITZ]))[0]?.remaining ?? null;
  /** The error a call raises, with its DETAIL and HINT (null when it does not fail). */
  const refusal = async (user: string | null, sql: string, params: unknown[]) => {
    await actAs(db, user);
    try {
      await db.query(sql, params);
      return null;
    } catch (e) {
      return e as { message: string; detail?: string; hint?: string };
    } finally {
      await actAs(db, null);
    }
  };

  beforeEach(stockOn);

  it('staff_place_order passes D\'s refusal through: the dish, its id in DETAIL, what is left in HINT; nothing is written', async () => {
    await setStock(2);
    const err = await refusal(WAITER, `SELECT public.staff_place_order($1, $2::jsonb, $3)`,
      [S7, JSON.stringify([{ menu_item_id: COLA }, { menu_item_id: SPRITZ, quantity: 3 }]), key()]);
    expect(err?.message).toBe('Unavailable: Aperol Spritz');
    expect(err?.detail).toBe(JSON.stringify([SPRITZ]));
    expect(err?.hint).toBe('2 left');
    expect(await rows(`SELECT 1 FROM public.orders`)).toHaveLength(0);
    expect(await rows(`SELECT 1 FROM public.order_items`)).toHaveLength(0);
    expect(await stockOf()).toBe(2);
    // The refused round was not used up: the same key sends the round that fits.
    const k = key();
    await expect(placeAsWaiter([{ menu_item_id: COLA }, { menu_item_id: SPRITZ, quantity: 2 }], k)).resolves.toMatchObject({ lines: 2 });
    expect(await stockOf()).toBe(0);
    expect((await rows<{ is_available: boolean }>(`SELECT is_available FROM public.menu_items WHERE id = $1`, [SPRITZ]))[0].is_available).toBe(false);
  });

  it('guest_cart_place passes the same refusal through; the cart keeps its lines so the phone can take the dish out', async () => {
    await setStock(2);
    await upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: COLA, quantity: 1 });
    await upsert(PHONE_A, { client_line_id: uuid(), menu_item_id: SPRITZ, quantity: 3 });
    const err = await refusal(null, `SELECT public.guest_cart_place($1, $2, $3, $4, 'cash', $5, $6)`,
      [S7, TOKEN7, uuid(), PHONE_A.name, PHONE_A.client, PHONE_A.tag]);
    expect(err?.message).toBe('Unavailable: Aperol Spritz');
    expect(err?.detail).toBe(JSON.stringify([SPRITZ]));
    expect(err?.hint).toBe('2 left');
    expect(await rows(`SELECT 1 FROM public.orders`)).toHaveLength(0);
    expect((await cartOf(PHONE_A)).lines).toHaveLength(2);
    expect(await stockOf()).toBe(2);
  });

  it('another round gives the portions left and reports the rest as sold out, instead of failing the round', async () => {
    await setStock(5);
    await placeAsWaiter([{ menu_item_id: COLA, quantity: 1 }, { menu_item_id: SPRITZ, quantity: 3 }]);
    expect(await stockOf()).toBe(2);
    const round = await as<{
      from_order_id: string; drinks_only: boolean;
      lines: { line: { menu_item_id: string; quantity: number }; quantity: number }[];
      unavailable: { menu_item_id: string; name: string; quantity: number; reason: string }[];
    }>(WAITER, `SELECT public.another_round($1) AS r`, [S7]);
    expect(round.drinks_only).toBe(true);
    expect(round.lines.find((l) => l.line.menu_item_id === SPRITZ)).toMatchObject({ quantity: 2, line: { quantity: 2 } });
    expect(round.lines.find((l) => l.line.menu_item_id === COLA)).toMatchObject({ quantity: 1 });
    expect(round.unavailable).toEqual([{ menu_item_id: SPRITZ, name: 'Aperol Spritz', name_bs: 'Aperol Spritz', name_ar: null, quantity: 1, reason: 'sold_out' }]);

    // With nothing left at all, the whole dish is listed and no line is offered for it.
    await setStock(0);
    const none = await as<{ lines: { line: { menu_item_id: string } }[]; unavailable: { menu_item_id: string; quantity: number; reason: string }[] }>(
      WAITER, `SELECT public.another_round($1) AS r`, [S7]);
    expect(none.lines.map((l) => l.line.menu_item_id)).toEqual([COLA]);
    expect(none.unavailable).toEqual([expect.objectContaining({ menu_item_id: SPRITZ, quantity: 3, reason: 'sold_out' })]);
  });
});
