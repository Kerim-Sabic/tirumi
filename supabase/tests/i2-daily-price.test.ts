/**
 * @vitest-environment node
 *
 * Integration i2: the daily menu's price for the day is charged
 * (supabase/migrations/20261217000100_daily_menu_price.sql), on PGlite with every migration applied.
 *
 * The rules (decided by the lead, task t111):
 *  - the price for the day applies when the dish is an entry of the venue's PUBLISHED daily menu for
 *    the current business day and the entry has one; it replaces the dish's price (a running sale does
 *    not stack), options and combo surcharges go on top, never below zero;
 *  - regular_unit_price keeps the menu price plus the same extras;
 *  - every ordering path prices through price_order_lines(): the guest's order and the waiter's round;
 *  - a phone that still shows the old price gets 'Prices changed', as before;
 *  - outside the day, or unpublished, nothing changes.
 * The clock is D's (tirumi.now, public.menu_time_now()); see d-harness.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import {
  BURGER, CAKE, MANAGER, SESSION, SOUP, STEW, TOKEN, VENUE, WAITER, as, at, events, key, seedMenuTime, type Db,
} from './d-harness';

let db: Db;

const COMBO = 'cccccccc-0000-0000-0000-000000000006';
const SLOT = 'cccccccc-1111-0000-0000-000000000001';
const G_EXTRAS = '6a000000-0000-4000-8000-0000000000e1';
const O_BREAD = '60000000-0000-4000-8000-0000000000e1'; // +1.50
const O_NO_SIDE = '60000000-0000-4000-8000-0000000000e2'; // -0.50

beforeAll(async () => {
  db = (await createTestDatabase({ quiet: true })) as unknown as Db;
  // The five-orders-a-minute guard is tested elsewhere; here every test places several orders.
  await db.exec(`ALTER TABLE public.orders DISABLE TRIGGER trg_enforce_order_limits;`);
}, 240_000);
afterAll(async () => { await db?.close(); });

beforeEach(async () => {
  await seedMenuTime(db); // 2026-12-04 12:00, a Friday; STEW 12.00, SOUP 7.00, BURGER 18.50, CAKE 9.00
  await db.exec(`
    TRUNCATE public.menu_item_modifier_groups, public.modifier_options, public.modifier_groups,
             public.menu_combo_options, public.menu_combo_slots RESTART IDENTITY CASCADE;
    -- A sale on the soup: 20 % off, 5.60.
    UPDATE public.menu_items SET sale_kind = 'percent', sale_value = 20 WHERE id = '${SOUP}';
    -- A combo: 15.00, its main the stew (no extra) or the burger (+2.00).
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available, sort_order, venue_id) VALUES
      ('${COMBO}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Lunch Combo', 15.00, true, 6, '${VENUE}');
    INSERT INTO public.menu_combo_slots(id, combo_item_id, sort_order, label, venue_id) VALUES ('${SLOT}', '${COMBO}', 1, 'Main', '${VENUE}');
    INSERT INTO public.menu_combo_options(slot_id, item_id, surcharge, sort_order, venue_id) VALUES
      ('${SLOT}', '${STEW}', 0, 1, '${VENUE}'), ('${SLOT}', '${BURGER}', 2.00, 2, '${VENUE}');
    -- Options on the stew: extra bread +1.50, no side -0.50.
    INSERT INTO public.modifier_groups(id, venue_id, name, min_select, max_select, sort_order, is_active) VALUES
      ('${G_EXTRAS}', '${VENUE}', 'Extras', 0, 2, 1, true);
    INSERT INTO public.modifier_options(id, group_id, name, price_delta_minor, is_default, max_quantity, is_available, sort_order) VALUES
      ('${O_BREAD}', '${G_EXTRAS}', 'Extra bread', 150, false, 1, true, 1),
      ('${O_NO_SIDE}', '${G_EXTRAS}', 'No side', -50, false, 1, true, 2);
    INSERT INTO public.menu_item_modifier_groups(menu_item_id, group_id, sort_order, venue_id) VALUES ('${STEW}', '${G_EXTRAS}', 1, '${VENUE}');
  `);
});

type Entry = { menu_item_id: string; price_override_minor?: number | null; sort_order?: number };

/** Today's (or `day`'s) daily menu, saved by the manager; published unless said otherwise. */
const dailyMenu = (entries: Entry[], { day = '2026-12-04', published = true } = {}) =>
  as<Record<string, unknown>>(db, MANAGER, `SELECT public.admin_save_daily_menu($1::jsonb, $2) AS r`,
    [JSON.stringify({ day, title: 'Daily menu', title_bs: 'Dnevni meni', published, entries }), key()]);

/** STEW 9.90, SOUP 5.00 (it is on sale too), the combo 13.00, CAKE without a price for the day. */
const LUNCH: Entry[] = [
  { menu_item_id: STEW, price_override_minor: 990 },
  { menu_item_id: SOUP, price_override_minor: 500 },
  { menu_item_id: COMBO, price_override_minor: 1300 },
  { menu_item_id: CAKE },
];

type Line = { menu_item_id: string; quantity?: number; unit_price_seen?: number;
  modifiers?: { option_id: string }[]; choices?: { slot_id: string; item_id: string }[] };

const guestOrder = (items: Line[]) =>
  as<{ order_id: string; total: number }>(db, null,
    `SELECT public.guest_place_order($1, $2, 'Amina', 'cash', $3::jsonb, 0) AS r`, [SESSION, TOKEN, JSON.stringify(items)]);

const waiterRound = (items: Line[]) =>
  as<{ order_id: string; total_minor: number }>(db, WAITER,
    `SELECT public.staff_place_order($1, $2::jsonb, $3) AS r`, [SESSION, JSON.stringify(items), key()]);

/**
 * The lines of an order as stored: what was charged, and the menu price beside it. Lines written by
 * one statement share their created_at, so they come back by dish and price.
 */
async function lines(orderId: string) {
  const { rows } = await db.query<{ menu_item_id: string; quantity: number; unit_price: string; regular_unit_price: string; unit_price_minor: string }>(
    `SELECT menu_item_id, quantity, unit_price::text, regular_unit_price::text, unit_price_minor::text
       FROM public.order_items WHERE order_id = $1 ORDER BY menu_item_id, unit_price`, [orderId]);
  return rows.map((r) => ({ id: r.menu_item_id, qty: r.quantity, unit: r.unit_price, regular: r.regular_unit_price, minor: Number(r.unit_price_minor) }));
}

async function orderTotal(orderId: string): Promise<string> {
  const { rows } = await db.query<{ total: string }>(`SELECT total::text FROM public.orders WHERE id = $1`, [orderId]);
  return rows[0].total;
}

const orderCount = async () => (await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.orders`)).rows[0].n;

describe('the price for the day is charged', () => {
  beforeEach(async () => { expect((await dailyMenu(LUNCH)).error).toBeNull(); });

  it('through guest_place_order: the day price, the menu price beside it, the total from it', async () => {
    const placed = await guestOrder([{ menu_item_id: STEW, quantity: 2 }]);
    expect(placed.error).toBeNull();
    expect(await lines(placed.data!.order_id)).toEqual([{ id: STEW, qty: 2, unit: '9.90', regular: '12.00', minor: 990 }]);
    expect(await orderTotal(placed.data!.order_id)).toBe('19.80');
  });

  it('through staff_place_order (the waiter\'s order pad)', async () => {
    const round = await waiterRound([{ menu_item_id: STEW }, { menu_item_id: BURGER }]);
    expect(round.error).toBeNull();
    expect(await lines(round.data!.order_id)).toEqual([
      { id: BURGER, qty: 1, unit: '18.50', regular: '18.50', minor: 1850 },
      { id: STEW, qty: 1, unit: '9.90', regular: '12.00', minor: 990 },
    ]);
    expect(round.data!.total_minor).toBe(990 + 1850);
  });

  it('with options on top: the day price plus their changes, the regular price plus the same', async () => {
    const placed = await guestOrder([{ menu_item_id: STEW, modifiers: [{ option_id: O_BREAD }], unit_price_seen: 11.4 }]);
    expect(placed.error).toBeNull();
    expect(await lines(placed.data!.order_id)).toEqual([{ id: STEW, qty: 1, unit: '11.40', regular: '13.50', minor: 1140 }]);

    const both = await guestOrder([{ menu_item_id: STEW, modifiers: [{ option_id: O_BREAD }, { option_id: O_NO_SIDE }], unit_price_seen: 10.9 }]);
    expect(both.error).toBeNull();
    expect((await lines(both.data!.order_id))[0]).toMatchObject({ unit: '10.90', regular: '13.00' });
  });

  it('never below zero: a price for the day of 0.00 with a negative option is 0.00', async () => {
    expect((await dailyMenu([{ menu_item_id: STEW, price_override_minor: 0 }])).error).toBeNull();
    // With the burger: guest_place_order refuses an order whose whole total is 0, as before.
    const placed = await guestOrder([
      { menu_item_id: STEW, modifiers: [{ option_id: O_NO_SIDE }], unit_price_seen: 0 }, { menu_item_id: BURGER, unit_price_seen: 18.5 },
    ]);
    expect(placed.error).toBeNull();
    expect(await lines(placed.data!.order_id)).toEqual([
      { id: BURGER, qty: 1, unit: '18.50', regular: '18.50', minor: 1850 },
      { id: STEW, qty: 1, unit: '0.00', regular: '11.50', minor: 0 },
    ]);
  });

  it('wins over a running sale: the soup on 20 % off (5.60) costs its day price, 5.00', async () => {
    const { rows } = await db.query<{ p: string }>(`SELECT public.menu_item_unit_price(mi)::text AS p FROM public.menu_items mi WHERE id = $1`, [SOUP]);
    expect(rows[0].p).toBe('5.60'); // the sale is running
    const placed = await guestOrder([{ menu_item_id: SOUP, unit_price_seen: 5 }]);
    expect(placed.error).toBeNull();
    expect(await lines(placed.data!.order_id)).toEqual([{ id: SOUP, qty: 1, unit: '5.00', regular: '7.00', minor: 500 }]);
  });

  it('on a combo line: the combo\'s day price plus the surcharge of the chosen main', async () => {
    const placed = await guestOrder([
      { menu_item_id: COMBO, choices: [{ slot_id: SLOT, item_id: BURGER }], unit_price_seen: 15 },
      { menu_item_id: COMBO, choices: [{ slot_id: SLOT, item_id: STEW }], unit_price_seen: 13 },
    ]);
    expect(placed.error).toBeNull();
    expect(await lines(placed.data!.order_id)).toEqual([
      { id: COMBO, qty: 1, unit: '13.00', regular: '15.00', minor: 1300 },
      { id: COMBO, qty: 1, unit: '15.00', regular: '17.00', minor: 1500 },
    ]);
  });

  it('leaves a dish that is not on the daily menu, and one on it without a price for the day, as they were', async () => {
    const placed = await guestOrder([{ menu_item_id: BURGER, unit_price_seen: 18.5 }, { menu_item_id: CAKE, unit_price_seen: 9 }]);
    expect(placed.error).toBeNull();
    expect(await lines(placed.data!.order_id)).toEqual([
      { id: BURGER, qty: 1, unit: '18.50', regular: '18.50', minor: 1850 },
      { id: CAKE, qty: 1, unit: '9.00', regular: '9.00', minor: 900 },
    ]);
  });

  it('order.placed carries the price charged', async () => {
    const placed = await guestOrder([{ menu_item_id: STEW, quantity: 3 }]);
    expect(placed.error).toBeNull();
    const event = (await events(db, 'order.placed')).at(-1)!;
    expect(event.payload).toMatchObject({ order_id: placed.data!.order_id, total_minor: 2970 });
    expect((event.payload.lines as Record<string, unknown>[])[0]).toMatchObject({
      menu_item_id: STEW, quantity: 3, unit_price_minor: 990, line_total_minor: 2970,
    });

    const round = await waiterRound([{ menu_item_id: STEW }]);
    const waiterEvent = (await events(db, 'order.placed')).find((e) => e.payload.order_id === round.data!.order_id)!;
    expect((waiterEvent.payload.lines as Record<string, unknown>[])[0]).toMatchObject({ unit_price_minor: 990 });
  });
});

describe('"Prices changed" works as before', () => {
  it('a phone that still shows the menu price is refused with the price for the day, and nothing is placed', async () => {
    await dailyMenu(LUNCH);
    const refused = await guestOrder([{ menu_item_id: BURGER, unit_price_seen: 18.5 }, { menu_item_id: STEW, unit_price_seen: 12 }]);
    expect(refused.error?.message).toBe('Prices changed');
    expect(JSON.parse(refused.error!.detail!)).toEqual([
      { line: 1, menu_item_id: STEW, unit_price: 9.9, regular_unit_price: 12 },
    ]);
    expect(await orderCount()).toBe(0);

    // Sent again with the price it was told: placed.
    const placed = await guestOrder([{ menu_item_id: BURGER, unit_price_seen: 18.5 }, { menu_item_id: STEW, unit_price_seen: 9.9 }]);
    expect(placed.error).toBeNull();
  });

  it('a phone that still shows the price for the day after the menu was unpublished is refused with the menu price', async () => {
    await dailyMenu(LUNCH);
    await dailyMenu(LUNCH, { published: false });
    const refused = await guestOrder([{ menu_item_id: STEW, unit_price_seen: 9.9 }]);
    expect(refused.error?.message).toBe('Prices changed');
    expect(JSON.parse(refused.error!.detail!)).toEqual([
      { line: 0, menu_item_id: STEW, unit_price: 12, regular_unit_price: 12 },
    ]);
  });
});

describe('outside the day, nothing changes', () => {
  it('not while the daily menu is unpublished', async () => {
    await dailyMenu(LUNCH, { published: false });
    const placed = await guestOrder([{ menu_item_id: STEW }, { menu_item_id: SOUP }]);
    expect(placed.error).toBeNull();
    expect(await lines(placed.data!.order_id)).toEqual([
      { id: SOUP, qty: 1, unit: '5.60', regular: '7.00', minor: 560 }, // its own sale, as before
      { id: STEW, qty: 1, unit: '12.00', regular: '12.00', minor: 1200 },
    ]);
  });

  it('not on another day: tomorrow\'s menu is charged tomorrow', async () => {
    await dailyMenu(LUNCH, { day: '2026-12-05' });
    const today = await guestOrder([{ menu_item_id: STEW }]);
    expect((await lines(today.data!.order_id))[0]).toMatchObject({ unit: '12.00' });
    await at(db, '2026-12-05 13:00');
    const tomorrow = await guestOrder([{ menu_item_id: STEW }]);
    expect((await lines(tomorrow.data!.order_id))[0]).toMatchObject({ unit: '9.90', regular: '12.00' });
  });

  it('not after the business day ends at 05:00: at 02:00 it is still the day before\'s', async () => {
    await dailyMenu(LUNCH);
    await at(db, '2026-12-05 02:00');
    const late = await guestOrder([{ menu_item_id: STEW }]);
    expect((await lines(late.data!.order_id))[0]).toMatchObject({ unit: '9.90' });
    await at(db, '2026-12-05 05:00');
    const next = await guestOrder([{ menu_item_id: STEW }]);
    expect((await lines(next.data!.order_id))[0]).toMatchObject({ unit: '12.00', regular: '12.00' });
  });

  it('price_order_lines given a moment prices at that moment', async () => {
    await dailyMenu(LUNCH);
    const priced = async (when: string) => (await db.query<{ unit_price: string }>(
      `SELECT unit_price::text FROM public.price_order_lines($1::jsonb, $2::timestamptz)`,
      [JSON.stringify([{ menu_item_id: STEW }]), when])).rows[0].unit_price;
    expect(await priced('2026-12-04 18:00 Europe/Sarajevo')).toBe('9.90');
    expect(await priced('2026-12-05 06:00 Europe/Sarajevo')).toBe('12.00');
  });
});

describe('what guests and the website read', () => {
  it('guest_get_menu_time and public_get_daily_menu give, per dish, the price charged and the menu price', async () => {
    await dailyMenu(LUNCH);
    const guest = await as<{ daily_menu: { entries: Record<string, unknown>[] } }>(db, null, `SELECT public.guest_get_menu_time() AS r`);
    const byId = new Map(guest.data!.daily_menu.entries.map((e) => [e.menu_item_id, e]));
    expect(byId.get(STEW)).toMatchObject({ price_minor: 990, regular_price_minor: 1200, day_price_minor: 990 });
    expect(byId.get(SOUP)).toMatchObject({ price_minor: 500, regular_price_minor: 700, day_price_minor: 500 });
    expect(byId.get(COMBO)).toMatchObject({ price_minor: 1300, regular_price_minor: 1500, day_price_minor: 1300 });
    // No price for the day: what it costs now, and no day price.
    expect(byId.get(CAKE)).toMatchObject({ price_minor: 900, regular_price_minor: 900 });
    expect(byId.get(CAKE)).not.toHaveProperty('day_price_minor');
    // Guests still never see the staff key.
    for (const e of byId.values()) expect(e).not.toHaveProperty('price_override_minor');

    const site = await as<{ entries: Record<string, unknown>[] }>(db, null, `SELECT public.public_get_daily_menu('venue-1') AS r`);
    expect(site.data!.entries.find((e) => e.menu_item_id === STEW)).toMatchObject({ price_minor: 990, regular_price_minor: 1200, day_price_minor: 990 });
  });

  it('the restaurant reads its price for the day back, and a price past the ceiling is refused', async () => {
    const saved = await dailyMenu(LUNCH);
    const entries = saved.data!.entries as Record<string, unknown>[];
    expect(entries.find((e) => e.menu_item_id === STEW)).toMatchObject({ price_override_minor: 990, regular_price_minor: 1200, price_minor: 990 });
    expect(entries.find((e) => e.menu_item_id === CAKE)).toMatchObject({ price_override_minor: null, regular_price_minor: 900 });

    const tooMuch = await dailyMenu([{ menu_item_id: STEW, price_override_minor: 100_000_000 }]);
    expect(tooMuch.error?.message).toMatch(/daily_menu_entries_price_override_max/);
    const negative = await dailyMenu([{ menu_item_id: STEW, price_override_minor: -1 }]);
    expect(negative.error?.message).toMatch(/price below zero/);
  });
});
