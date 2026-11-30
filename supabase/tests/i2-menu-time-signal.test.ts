/**
 * @vitest-environment node
 *
 * The menu's live signal (supabase/migrations/20261217000300_menu_time_signal.sql):
 * each cause bumps the restaurant's one row once per statement (and once per
 * transaction), what changes nothing a guest can order bumps nothing, the row
 * says nothing but "changed, at", it is on the realtime publication, and a
 * guest reads only the row of the menu they are looking at.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import {
  BURGER, CAKE, EGGS, MANAGER, OTHER_DISH, OTHER_VENUE, SOUP, STEW, VENUE, WAITER, as, at, key, order, seedMenuTime, type Db,
} from './d-harness';

let db: Db;

beforeAll(async () => {
  db = (await createTestDatabase({ quiet: true })) as unknown as Db;
  // Every write to the signal row, as realtime would see it (one change = one event).
  await db.exec(`
    CREATE TABLE public.zz_signal_log (venue_id uuid, changed_at timestamptz);
    CREATE FUNCTION public.zz_log_signal() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
    BEGIN INSERT INTO public.zz_signal_log VALUES (NEW.venue_id, NEW.changed_at); RETURN NULL; END $$;
    CREATE TRIGGER zz_log AFTER INSERT OR UPDATE ON public.menu_time_signals FOR EACH ROW EXECUTE FUNCTION public.zz_log_signal();`);
}, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await seedMenuTime(db);
  await db.exec(`DELETE FROM public.zz_signal_log; SELECT set_config('request.headers', '', false);`);
});

/** Bumps of this restaurant's row since the last call. */
async function bumps(venue = VENUE): Promise<number> {
  const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.zz_signal_log WHERE venue_id = $1`, [venue]);
  await db.exec('DELETE FROM public.zz_signal_log');
  return rows[0].n;
}

const adminSql = (sql: string, params: unknown[] = []) => as(db, MANAGER, sql, params);

describe('what bumps the signal', () => {
  it('a dish sold out, back on, or sold out until later: once per statement, however many dishes', async () => {
    await bumps();
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id IN ('${EGGS}', '${SOUP}', '${BURGER}')`);
    expect(await bumps()).toBe(1);
    await db.exec(`UPDATE public.menu_items SET is_available = true WHERE id IN ('${EGGS}', '${SOUP}', '${BURGER}')`);
    expect(await bumps()).toBe(1);
    const r = await as(db, WAITER, `SELECT public.staff_set_item_availability($1, 'day', $2) AS r`, [SOUP, key()]);
    expect(r.error).toBeNull();
    expect(await bumps()).toBe(1);
    // A price, a name, a description: nothing a guest can order changes.
    await db.exec(`UPDATE public.menu_items SET price = price + 1, name = name || ' ' WHERE id = '${EGGS}'`);
    expect(await bumps()).toBe(0);
    // The other restaurant's dish bumps the other restaurant only.
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${OTHER_DISH}'`);
    expect(await bumps(VENUE)).toBe(0);
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${OTHER_DISH}'`);
    await db.exec(`UPDATE public.menu_items SET is_available = true WHERE id = '${OTHER_DISH}'`);
    expect(await bumps(OTHER_VENUE)).toBe(1);
  });

  it('several changes in one transaction: one bump', async () => {
    await db.exec(`BEGIN;
      UPDATE public.menu_items SET is_available = false WHERE id = '${EGGS}';
      UPDATE public.menu_items SET unavailable_until = now() + interval '1 hour' WHERE id = '${SOUP}';
      INSERT INTO public.menu_item_stock(menu_item_id, venue_id, remaining) VALUES ('${CAKE}', '${VENUE}', 0);
      COMMIT;`);
    expect(await bumps()).toBe(1);
  });

  it('a count crossing 0 or its low threshold, either way; counts between bump nothing', async () => {
    const set = (remaining: number | null, low: number | null) =>
      adminSql(`SELECT public.admin_set_stock($1, $2, NULL, NULL, $3, $4) AS r`, [CAKE, remaining, low, key()]);
    const adjust = (delta: number) => as(db, WAITER, `SELECT public.staff_adjust_stock($1, $2, $3) AS r`, [CAKE, delta, key()]);

    expect((await set(5, 2)).error).toBeNull();
    expect(await bumps()).toBe(0); // counted, plenty: a guest sees nothing new
    expect((await adjust(-2)).error).toBeNull(); // 3: still above "low at 2"
    expect(await bumps()).toBe(0);
    await adjust(-1); // 2: low ("only 2 left")
    expect(await bumps()).toBe(1);
    await adjust(-1); // 1: still low
    expect(await bumps()).toBe(0);

    // The last portion goes with an order: sold out (count and dish), one bump.
    expect((await order(db, [{ menu_item_id: CAKE }])).error).toBeNull();
    expect(await bumps()).toBe(1);
    // An order of a dish that is not counted touches nothing.
    expect((await order(db, [{ menu_item_id: BURGER }])).error).toBeNull();
    expect(await bumps()).toBe(0);

    await adjust(1); // back on, low
    expect(await bumps()).toBe(1);
    await adjust(5); // plenty again
    expect(await bumps()).toBe(1);
    await set(null, null); // stop counting a plenty dish: nothing changes for guests
    expect(await bumps()).toBe(0);
    await set(0, null); // counted at 0
    expect(await bumps()).toBe(1);
    await db.exec(`DELETE FROM public.menu_item_stock WHERE menu_item_id = '${CAKE}'`);
    expect(await bumps()).toBe(1);
  });

  it('a daily menu published or unpublished; a draft bumps nothing', async () => {
    const menu = { day: '2026-12-04', title: 'Set lunch', entries: [{ menu_item_id: STEW }] };
    expect((await adminSql(`SELECT public.admin_save_daily_menu($1::jsonb, $2) AS r`, [JSON.stringify(menu), key()])).error).toBeNull();
    expect(await bumps()).toBe(0);
    expect((await adminSql(`SELECT public.admin_publish_daily_menu($1::jsonb, $2) AS r`, [JSON.stringify(menu), key()])).error).toBeNull();
    expect(await bumps()).toBe(1);
    // Its dishes change while it is published.
    await adminSql(`SELECT public.admin_save_daily_menu($1::jsonb, $2) AS r`,
      [JSON.stringify({ ...menu, entries: [{ menu_item_id: STEW }, { menu_item_id: SOUP }] }), key()]);
    expect(await bumps()).toBe(1);
    await adminSql(`SELECT public.admin_save_daily_menu($1::jsonb, $2) AS r`, [JSON.stringify({ day: menu.day, published: false }), key()]);
    expect(await bumps()).toBe(1);
  });

  it('a menu time saved, switched or deleted', async () => {
    await at(db, '2026-12-04 12:00');
    const daypart = { name: 'Breakfast', starts_at: '07:00', ends_at: '11:30', item_ids: [EGGS] };
    const saved = await adminSql(`SELECT public.admin_save_daypart($1::jsonb, $2) AS r`, [JSON.stringify(daypart), key()]);
    expect(saved.error).toBeNull();
    expect(await bumps()).toBe(1);
    const id = (saved.data as { id: string }).id;
    await adminSql(`SELECT public.admin_save_daypart($1::jsonb, $2) AS r`, [JSON.stringify({ ...daypart, id, is_active: false }), key()]);
    expect(await bumps()).toBe(1);
    expect((await adminSql(`SELECT public.admin_delete_daypart($1, $2) AS r`, [id, key()])).error).toBeNull();
    expect(await bumps()).toBe(1);
  });

  it('a feature switched: once, and not when it stays as it was', async () => {
    await bumps();
    await adminSql(`SELECT public.admin_set_feature('dayparts', false, $1) AS r`, [key()]);
    expect(await bumps()).toBe(1);
    await adminSql(`SELECT public.admin_set_feature('dayparts', false, $1) AS r`, [key()]);
    expect(await bumps()).toBe(0);
    await adminSql(`SELECT public.admin_set_feature('crm', true, $1) AS r`, [key()]);
    expect(await bumps()).toBe(1);
    await db.exec(`DELETE FROM public.venue_features WHERE venue_id = '${VENUE}' AND feature = 'crm'`);
    expect(await bumps()).toBe(1);
  });
});

describe('what the signal shows, and to whom', () => {
  it('holds nothing but the restaurant and the time', async () => {
    const { rows } = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'menu_time_signals' ORDER BY ordinal_position`);
    expect(rows.map((r) => r.column_name)).toEqual(['venue_id', 'changed_at']);
    await adminSql(`SELECT public.admin_set_stock($1, 0, NULL, NULL, NULL, $2) AS r`, [CAKE, key()]);
    const signal = (await db.query(`SELECT * FROM public.menu_time_signals WHERE venue_id = $1`, [VENUE])).rows[0];
    expect(Object.keys(signal).sort()).toEqual(['changed_at', 'venue_id']);
  });

  it('is on the realtime publication', async () => {
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'menu_time_signals'`);
    expect(rows[0].n).toBe(1);
  });

  it('a guest reads the row of the menu they are on, never another restaurant\'s; nobody writes it', async () => {
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id IN ('${EGGS}', '${OTHER_DISH}')`);
    const read = async (venue: string | null) => {
      await db.query(`SELECT set_config('request.headers', $1, false)`, [venue ? JSON.stringify({ 'x-venue': venue }) : '']);
      await db.exec('SET ROLE anon');
      try {
        return (await db.query<{ venue_id: string }>(`SELECT venue_id FROM public.menu_time_signals`)).rows.map((r) => r.venue_id);
      } finally { await db.exec('RESET ROLE'); }
    };
    expect(await read(OTHER_VENUE)).toEqual([OTHER_VENUE]);
    expect(await read(VENUE)).toEqual([VENUE]);
    expect(await read(null)).toEqual([VENUE]); // no header: the default restaurant's menu

    await db.exec('SET ROLE anon');
    try {
      await expect(db.query(`UPDATE public.menu_time_signals SET changed_at = now()`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`INSERT INTO public.menu_time_signals(venue_id) VALUES ('${VENUE}')`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`SELECT public.menu_time_signal('${VENUE}')`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
    await db.exec('SET ROLE authenticated');
    try {
      await expect(db.query(`DELETE FROM public.menu_time_signals`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
  });

  it('a guest\'s own order still bumps the row when it takes the last portion (the trigger runs as the server)', async () => {
    await adminSql(`SELECT public.admin_set_stock($1, 1, NULL, NULL, NULL, $2) AS r`, [CAKE, key()]);
    await bumps();
    await db.exec('SET ROLE anon');
    try {
      await db.query(`SELECT set_config('request.jwt.claim.sub', '', false)`);
      await db.query(`SELECT public.guest_place_order($1, $2, 'Amina', 'cash', $3::jsonb, 0) AS r`,
        ['eeeeeeee-0000-0000-0000-000000000001', 'sess-token-7', JSON.stringify([{ menu_item_id: CAKE }])]);
    } finally { await db.exec('RESET ROLE'); }
    expect(await bumps()).toBe(1);
  });
});
