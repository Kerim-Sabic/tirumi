/**
 * The test menus, loaded into a fresh test database.
 *
 * Two made-up menus, kept as rows ready to insert:
 *
 *   - fixtures/zelena-basta-menu.json: Zelena Bašta, the first restaurant
 *     (a5000000-…-0001): a café with breakfast, burgers, pasta, desserts and a
 *     long drinks list, 166 dishes and drinks, and its house pairings;
 *   - fixtures/stari-mlin-menu.json: Stari Mlin, the second restaurant
 *     (a5000000-…-0002): an Italian menu of 25 dishes and 15 house pairings,
 *     with a slug for each dish (`stariMlinDish('margherita')`).
 *
 * `menuDatabase()` is the database most suggestion tests start from: the
 * schema, Zelena Bašta's menu, suggestions on with no holdout and no
 * exploration, a table for visits, and a helper that writes whole visits the
 * way the app does: one transaction per order, so the commit-time learning
 * trigger sees the order with all its lines.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../../scripts/db-harness.mjs';

export type Db = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
};

export const ZELENA_BASTA = 'a5000000-0000-4000-8000-000000000001';
export const STARI_MLIN = 'a5000000-0000-4000-8000-000000000002';

type Row = Record<string, unknown>;
export interface MenuFixture {
  categories: Row[];
  subcategories: Row[];
  menu_items: Row[];
  menu_item_recommendations: Row[];
  slugs?: Record<string, string>;
}

const fixture = (file: string) => JSON.parse(readFileSync(path.join(__dirname, '..', 'fixtures', file), 'utf8')) as MenuFixture;
export const ZELENA_BASTA_MENU = fixture('zelena-basta-menu.json');
export const STARI_MLIN_MENU = fixture('stari-mlin-menu.json');

/** A Stari Mlin dish's id, by its slug. */
export function stariMlinDish(slug: string): string {
  const id = STARI_MLIN_MENU.slugs?.[slug];
  if (!id) throw new Error(`no Stari Mlin dish "${slug}"`);
  return id;
}

/** A Zelena Bašta dish's id, by its name. */
export function zelenaBastaDish(name: string): string {
  const item = ZELENA_BASTA_MENU.menu_items.find((m) => m.name === name);
  if (!item) throw new Error(`no Zelena Bašta dish "${name}"`);
  return item.id as string;
}

/** Inserts rows as they are in the fixture: the columns each row names, the table's defaults for the rest. */
export async function insertRows(db: Db, table: string, rows: Row[]): Promise<void> {
  if (!rows.length) return;
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const list = cols.map((c) => `"${c}"`).join(', ');
  await db.query(
    `INSERT INTO public.${table} (${list}) SELECT ${list} FROM jsonb_populate_recordset(NULL::public.${table}, $1::jsonb)`,
    [JSON.stringify(rows)]);
}

/** Loads a menu: categories, sections, dishes and house pairings. */
export async function loadMenu(db: Db, menu: MenuFixture): Promise<void> {
  await insertRows(db, 'categories', menu.categories);
  await insertRows(db, 'subcategories', menu.subcategories);
  await insertRows(db, 'menu_items', menu.menu_items);
  await insertRows(db, 'menu_item_recommendations', menu.menu_item_recommendations);
}

export const loadZelenaBastaMenu = (db: Db) => loadMenu(db, ZELENA_BASTA_MENU);
export const loadStariMlinMenu = (db: Db) => loadMenu(db, STARI_MLIN_MENU);

/**
 * The schema ships two placeholder venues ("Restaurant 1" / "Restaurant 2",
 * slugs venue-1 / venue-2, the same ids). The tests name them as the fixture
 * pack does (restaurants/fixture/pack.ts): slug, name and the ticket header.
 * Their live flags stay as the schema has them. Run it once per database;
 * running it again changes nothing.
 */
export async function seedFixtureVenues(db: Db): Promise<void> {
  await db.exec(`
    UPDATE public.venues SET slug = 'zelena-basta', name = 'Zelena Bašta' WHERE id = '${ZELENA_BASTA}';
    UPDATE public.venues SET slug = 'stari-mlin', name = 'Stari Mlin' WHERE id = '${STARI_MLIN}';
    UPDATE public.restaurant_settings SET print_header = 'Zelena Bašta' WHERE venue_id = '${ZELENA_BASTA}';
    UPDATE public.restaurant_settings SET print_header = 'Stari Mlin' WHERE venue_id = '${STARI_MLIN}';
  `);
}

export const MENU_TABLE = 'dddddddd-0000-0000-0000-0000000000bb';

/** A database with the schema, the two fixture venues named, Zelena Bašta's menu, and the suggestions tests' settings. */
export async function menuDatabase(): Promise<Db> {
  const db = (await createTestDatabase({ quiet: true })) as unknown as Db;
  await seedFixtureVenues(db);
  await loadZelenaBastaMenu(db);
  await db.exec(`
    UPDATE public.restaurant_settings
       SET recommendations_enabled = true, reco_holdout_pct = 0, reco_exploration = 0
     WHERE id = 1;
    INSERT INTO public.tables(id, table_number) VALUES ('${MENU_TABLE}', 98);
    ALTER TABLE public.orders DISABLE TRIGGER trg_enforce_order_limits;

    /*
     * One visit as the app writes it: a table session, then each round as
     * one transaction (order and lines together). Dishes by name; lines in
     * _suggested are attributed to a suggestion card, as guest_place_order
     * does. Raises on a name that is not on the menu.
     */
    CREATE OR REPLACE FUNCTION public.t_visit(_rounds jsonb, _hours_ago numeric DEFAULT 0,
                                              _suggested text[] DEFAULT '{}')
    RETURNS uuid
    LANGUAGE plpgsql
    AS $fn$
    DECLARE
      v_session uuid := gen_random_uuid();
      v_at timestamptz := now() - make_interval(secs => (_hours_ago * 3600)::double precision);
      v_order uuid;
      v_round jsonb;
      -- The first restaurant's dishes only: the second one's menu may share some of their names.
      v_missing text;
    BEGIN
      INSERT INTO public.table_sessions(id, table_id, token, is_active, last_heartbeat_at, opened_at)
      VALUES (v_session, '${MENU_TABLE}', 't-' || left(v_session::text, 8), false, now(), v_at);
      FOR v_round IN SELECT * FROM jsonb_array_elements(_rounds) LOOP
        SELECT string_agg(n, ', ') INTO v_missing
          FROM jsonb_array_elements_text(v_round) n
         WHERE NOT EXISTS (SELECT 1 FROM public.menu_items mi WHERE lower(btrim(mi.name)) = lower(n) AND mi.venue_id = public.default_venue());
        IF v_missing IS NOT NULL THEN RAISE EXCEPTION 'not on the menu: %', v_missing; END IF;
        INSERT INTO public.orders(table_session_id, total, status, payment_status, payment_method,
                                  released_to_kitchen_at, paid_at, created_at)
        VALUES (v_session, 0, 'served', 'paid', 'cash', v_at, v_at, v_at)
        RETURNING id INTO v_order;
        INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, status)
        SELECT v_order, mi.id, 1, mi.price, 'served'
          FROM jsonb_array_elements_text(v_round) n
          JOIN public.menu_items mi ON lower(btrim(mi.name)) = lower(n) AND mi.venue_id = public.default_venue();
        INSERT INTO public.suggestion_conversions(order_id, recommended_item_id, placement, quantity, line_total)
        SELECT v_order, mi.id, 'cart', 1, mi.price
          FROM jsonb_array_elements_text(v_round) n
          JOIN public.menu_items mi ON lower(btrim(mi.name)) = lower(n) AND mi.venue_id = public.default_venue()
         WHERE n = ANY(_suggested);
      END LOOP;
      RETURN v_session;
    END;
    $fn$;
  `);
  await actAs(db, null);
  return db;
}

/** Same visit, many tables: `count` visits spread evenly over `overHours`, the last `fromHours` ago. */
export async function tables(db: Db, count: number, rounds: string[][], overHours = 0, fromHours = 0,
                             suggested: string[] = []) {
  for (let i = 0; i < count; i += 1) {
    const hoursAgo = fromHours + (count > 1 ? (overHours * i) / (count - 1) : 0);
    await db.query(`SELECT public.t_visit($1::jsonb, $2, $3::text[])`,
      [JSON.stringify(rounds), hoursAgo, suggested]);
  }
}

/**
 * Three ordinary weeks at Zelena Bašta, before anything unusual happens: nine
 * tables a day, breakfast to dinner, each drink choice spread the way it is
 * when nothing in particular is in fashion. The House Burger goes out once a
 * day — with fries, or with one of a cola, the Strawberry Lemonade, a lemon
 * iced tea, a sparkling water or a mojito, none of them more than one day in
 * seven — the Chili Beef Burger every other day with fries, and Peach
 * Lemonade on the other days with the Slider Trio. Nobody here has the
 * Mushroom Burger or a risotto.
 */
export async function ordinaryWeeks(db: Db, days = 21) {
  const pasta = ['Lemon Iced Tea', 'Sparkling Water', 'Coca-Cola'];
  const burger: string[][] = [
    ['House Burger', 'Coca-Cola'],
    ['House Burger', 'Regular Fries'],
    ['House Burger', 'Strawberry Lemonade'],
    ['House Burger', 'Regular Fries', 'Lemon Iced Tea'],
    ['House Burger', 'Sparkling Water'],
    ['House Burger', 'House Fries'],
    ['House Burger', 'Classic Mojito'],
  ];
  for (let d = 0; d < days; d += 1) {
    // Three weeks, ending three days ago: the tests own the last three days.
    const base = 24 * (days - d) + 72;
    const visits: string[][] = [
      ['Poached Eggs on Yoghurt', 'Cappuccino'],
      ['Avocado on Toast', 'Fresh Orange Juice'],
      ['Cappuccino', 'Tiramisu Cup'],
      ['Truffle Pasta', pasta[d % pasta.length]],
      ['Caesar Salad', 'Sparkling Water'],
      burger[d % burger.length],
      d % 2 === 0 ? ['Slider Trio', 'Peach Lemonade'] : ['Chili Beef Burger', 'Regular Fries'],
      ['Honey Latte', 'Butter Croissant'],
    ];
    for (const [i, visit] of visits.entries()) {
      await db.query(`SELECT public.t_visit($1::jsonb, $2)`, [JSON.stringify([visit]), base + i + 1]);
    }
  }
}

export { actAs };
