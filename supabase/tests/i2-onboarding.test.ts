/**
 * @vitest-environment node
 *
 * Integration i2, fast onboarding (supabase/migrations/20261219000100_onboarding.sql), on PGlite with every
 * migration applied: the menu import's one write (admin_import_menu), the checklist's reads and writes, the
 * test order that is cancelled without a trace in money, stock or the completed orders, and "go live".
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import {
  CAKE, MANAGER, OTHER_MANAGER, OTHER_VENUE, SOUP, STEW, VENUE, WAITER, as, audits, events, key, order, seedMenuTime, type Db,
} from './d-harness';

let db: Db;
beforeAll(async () => {
  db = (await createTestDatabase({ quiet: true })) as unknown as Db;
  await db.exec(`ALTER TABLE public.orders DISABLE TRIGGER trg_enforce_order_limits;`);
}, 240_000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await seedMenuTime(db);
  await db.exec(`TRUNCATE public.onboarding_state;`);
});

interface Row {
  category: string; section: string; name: string; price_minor: number;
  description?: string; station?: string; meal_role?: string; allergens?: string[]; dietary_tags?: string[];
  name_bs?: string; category_bs?: string; on_duplicate?: 'skip' | 'update';
}
const ROWS: Row[] = [
  { category: 'Food', section: 'Pizza', name: 'Margherita', price_minor: 900, description: 'Tomato, mozzarella', name_bs: 'Margerita' },
  { category: 'Food', section: 'Pizza', name: 'Capricciosa', price_minor: 1150, allergens: ['gluten', 'dairy'] },
  { category: 'Food', section: 'Pasta', name: 'Pasta Carbonara', price_minor: 1200 },
  { category: 'Drinks', section: 'Coffee', name: 'Espresso', price_minor: 200, station: 'bar', meal_role: 'hot_drink', category_bs: 'Pića' },
];

type Summary = {
  import_id: string; mode: string; categories_created: number; sections_created: number; items_created: number;
  items_updated: number; items_skipped: number; replaced: { categories: number; items: number }; replayed?: boolean;
};
const importMenu = (who: string | null, rows: Row[], mode = 'add', k = key()) =>
  as<Summary>(db, who, `SELECT public.admin_import_menu($1::jsonb, $2, $3) AS r`, [JSON.stringify({ source: 'csv', source_name: 'items.csv', rows }), mode, k]);

const count = async (sql: string, params: unknown[] = []) => (await db.query<{ n: number }>(sql, params)).rows[0].n;
const liveItems = (venue = VENUE) => count(`SELECT count(*)::int AS n FROM public.menu_items WHERE venue_id = $1 AND deleted_at IS NULL`, [venue]);

describe('admin_import_menu', () => {
  it('creates the courses, sections and dishes in one go, with what the file said', async () => {
    const before = await liveItems();
    const done = await importMenu(MANAGER, ROWS);
    expect(done.error).toBeNull();
    expect(done.data).toMatchObject({ mode: 'add', categories_created: 1, sections_created: 3, items_created: 4, items_updated: 0, items_skipped: 0 }); // "Food" is already a course here: merged, not made again
    expect(await liveItems()).toBe(before + 4);

    const { rows } = await db.query<{ name: string; price: string; station: string; allergens: string[]; dietary_tags: string[]; description: string | null; name_bs: string | null; meal_role: string | null; section: string; category: string; cat_bs: string | null }>(
      `SELECT mi.name, mi.price::text, mi.station, mi.allergens, mi.dietary_tags, mi.description, mi.name_bs, mi.meal_role::text, s.name AS section, c.name AS category, c.name_bs AS cat_bs
         FROM public.menu_items mi JOIN public.subcategories s ON s.id = mi.subcategory_id JOIN public.categories c ON c.id = s.category_id
        WHERE mi.name IN ('Margherita', 'Capricciosa', 'Espresso') ORDER BY mi.name`);
    expect(rows).toEqual([
      { name: 'Capricciosa', price: '11.50', station: 'kitchen', allergens: ['gluten', 'dairy'], dietary_tags: [], description: null, name_bs: null, meal_role: null, section: 'Pizza', category: 'Food', cat_bs: null },
      { name: 'Espresso', price: '2.00', station: 'bar', allergens: [], dietary_tags: [], description: null, name_bs: null, meal_role: 'hot_drink', section: 'Coffee', category: 'Drinks', cat_bs: 'Pića' },
      { name: 'Margherita', price: '9.00', station: 'kitchen', allergens: [], dietary_tags: [], description: 'Tomato, mozzarella', name_bs: 'Margerita', meal_role: null, section: 'Pizza', category: 'Food', cat_bs: null },
    ]);
    // Courses land after what was there, in order.
    const { rows: order_ } = await db.query<{ name: string }>(`SELECT name FROM public.categories WHERE venue_id = $1 ORDER BY sort_order, name`, [VENUE]);
    expect(order_.map((r) => r.name).at(-1)).toBe('Drinks');
    expect(await count(`SELECT count(*)::int AS n FROM public.categories WHERE venue_id = $1 AND name = 'Food' AND deleted_at IS NULL`, [VENUE])).toBe(1);
  });

  it('writes an audit row and a menu.changed event naming the new dishes', async () => {
    const k = key();
    const done = await importMenu(MANAGER, ROWS, 'add', k);
    const audit = await audits(db, 'menu.imported');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: done.data!.import_id, correlation_id: k, venue_id: VENUE });
    expect(audit[0].after_state).toMatchObject({ items_created: 4, source: 'csv', source_name: 'items.csv' });
    const event = (await events(db, 'menu.changed')).at(-1)!;
    expect(event).toMatchObject({ idempotency_key: k, venue_id: VENUE });
    expect((event.payload.menu_item_ids as string[])).toHaveLength(4);
  });

  it('is safe to run twice: the second run merges by normalised name and creates nothing', async () => {
    await importMenu(MANAGER, ROWS);
    const items = await liveItems();
    const again = await importMenu(MANAGER, ROWS.map((r) => ({ ...r, name: `  ${r.name.toUpperCase()}  ` })));
    expect(again.error).toBeNull();
    expect(again.data).toMatchObject({ categories_created: 0, sections_created: 0, items_created: 0, items_updated: 0, items_skipped: 4 });
    expect(await liveItems()).toBe(items);
  });

  it('a dish twice in the same file is made once', async () => {
    const done = await importMenu(MANAGER, [ROWS[0], { ...ROWS[0], section: 'Other', price_minor: 1000 }]);
    expect(done.data).toMatchObject({ items_created: 1, items_skipped: 1 });
  });

  it('keeps what the restaurant has: an existing dish is skipped, or takes the new price when the row asks', async () => {
    // STEW is "Bosnian Pot", 12.00, with no description.
    const skipped = await importMenu(MANAGER, [{ category: 'Food', section: 'Kitchen', name: 'bosnian pot', price_minor: 1400, description: 'Slow cooked' }]);
    expect(skipped.data).toMatchObject({ items_skipped: 1, items_created: 0, items_updated: 0 });
    expect(await count(`SELECT count(*)::int AS n FROM public.menu_items WHERE id = '${STEW}' AND price = 12.00 AND description IS NULL`)).toBe(1);

    const updated = await importMenu(MANAGER, [{ category: 'Food', section: 'Kitchen', name: 'Bosnian Pot', price_minor: 1400, description: 'Slow cooked', on_duplicate: 'update' }]);
    expect(updated.data).toMatchObject({ items_updated: 1, items_created: 0 });
    const { rows } = await db.query<{ price: string; description: string }>(`SELECT price::text, description FROM public.menu_items WHERE id = $1`, [STEW]);
    expect(rows[0]).toEqual({ price: '14.00', description: 'Slow cooked' });
  });

  it('refuses a bad file as a whole: nothing is written', async () => {
    const before = await liveItems();
    const cats = await count(`SELECT count(*)::int AS n FROM public.categories WHERE venue_id = $1`, [VENUE]);
    for (const bad of [
      { ...ROWS[1], price_minor: -5 },
      { ...ROWS[1], price_minor: 12.5 },
      { ...ROWS[1], allergens: ['gluten', 'unicorn'] },
      { ...ROWS[1], dietary_tags: ['paleo'] },
      { ...ROWS[1], station: 'garage' },
      { ...ROWS[1], meal_role: 'alcohol' },
      { ...ROWS[1], name: '   ' },
      { ...ROWS[1], category: '' },
    ]) {
      const refused = await importMenu(MANAGER, [ROWS[0], bad as Row]);
      expect(refused.error, JSON.stringify(bad)).not.toBeNull();
    }
    expect((await importMenu(MANAGER, [])).error?.message).toMatch(/no dishes/);
    expect((await importMenu(MANAGER, ROWS, 'merge')).error?.message).toMatch(/add or replace/);
    expect(await liveItems()).toBe(before);
    expect(await count(`SELECT count(*)::int AS n FROM public.categories WHERE venue_id = $1`, [VENUE])).toBe(cats);
  });

  it('allergens and diet tags are only what the owner confirmed: a row that sends none saves none', async () => {
    await importMenu(MANAGER, [{ category: 'Food', section: 'Pizza', name: 'Quattro Formaggi', price_minor: 1300 }]);
    const { rows } = await db.query<{ allergens: string[]; dietary_tags: string[] }>(`SELECT allergens, dietary_tags FROM public.menu_items WHERE name = 'Quattro Formaggi'`);
    expect(rows[0]).toEqual({ allergens: [], dietary_tags: [] });
  });

  it('replays the same request with the same key, and refuses the same key for another file', async () => {
    const k = key();
    const first = await importMenu(MANAGER, ROWS, 'add', k);
    const replay = await importMenu(MANAGER, ROWS, 'add', k);
    expect(replay.data).toMatchObject({ import_id: first.data!.import_id, items_created: 4, replayed: true });
    expect(await count(`SELECT count(*)::int AS n FROM public.menu_items WHERE name = 'Margherita'`)).toBe(1);
    expect(await audits(db, 'menu.imported')).toHaveLength(1);
    expect((await importMenu(MANAGER, [ROWS[0]], 'add', k)).error?.message).toBe('idempotency_conflict');
  });

  it('replace puts the old menu in the bin and makes the file the menu, before the first order', async () => {
    const before = await liveItems();
    expect(before).toBeGreaterThan(0);
    const done = await importMenu(MANAGER, ROWS, 'replace');
    expect(done.error).toBeNull();
    expect(done.data).toMatchObject({ mode: 'replace', items_created: 4, replaced: { categories: 1, items: before } });
    expect(await liveItems()).toBe(4);
    // Nothing is destroyed: the old dishes are in the bin with their time of deletion (admin_restore_menu_entry).
    expect(await count(`SELECT count(*)::int AS n FROM public.menu_items WHERE venue_id = $1 AND deleted_at IS NOT NULL`, [VENUE])).toBe(before);
    expect(await count(`SELECT count(*)::int AS n FROM public.menu_items WHERE id = '${STEW}' AND deleted_at IS NOT NULL AND NOT is_available`)).toBe(1);
  });

  it('replace is refused once the restaurant has had an order, and nothing changes', async () => {
    expect((await order(db, [{ menu_item_id: SOUP }])).error).toBeNull();
    const before = await liveItems();
    const refused = await importMenu(MANAGER, ROWS, 'replace');
    expect(refused.error?.message).toMatch(/before the first order/);
    expect(await liveItems()).toBe(before);
    // Adding is still fine.
    expect((await importMenu(MANAGER, ROWS, 'add')).error).toBeNull();
  });

  it('is for this restaurant\'s manager: a waiter, a guest and another restaurant\'s manager cannot change this menu', async () => {
    const before = await liveItems();
    expect((await importMenu(WAITER, ROWS)).error?.message).toMatch(/manager/);
    expect((await importMenu(null, ROWS)).error?.message).toMatch(/manager/);
    expect(await liveItems()).toBe(before);
    // The other restaurant's manager imports into their own menu only.
    const own = await liveItems(OTHER_VENUE);
    const theirs = await importMenu(OTHER_MANAGER, ROWS);
    expect(theirs.error).toBeNull();
    expect(await liveItems(OTHER_VENUE)).toBe(own + 4);
    expect(await liveItems()).toBe(before);
  });

  it('needs an idempotency key', async () => {
    const refused = await as(db, MANAGER, `SELECT public.admin_import_menu($1::jsonb, 'add', NULL) AS r`, [JSON.stringify({ rows: ROWS })]);
    expect(refused.error?.message).toMatch(/idempotency key is required/);
  });
});

describe('the checklist', () => {
  const status = async (who: string | null = MANAGER) => {
    const r = await as<{
      venue: { is_live: boolean; name: string; currency: string };
      counts: Record<string, number>;
      settings: { print_header: string };
      state: { marks: Record<string, string>; test_started_at: string | null; test_seen_at: string | null; test_table: { number: number; qr_token: string } | null; live_at: string | null };
      test_order: { id: string; status: string; code: string } | null;
    }>(db, who, `SELECT public.admin_get_onboarding() AS r`);
    expect(r.error).toBeNull();
    return r.data!;
  };

  it('reads what the restaurant has, from its data, and only for its manager', async () => {
    const s = await status();
    expect(s.venue).toMatchObject({ currency: 'BAM' });
    expect(s.counts).toMatchObject({ items: 5, tables: 2, orders: 0, waiters: 0, printers: 0 });
    expect(s.test_order).toBeNull();
    expect((await as(db, WAITER, `SELECT public.admin_get_onboarding() AS r`)).error?.message).toMatch(/manager/);
    expect((await as(db, null, `SELECT public.admin_get_onboarding() AS r`)).error?.message).toMatch(/manager/);
    // The other restaurant's manager sees the other restaurant.
    expect((await status(OTHER_MANAGER)).counts).toMatchObject({ items: 1, tables: 0 });
  });

  it('marks the steps no data can show, and unmarks them; unknown steps are refused', async () => {
    const mark = (step: string, done = true) => as(db, MANAGER, `SELECT public.admin_onboarding_mark($1, $2, $3) AS r`, [step, done, key()]);
    expect((await mark('qr')).error).toBeNull();
    expect(Object.keys((await status()).state.marks)).toEqual(['qr']);
    expect((await mark('qr', false)).error).toBeNull();
    expect((await status()).state.marks).toEqual({});
    expect((await mark('everything')).error?.message).toMatch(/Unknown step/);
    expect((await as(db, WAITER, `SELECT public.admin_onboarding_mark('qr', true, $1) AS r`, [key()])).error?.message).toMatch(/manager/);
  });

  describe('the test order', () => {
    const startTest = (k = key()) => as<{ table_id: string; table_number: number; qr_token: string; replayed?: boolean }>(db, MANAGER, `SELECT public.admin_onboarding_test_start($1) AS r`, [k]);
    const finishTest = (k = key()) => as<{ cancelled: number; seen: boolean }>(db, MANAGER, `SELECT public.admin_onboarding_test_finish($1) AS r`, [k]);
    /** A guest sits at the test table and orders, as a phone would. */
    async function guestAtTestTable(tableId: string, items: { menu_item_id: string; quantity?: number }[]) {
      const session = 'eeeeeeee-0000-0000-0000-0000000000a1';
      await db.exec(`INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name) VALUES ('${session}', '${tableId}', 'test-token', true, 'Kerim') ON CONFLICT DO NOTHING`);
      return order(db, items, session, 'test-token');
    }

    beforeEach(async () => {
      // Both tables have guests: the test needs a free one.
      await db.exec(`UPDATE public.table_sessions SET is_active = false, closed_at = now()`);
    });

    it('needs a dish and a free table, and says which is missing', async () => {
      await db.exec(`UPDATE public.table_sessions SET is_active = true WHERE id = 'eeeeeeee-0000-0000-0000-000000000001'; UPDATE public.table_sessions SET is_active = true WHERE id = 'eeeeeeee-0000-0000-0000-000000000002'`);
      expect((await startTest()).error?.message).toMatch(/free one first/);
      await db.exec(`UPDATE public.table_sessions SET is_active = false`);
      await db.exec(`DELETE FROM public.tables WHERE venue_id = '${VENUE}' AND id NOT IN (SELECT table_id FROM public.table_sessions)`);
      // (the harness keeps tables that have sessions: remove those too by closing and deleting rows)
      await db.exec(`DELETE FROM public.table_sessions; DELETE FROM public.tables WHERE venue_id = '${VENUE}'`);
      expect((await startTest()).error?.message).toMatch(/Add a table first/);
    });

    it('picks the lowest-numbered free table, then a guest\'s order there is the test order, and it is cancelled without a trace', async () => {
      // Stock counted on the cake: 5 left.
      await db.exec(`INSERT INTO public.menu_item_stock(menu_item_id, venue_id, remaining, reset_policy) VALUES ('${CAKE}', '${VENUE}', 5, 'none')`);
      // The day's reconciliation (E's report of takings, sales and payments) before the test.
      const dayBefore = (await as(db, MANAGER, `SELECT public.day_reconciliation() AS r`)).data;
      const started = await startTest();
      expect(started.error).toBeNull();
      expect(started.data!.table_number).toBe(7);
      expect((await status()).test_order).toBeNull();

      const placed = await guestAtTestTable(started.data!.table_id, [{ menu_item_id: CAKE, quantity: 2 }, { menu_item_id: SOUP }]);
      expect(placed.error).toBeNull();
      // Stock was taken for the two cakes.
      expect(await count(`SELECT remaining AS n FROM public.menu_item_stock WHERE menu_item_id = '${CAKE}'`)).toBe(3);

      const seen = await status();
      expect(seen.test_order).toMatchObject({ id: placed.data!.order_id, status: 'pending' });
      expect(seen.state.test_table).toMatchObject({ number: 7, qr_token: started.data!.qr_token });
      expect((await as(db, MANAGER, `SELECT public.admin_onboarding_test_seen($1) AS r`, [key()])).data).toEqual({ seen: true });
      expect((await status()).state.test_seen_at).not.toBeNull();

      const done = await finishTest();
      expect(done.error).toBeNull();
      expect(done.data).toMatchObject({ cancelled: 1, seen: true });

      // No money: nothing was paid, no payment rows, and no reported order.
      expect(await count(`SELECT count(*)::int AS n FROM public.payments`)).toBe(0);
      expect(await count(`SELECT count(*)::int AS n FROM public.completed_orders co JOIN public.table_sessions ts ON ts.id = co.table_session_id WHERE ts.venue_id = '${VENUE}'`)).toBe(0);
      expect(await count(`SELECT count(*)::int AS n FROM public.orders WHERE id = '${placed.data!.order_id}' AND status = 'cancelled' AND cancel_reason = 'Test order from the setup checklist' AND payment_status = 'unpaid'`)).toBe(1);
      // No stock: the portions are back.
      expect(await count(`SELECT remaining AS n FROM public.menu_item_stock WHERE menu_item_id = '${CAKE}'`)).toBe(5);
      // The table is free again, and the kitchen's ticket was cancelled.
      expect(await count(`SELECT count(*)::int AS n FROM public.table_sessions WHERE table_id = '${started.data!.table_id}' AND is_active`)).toBe(0);
      expect(await count(`SELECT count(*)::int AS n FROM public.order_ticket_events WHERE order_id = '${placed.data!.order_id}' AND status <> 'cancelled'`)).toBe(0);
      // The day's report has no money, sales or payment figure changed. The one trace is honest: it counts a cancelled order.
      const dayAfter = (await as<Record<string, unknown>>(db, MANAGER, `SELECT public.day_reconciliation() AS r`)).data!;
      expect({ ...dayAfter, cancelled_orders: 0 }).toEqual({ ...(dayBefore as Record<string, unknown>), cancelled_orders: 0 });
      expect(dayAfter.cancelled_orders).toBe(Number((dayBefore as Record<string, unknown>).cancelled_orders) + 1);
      // The audit says what happened; the step stays done.
      expect((await audits(db, 'onboarding.test_cleared'))).toHaveLength(1);
      expect((await audits(db, 'order.cancelled'))).toHaveLength(1);
      const after = await status();
      expect(after.state.test_seen_at).not.toBeNull();
      expect(after.test_order).toMatchObject({ status: 'cancelled' });
    });

    it('finishing twice is harmless, and with no order placed there is nothing to cancel', async () => {
      await startTest();
      const k = key();
      expect((await finishTest(k)).data).toMatchObject({ cancelled: 0, seen: false });
      expect((await finishTest(k)).data).toMatchObject({ cancelled: 0, replayed: true });
      expect((await status()).state.test_seen_at).toBeNull();
    });

    it('does not touch an order the restaurant took before the test began, or at another table', async () => {
      // Table 7's guests ordered before the test (the harness's session), then left.
      await db.exec(`UPDATE public.table_sessions SET is_active = true, closed_at = NULL WHERE id = 'eeeeeeee-0000-0000-0000-000000000001'`);
      const real = await order(db, [{ menu_item_id: SOUP }]);
      expect(real.error).toBeNull();
      await db.exec(`UPDATE public.table_sessions SET is_active = false, closed_at = now()`);
      const started = await startTest();
      expect(started.error).toBeNull();
      await db.query(`SELECT pg_sleep(0.01)`);
      const finished = await finishTest();
      expect(finished.data).toMatchObject({ cancelled: 0 });
      expect(await count(`SELECT count(*)::int AS n FROM public.orders WHERE id = '${real.data!.order_id}' AND status <> 'cancelled'`)).toBe(1);
    });

    it('finish needs a started test; a waiter and a guest cannot start or finish one', async () => {
      expect((await finishTest()).error?.message).toMatch(/No test order was started/);
      expect((await as(db, WAITER, `SELECT public.admin_onboarding_test_start($1) AS r`, [key()])).error?.message).toMatch(/manager/);
      expect((await as(db, null, `SELECT public.admin_onboarding_test_finish($1) AS r`, [key()])).error?.message).toMatch(/manager/);
    });

    it('replays a start with the same key', async () => {
      const k = key();
      const first = await startTest(k);
      expect((await startTest(k)).data).toMatchObject({ table_id: first.data!.table_id, replayed: true });
    });
  });

  describe('go live', () => {
    const goLive = (who: string | null = MANAGER, k = key()) => as(db, who, `SELECT public.admin_go_live($1) AS r`, [k]);

    it('marks the restaurant live once it has a dish and a table, with an audit row; once', async () => {
      await db.exec(`UPDATE public.venues SET is_live = false WHERE id = '${VENUE}'`);
      expect((await status()).venue.is_live).toBe(false);
      const k = key();
      expect((await goLive(MANAGER, k)).error).toBeNull();
      expect((await status()).venue.is_live).toBe(true);
      expect((await status()).state.live_at).not.toBeNull();
      expect((await goLive(MANAGER, k)).data).toMatchObject({ is_live: true, replayed: true });
      expect(await audits(db, 'venue.went_live')).toHaveLength(1);
    });

    it('refuses without a dish or a table, and from a waiter or a guest', async () => {
      await db.exec(`UPDATE public.venues SET is_live = false WHERE id = '${VENUE}'; UPDATE public.menu_items SET is_available = false WHERE venue_id = '${VENUE}'`);
      expect((await goLive()).error?.message).toMatch(/Add a dish/);
      await db.exec(`UPDATE public.menu_items SET is_available = true WHERE venue_id = '${VENUE}'; DELETE FROM public.table_sessions; DELETE FROM public.tables WHERE venue_id = '${VENUE}'`);
      expect((await goLive()).error?.message).toMatch(/Add a table/);
      expect((await goLive(WAITER)).error?.message).toMatch(/manager/);
      expect((await goLive(null)).error?.message).toMatch(/manager/);
      expect(await count(`SELECT count(*)::int AS n FROM public.venues WHERE id = '${VENUE}' AND is_live`)).toBe(0);
    });
  });
});
