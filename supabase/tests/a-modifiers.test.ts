/**
 * @vitest-environment node
 *
 * Workstream A: menu modifiers and options (docs/architecture/phase1.md 3A, 6).
 *
 * What has to hold:
 *  - the server, not the app, enforces every option rule: required groups, at most N, an option of
 *    this dish's own groups, available, a sane quantity;
 *  - a cart that still holds an option the restaurant removed cannot be ordered; the guest is told
 *    which dish to look at again;
 *  - the price is the dish plus the options, floored at zero, and what the guest saw is checked;
 *  - the order keeps a snapshot of what was chosen: changing the menu later changes nothing on it;
 *  - the kitchen ticket carries the options, a removal ("no onion") marked as such;
 *  - every RPC: happy path, permission denied, wrong restaurant, idempotent replay, key conflict
 *    (the last two need W0's idempotency table and skip until it is in the database), an audit
 *    row, and an event row (W0's outbox, same rule).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';
import { seedFixtureVenues } from './harness/fixture-menu';

type Db = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[]; affectedRows?: number }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
};

const L = 'a5000000-0000-4000-8000-000000000001'; // Zelena Bašta
const V = 'a5000000-0000-4000-8000-000000000002'; // Stari Mlin

const ADMIN_L = '10000000-0000-0000-0000-000000000002';
const ADMIN_V = '10000000-0000-0000-0000-000000000003';
const WAITER_L = '10000000-0000-0000-0000-000000000004';

const CAT_L = 'c0000000-0000-0000-0000-00000000000a';
const CAT_V = 'c0000000-0000-0000-0000-00000000000b';
const SUB_L = 'd0000000-0000-0000-0000-00000000000a';
const SUB_V = 'd0000000-0000-0000-0000-00000000000b';
const LATTE = 'e0000000-0000-0000-0000-00000000000a';
const BURGER = 'e0000000-0000-0000-0000-00000000001a';
const SAMPLE = 'e0000000-0000-0000-0000-00000000002a'; // 0.30 KM: for the price floor
const PIZZA = 'e0000000-0000-0000-0000-00000000000b';

const G_SIZE = '6a000000-0000-4000-8000-000000000001';
const G_MILK = '6a000000-0000-4000-8000-000000000002';
const G_EXTRA = '6a000000-0000-4000-8000-000000000003';
const G_LEAVE = '6a000000-0000-4000-8000-000000000004';
const G_FLOOR = '6a000000-0000-4000-8000-000000000005';
const G_PIZZA = '6a000000-0000-4000-8000-0000000000b1';

const O_SMALL = '60000000-0000-4000-8000-000000000001';
const O_LARGE = '60000000-0000-4000-8000-000000000002';
const O_OAT = '60000000-0000-4000-8000-000000000003';
const O_SOY = '60000000-0000-4000-8000-000000000004';
const O_ALMOND = '60000000-0000-4000-8000-000000000005'; // switched off
const O_SHOT = '60000000-0000-4000-8000-000000000006'; // up to 2
const O_SYRUP = '60000000-0000-4000-8000-000000000007';
const O_NO_ONION = '60000000-0000-4000-8000-000000000008';
const O_NO_CHEESE = '60000000-0000-4000-8000-000000000009';
const O_FLOOR = '60000000-0000-4000-8000-00000000000a'; // -1.00 on a 0.30 dish
const O_PIZZA_BIG = '60000000-0000-4000-8000-0000000000b1';

const S_L = '40000000-0000-0000-0000-00000000000a';
const S_V = '40000000-0000-0000-0000-00000000000b';
const T_L = '30000000-0000-0000-0000-00000000000a';
const T_V = '30000000-0000-0000-0000-00000000000b';

let db: Db;
let hasW0 = false;

beforeAll(async () => {
  db = (await createTestDatabase({ quiet: true })) as unknown as Db;
  await seedFixtureVenues(db);
  await db.exec(`
    GRANT USAGE ON SCHEMA public TO anon, authenticated;
    ALTER TABLE public.orders DISABLE TRIGGER trg_enforce_order_limits;
  `);
  hasW0 = (await db.query<{ ok: boolean }>(
    `SELECT to_regprocedure('public.emit_event(text,text,uuid,jsonb,text)') IS NOT NULL
        AND to_regprocedure('public.idem_begin(text,text,jsonb)') IS NOT NULL AS ok`)).rows[0].ok;
}, 240_000);
afterAll(async () => { await db?.close(); });

beforeEach(async () => {
  await db.exec(`
    TRUNCATE public.audit_log, public.order_ticket_events, public.order_items, public.orders,
             public.table_sessions, public.tables, public.menu_item_modifier_groups, public.modifier_options,
             public.modifier_groups, public.menu_combo_options, public.menu_combo_slots,
             public.menu_items, public.subcategories, public.categories, public.order_code_counters
      RESTART IDENTITY CASCADE;
    ${hasW0 ? 'TRUNCATE public.domain_events, public.idempotency_keys;' : ''}
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    UPDATE public.restaurant_settings SET ordering_enabled = true, online_card_enabled = false, hold_first_order_km = NULL;

    INSERT INTO auth.users(id) VALUES ('${ADMIN_L}'), ('${ADMIN_V}'), ('${WAITER_L}');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${ADMIN_L}', 'admin', '${L}'), ('${ADMIN_V}', 'admin', '${V}'), ('${WAITER_L}', 'staff', '${L}');

    INSERT INTO public.categories(id, name, sort_order, venue_id) VALUES ('${CAT_L}', 'Food', 1, '${L}'), ('${CAT_V}', 'Cucina', 1, '${V}');
    INSERT INTO public.subcategories(id, category_id, name, sort_order) VALUES ('${SUB_L}', '${CAT_L}', 'Menu', 1), ('${SUB_V}', '${CAT_V}', 'Pizze', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available, station) VALUES
      ('${LATTE}', '${SUB_L}', 'Latte', 3.00, true, 'bar'),
      ('${BURGER}', '${SUB_L}', 'Garden Burger', 12.00, true, 'kitchen'),
      ('${SAMPLE}', '${SUB_L}', 'Tasting spoon', 0.30, true, 'kitchen'),
      ('${PIZZA}', '${SUB_V}', 'Pizza Margherita', 14.00, true, 'kitchen');

    INSERT INTO public.modifier_groups(id, venue_id, name, name_bs, min_select, max_select, sort_order, is_active) VALUES
      ('${G_SIZE}', '${L}', 'Size', 'Veličina', 1, 1, 1, true),
      ('${G_MILK}', '${L}', 'Milk', 'Mlijeko', 0, 1, 2, true),
      ('${G_EXTRA}', '${L}', 'Extras', 'Dodaci', 0, 3, 3, true),
      ('${G_LEAVE}', '${L}', 'Leave out', 'Bez', 0, 3, 1, true),
      ('${G_FLOOR}', '${L}', 'Discount', 'Popust', 0, 1, 1, true),
      ('${G_PIZZA}', '${V}', 'Size', 'Veličina', 0, 1, 1, true);
    INSERT INTO public.modifier_options(id, group_id, name, name_bs, price_delta_minor, is_default, max_quantity, is_available, kitchen_label, is_removal, sort_order) VALUES
      ('${O_SMALL}', '${G_SIZE}', 'Small', 'Mala', 0, true, 1, true, NULL, false, 1),
      ('${O_LARGE}', '${G_SIZE}', 'Large', 'Velika', 80, false, 1, true, 'LARGE', false, 2),
      ('${O_OAT}', '${G_MILK}', 'Oat milk', 'Zobeno mlijeko', 50, false, 1, true, 'OAT', false, 1),
      ('${O_SOY}', '${G_MILK}', 'Soy milk', 'Sojino mlijeko', 50, false, 1, true, NULL, false, 2),
      ('${O_ALMOND}', '${G_MILK}', 'Almond milk', 'Bademovo mlijeko', 60, false, 1, false, NULL, false, 3),
      ('${O_SHOT}', '${G_EXTRA}', 'Extra shot', 'Dodatni espresso', 100, false, 2, true, NULL, false, 1),
      ('${O_SYRUP}', '${G_EXTRA}', 'Syrup', 'Sirup', 40, false, 1, true, NULL, false, 2),
      ('${O_NO_ONION}', '${G_LEAVE}', 'No onion', 'Bez luka', 0, false, 1, true, 'NO ONION', true, 1),
      ('${O_NO_CHEESE}', '${G_LEAVE}', 'No cheese', 'Bez sira', -50, false, 1, true, NULL, true, 2),
      ('${O_FLOOR}', '${G_FLOOR}', 'Staff discount', 'Popust', -100, false, 1, true, NULL, false, 1),
      ('${O_PIZZA_BIG}', '${G_PIZZA}', 'Big', 'Velika', 300, false, 1, true, NULL, false, 1);
    INSERT INTO public.menu_item_modifier_groups(menu_item_id, group_id, sort_order) VALUES
      ('${LATTE}', '${G_SIZE}', 1), ('${LATTE}', '${G_MILK}', 2), ('${LATTE}', '${G_EXTRA}', 3),
      ('${BURGER}', '${G_LEAVE}', 1), ('${SAMPLE}', '${G_FLOOR}', 1), ('${PIZZA}', '${G_PIZZA}', 1);

    INSERT INTO public.tables(id, table_number, qr_token, venue_id) VALUES
      ('${T_L}', 7, 'sticker-zelena-basta-7', '${L}'), ('${T_V}', 7, 'sticker-stari-mlin-7', '${V}');
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name, last_heartbeat_at) VALUES
      ('${S_L}', '${T_L}', 'tok-l', true, 'Amina', now()), ('${S_V}', '${T_V}', 'tok-v', true, 'Marco', now());
  `);
  await actAs(db, null);
  await showing(null);
});

function showing(slug: string | null) {
  return db.query(`SELECT set_config('request.headers', $1, false)`, [slug ? JSON.stringify({ 'x-venue': slug }) : '']);
}
async function as<T>(user: string, run: () => Promise<T>): Promise<T> {
  await actAs(db, user);
  await db.exec('SET ROLE authenticated');
  try { return await run(); } finally { await db.exec('RESET ROLE'); await actAs(db, null); }
}
async function asGuest<T>(run: () => Promise<T>): Promise<T> {
  await db.exec('SET ROLE anon');
  try { return await run(); } finally { await db.exec('RESET ROLE'); }
}

let keyN = 0;
const uuidN = () => `00000000-0000-4000-8000-${String(++keyN).padStart(12, '0')}`;

type Line = Record<string, unknown>;
const line = (menu_item_id: string, modifiers: { option_id: string; quantity?: number }[] = [], extra: Line = {}): Line =>
  ({ menu_item_id, quantity: 1, modifiers, ...extra });

async function place(lines: Line[], session = S_L, token = 'tok-l') {
  const { rows } = await asGuest(() => db.query<{ r: { order_id: string; total: string; held: boolean } }>(
    `SELECT public.guest_place_order($1, $2, 'Amina', 'cash', $3::jsonb, 0, $4) AS r`,
    [session, token, JSON.stringify(lines), uuidN()]));
  return rows[0].r;
}

/** The error a call raises, so a test can read its message and DETAIL. */
async function failure(run: () => Promise<unknown>) {
  try { await run(); } catch (e) { return e as { message: string; detail?: string; code?: string }; }
  throw new Error('expected the call to fail');
}

const lines = async (orderId: string) => (await db.query<{
  menu_item_id: string; unit_price: string; quantity: number; modifiers: { option_id: string; name: string; group_name: string; quantity: number; price_delta_minor: number; kitchen_label: string | null; is_removal: boolean }[];
}>(`SELECT menu_item_id, unit_price, quantity, modifiers FROM public.order_items WHERE order_id = $1 ORDER BY created_at, id`, [orderId])).rows;
const orderCount = async () => Number((await db.query<{ n: string }>(`SELECT count(*) AS n FROM public.orders`)).rows[0].n);

// ------------------------------------------------------------------------------------------

describe('A. the server enforces the option rules', () => {
  it('prices the dish plus its options, and snapshots what was chosen in menu order', async () => {
    const order = await place([line(LATTE, [{ option_id: O_SHOT, quantity: 2 }, { option_id: O_OAT }, { option_id: O_LARGE }], { quantity: 2 })]);
    const [row] = await lines(order.order_id);
    // 3.00 + 0.80 (large) + 0.50 (oat) + 2 × 1.00 (shots)
    expect(Number(row.unit_price)).toBeCloseTo(6.3, 2);
    expect(Number(order.total)).toBeCloseTo(12.6, 2);
    expect(row.modifiers.map((m) => [m.group_name, m.name, m.quantity, Number(m.price_delta_minor)])).toEqual([
      ['Size', 'Large', 1, 80], ['Milk', 'Oat milk', 1, 50], ['Extras', 'Extra shot', 2, 100],
    ]);
    expect(row.modifiers[0]).toMatchObject({ option_id: O_LARGE, name_bs: 'Velika', kitchen_label: 'LARGE', is_removal: false });
  });

  it('a dish with no modifiers behaves as before', async () => {
    const order = await place([line(BURGER)]);
    const [row] = await lines(order.order_id);
    expect(Number(row.unit_price)).toBeCloseTo(12, 2);
    expect(row.modifiers).toEqual([]);
  });

  it('a required group blocks the order, naming the dish, and nothing is saved', async () => {
    const e = await failure(() => place([line(LATTE, [{ option_id: O_OAT }])]));
    expect(e.message).toMatch(/Invalid options: Latte \(Size\)/);
    expect(e.code).toBe('P0002');
    expect(JSON.parse(e.detail!)).toEqual([LATTE]);
    expect(await orderCount()).toBe(0);
  });

  it('a line that lists no options at all ([]) is taken at its word: the required group still blocks it', async () => {
    const e = await failure(() => place([line(LATTE, [])]));
    expect(e.message).toMatch(/Invalid options: Latte \(Size\)/);
    expect(await orderCount()).toBe(0);
  });

  // The quick-add button, "order again", a suggestion, the waiter's line, a till: none of them
  // knows about options (contract 2.3). Such a line is the dish as it comes.
  it('a line with no modifiers key gets the defaults: snapshot and price include them', async () => {
    await db.exec(`UPDATE public.modifier_options SET price_delta_minor = 20 WHERE id = '${O_SMALL}'`);
    const order = await place([{ menu_item_id: LATTE, quantity: 2 }, { menu_item_id: LATTE, quantity: 1, modifiers: null }]);
    const rows = await lines(order.order_id);
    for (const row of rows) {
      expect(row.modifiers.map((m) => [m.group_name, m.option_id, m.quantity, Number(m.price_delta_minor)])).toEqual([['Size', O_SMALL, 1, 20]]);
      expect(Number(row.unit_price)).toBeCloseTo(3.2, 2);
    }
    expect(Number(order.total)).toBeCloseTo(9.6, 2);
  });

  it('with no modifiers key, a required group that has no usable default still blocks the order', async () => {
    await db.exec(`UPDATE public.modifier_options SET is_default = false WHERE id = '${O_SMALL}'`);
    const none = await failure(() => place([{ menu_item_id: LATTE, quantity: 1 }]));
    expect(none.message).toMatch(/Invalid options: Latte \(Size\)/);
    expect(JSON.parse(none.detail!)).toEqual([LATTE]);
    // a default that is switched off is not a default either
    await db.exec(`UPDATE public.modifier_options SET is_default = true, is_available = false WHERE id = '${O_SMALL}'`);
    expect((await failure(() => place([{ menu_item_id: LATTE, quantity: 1 }]))).message).toMatch(/Invalid options: Latte \(Size\)/);
    expect(await orderCount()).toBe(0);
  });

  it('with no modifiers key, an optional group’s default is applied too, never more than the group allows', async () => {
    await db.exec(`
      UPDATE public.modifier_options SET is_default = true WHERE id IN ('${O_OAT}', '${O_SOY}');
      UPDATE public.modifier_groups SET is_active = false WHERE id = '${G_EXTRA}';`);
    const order = await place([{ menu_item_id: LATTE, quantity: 1 }]);
    const [row] = await lines(order.order_id);
    // Milk allows one: the first default in menu order, not both.
    expect(row.modifiers.map((m) => m.option_id)).toEqual([O_SMALL, O_OAT]);
    expect(Number(row.unit_price)).toBeCloseTo(3.5, 2);
    // Listing options, even none of the optional ones, overrides the defaults.
    const plain = await place([line(LATTE, [{ option_id: O_SMALL }])]);
    expect((await lines(plain.order_id))[0].modifiers.map((m) => m.option_id)).toEqual([O_SMALL]);
  });

  it('with no modifiers key, a dish without groups, or without defaults, stays as it was', async () => {
    const order = await place([{ menu_item_id: BURGER, quantity: 1 }]);
    const [row] = await lines(order.order_id);
    expect(row.modifiers).toEqual([]);
    expect(Number(row.unit_price)).toBeCloseTo(12, 2);
  });

  it('with no modifiers key, the price the guest saw is still checked against the defaults', async () => {
    await db.exec(`UPDATE public.modifier_options SET price_delta_minor = 20 WHERE id = '${O_SMALL}'`);
    const stale = await failure(() => place([{ menu_item_id: LATTE, quantity: 1, unit_price_seen: 3 }]));
    expect(stale.message).toBe('Prices changed');
    expect(JSON.parse(stale.detail!)[0]).toMatchObject({ menu_item_id: LATTE, unit_price: 3.2 });
  });

  it('refuses modifiers that are not a list', async () => {
    const e = await failure(() => place([{ menu_item_id: LATTE, quantity: 1, modifiers: 'oat' }]));
    expect(e.message).toMatch(/Invalid options: Latte \(not a list\)/);
    expect(e.code).toBe('P0002');
    for (const bad of [3, { option_id: O_OAT }]) {
      expect((await failure(() => place([{ menu_item_id: LATTE, quantity: 1, modifiers: bad }]))).message).toMatch(/not a list/);
    }
  });

  it('JSON null is the same as no key; explicit options win over the defaults; the ticket shows applied defaults', async () => {
    await db.exec(`UPDATE public.modifier_options SET is_default = true WHERE id = '${O_OAT}'`);
    const viaNull = await place([{ menu_item_id: LATTE, quantity: 1, modifiers: null }]);
    expect((await lines(viaNull.order_id))[0].modifiers.map((m) => m.name)).toEqual(['Small', 'Oat milk']);
    const { rows } = await db.query<{ payload: { items: { modifiers?: { name: string }[] }[] } }>(
      `SELECT payload FROM public.order_ticket_events WHERE order_id = $1 AND ticket_type = 'bar'`, [viaNull.order_id]);
    expect(rows[0].payload.items[0].modifiers!.map((m) => m.name)).toEqual(['Small', 'Oat milk']);
    // Large is chosen: neither default (Small, Oat) applies
    const explicit = await place([line(LATTE, [{ option_id: O_LARGE }])]);
    const [row] = await lines(explicit.order_id);
    expect(row.modifiers.map((m) => m.name)).toEqual(['Large']);
    expect(Number(row.unit_price)).toBeCloseTo(3.8, 2);
  });

  it('refuses more options in a group than it allows', async () => {
    const e = await failure(() => place([line(LATTE, [{ option_id: O_SMALL }, { option_id: O_OAT }, { option_id: O_SOY }])]));
    expect(e.message).toMatch(/Invalid options: Latte \(Milk\)/);
  });

  it('refuses a quantity above the option’s maximum, a zero quantity, and the same option twice', async () => {
    const small = { option_id: O_SMALL };
    expect((await failure(() => place([line(LATTE, [small, { option_id: O_SYRUP, quantity: 2 }])]))).message).toMatch(/Invalid options: Latte \(Syrup\)/);
    expect((await failure(() => place([line(LATTE, [small, { option_id: O_SHOT, quantity: 3 }])]))).message).toMatch(/Extra shot/);
    expect((await failure(() => place([line(LATTE, [small, { option_id: O_SHOT, quantity: 0 }])]))).message).toMatch(/Extra shot/);
    expect((await failure(() => place([line(LATTE, [small, small])]))).message).toMatch(/Invalid options: Latte \(Small\)/);
    expect(await orderCount()).toBe(0);
  });

  it('refuses an option that belongs to another dish’s groups', async () => {
    const e = await failure(() => place([line(LATTE, [{ option_id: O_SMALL }, { option_id: O_NO_ONION }])]));
    expect(e.message).toMatch(/Invalid options: Latte \(No onion\)/);
  });

  it('refuses another restaurant’s option', async () => {
    const e = await failure(() => place([line(LATTE, [{ option_id: O_SMALL }, { option_id: O_PIZZA_BIG }])]));
    expect(e.message).toMatch(/Invalid options: Latte \(Big\)/);
    // and a guest at the other restaurant cannot use this restaurant's option either
    const e2 = await failure(() => place([line(PIZZA, [{ option_id: O_LARGE }])], S_V, 'tok-v'));
    expect(e2.message).toMatch(/Invalid options/);
  });

  it('refuses an option that is switched off, pointing at the dish', async () => {
    const e = await failure(() => place([line(LATTE, [{ option_id: O_SMALL }, { option_id: O_ALMOND }])]));
    expect(e.message).toMatch(/Unavailable: Latte \(Almond milk\)/);
    expect(e.code).toBe('P0002');
    expect(JSON.parse(e.detail!)).toEqual([LATTE]);
  });

  it('a removed option cannot be ordered from a stale cart', async () => {
    await db.exec(`DELETE FROM public.modifier_options WHERE id = '${O_OAT}'`);
    const e = await failure(() => place([line(LATTE, [{ option_id: O_SMALL }, { option_id: O_OAT }])]));
    expect(e.message).toMatch(/^Unavailable: Latte/);
    expect(JSON.parse(e.detail!)).toEqual([LATTE]);
    expect(await orderCount()).toBe(0);
  });

  it('a group switched off, or taken off the dish, cannot be ordered from either', async () => {
    await db.exec(`UPDATE public.modifier_groups SET is_active = false WHERE id = '${G_MILK}'`);
    expect((await failure(() => place([line(LATTE, [{ option_id: O_SMALL }, { option_id: O_OAT }])]))).message).toMatch(/Invalid options: Latte \(Oat milk\)/);
    // an inactive group no longer counts as required
    await db.exec(`UPDATE public.modifier_groups SET is_active = false WHERE id = '${G_SIZE}'`);
    const order = await place([line(LATTE)]);
    expect(Number((await lines(order.order_id))[0].unit_price)).toBeCloseTo(3, 2);
    await db.exec(`DELETE FROM public.menu_item_modifier_groups WHERE group_id = '${G_EXTRA}'`);
    expect((await failure(() => place([line(LATTE, [{ option_id: O_SYRUP }])]))).message).toMatch(/Invalid options: Latte \(Syrup\)/);
  });

  it('floors the unit price at zero, even with a negative option', async () => {
    const { rows } = await db.query<{ unit_price: string; regular_unit_price: string }>(
      `SELECT unit_price, regular_unit_price FROM public.price_order_lines($1::jsonb)`,
      [JSON.stringify([line(SAMPLE, [{ option_id: O_FLOOR }])])]);
    expect(Number(rows[0].unit_price)).toBe(0);
    expect(Number(rows[0].regular_unit_price)).toBe(0);
  });

  it('a negative option lowers the price ("no cheese")', async () => {
    const order = await place([line(BURGER, [{ option_id: O_NO_CHEESE }, { option_id: O_NO_ONION }])]);
    expect(Number((await lines(order.order_id))[0].unit_price)).toBeCloseTo(11.5, 2);
  });

  it('checks the price the guest saw, options included', async () => {
    const mods = [{ option_id: O_LARGE }, { option_id: O_OAT }];
    const stale = await failure(() => place([line(LATTE, mods, { unit_price_seen: 3 })]));
    expect(stale.message).toBe('Prices changed');
    expect(JSON.parse(stale.detail!)[0]).toMatchObject({ menu_item_id: LATTE, unit_price: 4.3 });
    const ok = await place([line(LATTE, mods, { unit_price_seen: 4.3 })]);
    expect(Number(ok.total)).toBeCloseTo(4.3, 2);
  });

  it('changing the menu after the order changes nothing on it', async () => {
    const order = await place([line(LATTE, [{ option_id: O_LARGE }, { option_id: O_OAT }])]);
    const before = await lines(order.order_id);
    await db.exec(`
      UPDATE public.modifier_options SET price_delta_minor = 500, name = 'Giant', kitchen_label = 'X' WHERE id = '${O_LARGE}';
      UPDATE public.modifier_groups SET name = 'Cup' WHERE id = '${G_SIZE}';
      DELETE FROM public.modifier_options WHERE id = '${O_OAT}';`);
    expect(await lines(order.order_id)).toEqual(before);
    const { rows } = await db.query<{ total: string }>(`SELECT total FROM public.orders WHERE id = $1`, [order.order_id]);
    expect(Number(rows[0].total)).toBeCloseTo(4.3, 2);
  });

  it('replaying the same order id does not add lines or options twice', async () => {
    const id = uuidN();
    const send = () => asGuest(() => db.query<{ r: { order_id: string; replayed?: boolean } }>(
      `SELECT public.guest_place_order($1, 'tok-l', 'Amina', 'cash', $2::jsonb, 0, $3) AS r`,
      [S_L, JSON.stringify([line(LATTE, [{ option_id: O_LARGE }])]), id]));
    const first = (await send()).rows[0].r;
    const second = (await send()).rows[0].r;
    expect(second.order_id).toBe(first.order_id);
    expect(second.replayed).toBe(true);
    expect(await lines(first.order_id)).toHaveLength(1);
  });

  it('lines of the same dish with different options stay separate lines', async () => {
    const order = await place([line(LATTE, [{ option_id: O_SMALL }]), line(LATTE, [{ option_id: O_LARGE }])]);
    const rows = await lines(order.order_id);
    expect(rows.map((r) => Number(r.unit_price)).sort()).toEqual([3, 3.8]);
  });
});

describe('B. the kitchen ticket carries the options', () => {
  it('lists each line’s options, with kitchen labels and removals marked', async () => {
    const order = await place([line(BURGER, [{ option_id: O_NO_ONION }, { option_id: O_NO_CHEESE }]), line(LATTE, [{ option_id: O_LARGE }, { option_id: O_SOY }])]);
    const { rows } = await db.query<{ ticket_type: string; payload: { items: { name: string; modifiers?: { name: string; kitchen_label: string | null; is_removal: boolean }[] }[] } }>(
      `SELECT ticket_type, payload FROM public.order_ticket_events WHERE order_id = $1 ORDER BY ticket_type`, [order.order_id]);
    const kitchen = rows.find((r) => r.ticket_type === 'kitchen')!.payload.items[0];
    expect(kitchen.name).toBe('Garden Burger');
    expect(kitchen.modifiers!.map((m) => [m.name, m.kitchen_label, m.is_removal])).toEqual([
      ['No onion', 'NO ONION', true], ['No cheese', null, true],
    ]);
    const bar = rows.find((r) => r.ticket_type === 'bar')!.payload.items[0];
    expect(bar.modifiers!.map((m) => m.name)).toEqual(['Large', 'Soy milk']);
  });

  it('says which options are the dish as it comes, so the kitchen can leave them out', async () => {
    const order = await place([line(LATTE, [{ option_id: O_SMALL }, { option_id: O_OAT }])]);
    const [row] = await lines(order.order_id);
    expect((row.modifiers as unknown as { name: string; is_default: boolean }[]).map((m) => [m.name, m.is_default])).toEqual([['Small', true], ['Oat milk', false]]);
    const { rows } = await db.query<{ payload: { items: { modifiers?: { name: string; is_default: boolean }[] }[] } }>(
      `SELECT payload FROM public.order_ticket_events WHERE order_id = $1 AND ticket_type = 'bar'`, [order.order_id]);
    expect(rows[0].payload.items[0].modifiers!.map((m) => [m.name, m.is_default])).toEqual([['Small', true], ['Oat milk', false]]);
  });

  it('a line without options has no modifiers key on the ticket', async () => {
    const order = await place([line(BURGER)]);
    const { rows } = await db.query<{ payload: { items: Record<string, unknown>[] } }>(
      `SELECT payload FROM public.order_ticket_events WHERE order_id = $1`, [order.order_id]);
    expect(rows[0].payload.items[0]).not.toHaveProperty('modifiers');
  });
});

describe('C. guest_get_modifiers (public read)', () => {
  const get = (ids: string[]) => asGuest(async () => (await db.query<{ r: {
    items: Record<string, string[]>;
    groups: { id: string; name: string; min_select: number; max_select: number; options: { id: string; price_delta_minor: number; is_removal: boolean }[] }[];
  } }>(`SELECT public.guest_get_modifiers($1::uuid[]) AS r`, [ids])).rows[0].r);

  it('returns the dish’s groups in order, with available options only', async () => {
    await showing('zelena-basta');
    const r = await get([LATTE, BURGER]);
    expect(r.items[LATTE]).toEqual([G_SIZE, G_MILK, G_EXTRA]);
    expect(r.items[BURGER]).toEqual([G_LEAVE]);
    const milk = r.groups.find((g) => g.id === G_MILK)!;
    expect(milk).toMatchObject({ name: 'Milk', min_select: 0, max_select: 1 });
    expect(milk.options.map((o) => o.id)).toEqual([O_OAT, O_SOY]); // almond is switched off
    expect(r.groups.find((g) => g.id === G_LEAVE)!.options.map((o) => [o.price_delta_minor, o.is_removal])).toEqual([[0, true], [-50, true]]);
  });

  it('leaves out inactive groups and dishes with none', async () => {
    await showing('zelena-basta');
    await db.exec(`UPDATE public.modifier_groups SET is_active = false WHERE id = '${G_EXTRA}'`);
    const r = await get([LATTE, SAMPLE]);
    expect(r.items[LATTE]).toEqual([G_SIZE, G_MILK]);
    expect(r.groups.map((g) => g.id)).not.toContain(G_EXTRA);
    expect(await get([])).toEqual({ items: {}, groups: [] });
  });

  it('answers only for the restaurant the menu is showing', async () => {
    await showing('stari-mlin');
    const r = await get([LATTE, PIZZA]);
    expect(Object.keys(r.items)).toEqual([PIZZA]);
    expect(r.groups.map((g) => g.id)).toEqual([G_PIZZA]);
  });

  it('is readable by a guest but the tables cannot be written to directly', async () => {
    await showing('zelena-basta');
    await asGuest(async () => {
      const { rows } = await db.query(`SELECT id FROM public.modifier_groups`);
      expect(rows).toHaveLength(5);
      await expect(db.query(`INSERT INTO public.modifier_groups(name) VALUES ('x')`)).rejects.toThrow(/permission denied|row-level security/);
      await expect(db.query(`UPDATE public.modifier_options SET price_delta_minor = 0`)).rejects.toThrow(/permission denied|row-level security/);
      await expect(db.query(`DELETE FROM public.menu_item_modifier_groups`)).rejects.toThrow(/permission denied|row-level security/);
    });
    await as(ADMIN_L, async () => {
      await expect(db.query(`UPDATE public.modifier_options SET price_delta_minor = 0`)).rejects.toThrow(/permission denied|row-level security/);
    });
  });
});

describe('D. admin_save_modifier_group', () => {
  const group = (extra: Record<string, unknown> = {}) => ({
    name: 'Sauce', name_bs: 'Umak', min_select: 0, max_select: 2, sort_order: 4,
    options: [
      { name: 'Ketchup', name_bs: 'Kečap', price_delta_minor: 0, is_default: true },
      { name: 'Aioli', name_bs: 'Ajoli', price_delta_minor: 70, kitchen_label: 'AIOLI' },
    ],
    ...extra,
  });
  const save = (user: string, g: unknown, key: string | null = null) => as(user, async () =>
    (await db.query<{ r: { id: string; name: string; options: { id: string; name: string; sort_order: number; price_delta_minor: string }[] } }>(
      `SELECT public.admin_save_modifier_group($1::jsonb, $2) AS r`, [JSON.stringify(g), key])).rows[0].r);

  it('creates a group with its options, writes an audit row and an event', async () => {
    const key = uuidN();
    const saved = await save(ADMIN_L, group(), key);
    expect(saved).toMatchObject({ name: 'Sauce' });
    expect(saved.options.map((o) => [o.name, o.sort_order, Number(o.price_delta_minor)])).toEqual([['Ketchup', 1, 0], ['Aioli', 2, 70]]);
    const { rows: g } = await db.query<{ venue_id: string }>(`SELECT venue_id FROM public.modifier_groups WHERE id = $1`, [saved.id]);
    expect(g[0].venue_id).toBe(L);
    const { rows: audit } = await db.query<{ action: string; entity_type: string; entity_id: string; after: { name: string } }>(
      `SELECT action, entity_type, entity_id, after_data AS after FROM public.audit_log WHERE action = 'modifier_group.saved'`).catch(async () =>
      db.query<{ action: string; entity_type: string; entity_id: string; after: { name: string } }>(
        `SELECT action, entity_type, entity_id FROM public.audit_log WHERE action = 'modifier_group.saved'`));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: 'modifier_group.saved', entity_type: 'modifier_group', entity_id: saved.id });
    if (hasW0) {
      const { rows: ev } = await db.query<{ type: string; venue_id: string; idempotency_key: string }>(
        `SELECT type, venue_id, idempotency_key FROM public.domain_events WHERE aggregate_id = $1`, [saved.id]);
      expect(ev).toEqual([{ type: 'menu.changed', venue_id: L, idempotency_key: key }]);
    }
  });

  it('updates a group: renames, reorders, changes a price, drops the options left out', async () => {
    const saved = await save(ADMIN_L, group());
    const [ketchup, aioli] = saved.options;
    const again = await save(ADMIN_L, group({
      id: saved.id, name: 'Sauces', max_select: 1,
      options: [{ id: aioli.id, name: 'Aioli', price_delta_minor: 90 }, { name: 'Mayo', price_delta_minor: 0 }],
    }));
    expect(again.name).toBe('Sauces');
    expect(again.options.map((o) => [o.name, o.sort_order, Number(o.price_delta_minor)])).toEqual([['Aioli', 1, 90], ['Mayo', 2, 0]]);
    expect(again.options[0].id).toBe(aioli.id);
    expect((await db.query(`SELECT 1 FROM public.modifier_options WHERE id = $1`, [ketchup.id])).rows).toHaveLength(0);
    const { rows } = await db.query<{ action: string }>(`SELECT action FROM public.audit_log WHERE action = 'modifier_group.saved'`);
    expect(rows).toHaveLength(2);
  });

  it('refuses a bad group: min above max, no name, a price out of range, too many options', async () => {
    await expect(save(ADMIN_L, group({ min_select: 3, max_select: 2 }))).rejects.toThrow(/min_le_max|check/i);
    await expect(save(ADMIN_L, group({ name: '  ' }))).rejects.toThrow(/check/i);
    await expect(save(ADMIN_L, group({ options: [{ name: 'Gold', price_delta_minor: 100001 }] }))).rejects.toThrow(/check/i);
    await expect(save(ADMIN_L, group({ options: Array.from({ length: 41 }, (_, i) => ({ name: `o${i}` })) }))).rejects.toThrow(/At most 40/);
    await expect(save(ADMIN_L, [1, 2])).rejects.toThrow(/must be an object/);
    expect((await db.query(`SELECT 1 FROM public.modifier_groups WHERE name IN ('Sauce', 'Gold', 'Sauces')`)).rows).toHaveLength(0);
  });

  it('permission denied: a waiter, a guest and a signed-out caller cannot save', async () => {
    await expect(save(WAITER_L, group())).rejects.toThrow(/Only an admin/);
    await expect(asGuest(() => db.query(`SELECT public.admin_save_modifier_group($1::jsonb)`, [JSON.stringify(group())]))).rejects.toThrow(/permission denied/);
    await actAs(db, null);
    await expect(db.query(`SELECT public.admin_save_modifier_group($1::jsonb)`, [JSON.stringify(group())])).rejects.toThrow(/Only an admin/);
  });

  it('wrong restaurant: an admin cannot change another restaurant’s group', async () => {
    await expect(save(ADMIN_V, group({ id: G_SIZE }))).rejects.toThrow(/Unknown modifier group/);
    expect((await db.query<{ name: string }>(`SELECT name FROM public.modifier_groups WHERE id = $1`, [G_SIZE])).rows[0].name).toBe('Size');
    // an option id from another restaurant's group is inserted fresh into this group, never moved
    const saved = await save(ADMIN_V, group({ options: [{ id: O_LARGE, name: 'Mine', price_delta_minor: 0 }] }));
    expect(saved.options[0].id).not.toBe(O_LARGE);
    expect((await db.query<{ name: string }>(`SELECT name FROM public.modifier_options WHERE id = $1`, [O_LARGE])).rows[0].name).toBe('Large');
  });

  it('replays the same key without writing again, and refuses the key for a different group', async (ctx) => {
    if (!hasW0) return ctx.skip();
    const key = uuidN();
    const first = await save(ADMIN_L, group(), key);
    const again = await save(ADMIN_L, group(), key);
    expect(again).toMatchObject({ id: first.id, replayed: true });
    expect((await db.query(`SELECT 1 FROM public.modifier_groups WHERE name = 'Sauce'`)).rows).toHaveLength(1);
    expect((await db.query(`SELECT 1 FROM public.audit_log WHERE action = 'modifier_group.saved'`)).rows).toHaveLength(1);
    await expect(save(ADMIN_L, group({ name: 'Another' }), key)).rejects.toThrow(/idempotency_conflict/);
  });
});

describe('E. admin_set_item_modifier_groups', () => {
  const link = (user: string, item: string, groups: string[], key: string | null = null) => as(user, async () =>
    (await db.query<{ r: string[] }>(`SELECT public.admin_set_item_modifier_groups($1, $2::uuid[], $3) AS r`, [item, groups, key])).rows[0].r);

  it('replaces the dish’s groups in the order given, with an audit row and an event', async () => {
    const key = uuidN();
    expect(await link(ADMIN_L, BURGER, [G_EXTRA, G_LEAVE], key)).toEqual([G_EXTRA, G_LEAVE]);
    const { rows } = await db.query<{ group_id: string; venue_id: string; sort_order: number }>(
      `SELECT group_id, venue_id, sort_order FROM public.menu_item_modifier_groups WHERE menu_item_id = $1 ORDER BY sort_order`, [BURGER]);
    expect(rows).toEqual([{ group_id: G_EXTRA, venue_id: L, sort_order: 1 }, { group_id: G_LEAVE, venue_id: L, sort_order: 2 }]);
    const audit = await db.query(`SELECT 1 FROM public.audit_log WHERE action = 'modifier_group.linked' AND entity_id = $1`, [BURGER]);
    expect(audit.rows).toHaveLength(1);
    if (hasW0) {
      const { rows: ev } = await db.query<{ type: string; payload: { menu_item_ids: string[] } }>(
        `SELECT type, payload FROM public.domain_events WHERE aggregate_id = $1`, [BURGER]);
      expect(ev).toEqual([{ type: 'menu.changed', payload: { menu_item_ids: [BURGER] } }]);
    }
    expect(await link(ADMIN_L, BURGER, [])).toEqual([]);
  });

  it('an unchanged list writes nothing new', async () => {
    await link(ADMIN_L, LATTE, [G_SIZE, G_MILK, G_EXTRA]);
    expect((await db.query(`SELECT 1 FROM public.audit_log WHERE action = 'modifier_group.linked'`)).rows).toHaveLength(0);
  });

  it('permission denied, wrong restaurant (dish and group), unknown ids', async () => {
    await expect(link(WAITER_L, BURGER, [G_LEAVE])).rejects.toThrow(/Only an admin/);
    await expect(link(ADMIN_V, BURGER, [G_PIZZA])).rejects.toThrow(/Unknown dish/);
    await expect(link(ADMIN_L, BURGER, [G_PIZZA])).rejects.toThrow(/Unknown modifier group/);
    await expect(link(ADMIN_L, uuidN(), [G_LEAVE])).rejects.toThrow(/Unknown dish/);
    await expect(asGuest(() => db.query(`SELECT public.admin_set_item_modifier_groups($1, $2::uuid[])`, [BURGER, [G_LEAVE]]))).rejects.toThrow(/permission denied/);
    expect((await db.query(`SELECT 1 FROM public.menu_item_modifier_groups WHERE menu_item_id = $1`, [BURGER])).rows).toHaveLength(1);
  });

  it('the table itself refuses a link across restaurants', async () => {
    await expect(db.query(`INSERT INTO public.menu_item_modifier_groups(menu_item_id, group_id) VALUES ($1, $2)`, [BURGER, G_PIZZA]))
      .rejects.toThrow(/one restaurant/);
  });
});

describe('F. W0 seams (outbox)', () => {
  it('order.placed carries each line with its options', async (ctx) => {
    if (!hasW0) return ctx.skip();
    const order = await place([line(LATTE, [{ option_id: O_LARGE }, { option_id: O_OAT }], { quantity: 2 })]);
    const { rows } = await db.query<{ venue_id: string; payload: { order_id: string; added_via: string; total_minor: number; currency: string; lines: { quantity: number; unit_price_minor: number; modifiers: { name: string }[] }[] } }>(
      `SELECT venue_id, payload FROM public.domain_events WHERE type = 'order.placed' AND aggregate_id = $1`, [order.order_id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].venue_id).toBe(L);
    expect(rows[0].payload).toMatchObject({ order_id: order.order_id, added_via: 'guest', total_minor: 860, currency: 'BAM' });
    expect(rows[0].payload.lines[0]).toMatchObject({ quantity: 2, unit_price_minor: 430 });
    expect(rows[0].payload.lines[0].modifiers.map((m) => m.name)).toEqual(['Large', 'Oat milk']);
  });
});
