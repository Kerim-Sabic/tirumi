/**
 * @vitest-environment node
 *
 * A new database becomes one restaurant's (scripts/provision/sql.ts,
 * docs/new-restaurant-database.md).
 *
 * The baseline migration leaves two placeholder venue rows ("Restaurant 1",
 * "Restaurant 2") and no menu. A new customer gets a project of their own,
 * the same migration, and then the SQL made from their pack. These tests set a new
 * database up as the made-up restaurant of restaurants/fixture and pin what
 * that must mean: it is the only restaurant there, nothing of anyone else is
 * left in any row, a guest can order and the kitchen sees it, and running
 * the setup again changes nothing. And what it must never do: touch a
 * database that is already somebody's.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fixtureFull from '../../restaurants/fixture/pack';
import fixtureSetupFull from '../../restaurants/fixture/setup';
import type { RestaurantPack } from '../../restaurants/types';
import type { PackSetup } from '../../restaurants/types-data';
import { provisioningSql, SetupError } from '../../scripts/provision/sql';
import { asGuest, asStaff, everything, newProjectDatabase, provision, type Db } from './harness/provisioned';

const VENUE = fixtureFull.venues['zelena-basta'];
/** The fixture pack has two venues; these tests are about one restaurant, so they use its first venue alone. */
const fixturePack: RestaurantPack = { ...fixtureFull, defaultVenue: 'zelena-basta', sites: { 'zelena-basta': fixtureFull.sites['zelena-basta'] }, venues: { 'zelena-basta': VENUE } };
const fixtureSetup: PackSetup = { ...fixtureSetupFull, venues: { 'zelena-basta': fixtureSetupFull.venues['zelena-basta'] } };
const PROJECT = 'https://fixtureprojectref.supabase.co';

/** What would give another restaurant away in a database provisioned for the fixture pack: the demo restaurant's facts. */
const TRACES = String.raw`casa\s?demo|casademo|demo\.tirumi|sarajev`;

const count = async (db: Db, sql: string) => Number((await db.query<{ n: string }>(`SELECT count(*) AS n FROM ${sql}`)).rows[0].n);

/** Sits a guest down at a table and has them order one dish, as the guest app does. */
async function sitAndOrder(db: Db, tableNumber: number, dish: string, key: string) {
  const table = await db.query<{ qr_token: string }>(`SELECT qr_token FROM public.tables WHERE venue_id = $1 AND table_number = $2`, [VENUE.dbId, tableNumber]);
  return asGuest(db, VENUE.slug, async () => {
    const item = await db.query<{ id: string; price: string }>(`SELECT id, price FROM public.menu_items WHERE name = $1`, [dish]);
    const started = await db.query<{ s: { session_id: string; session_token: string } }>(
      `SELECT public.guest_start_table_session($1, $2, $3, 'Amina') AS s`, [tableNumber, table.rows[0].qr_token, `client-${key}`]);
    const session = started.rows[0].s;
    const placed = await db.query<{ o: { order_id: string; status: string; total: number } }>(
      `SELECT public.guest_place_order($1, $2, 'Amina', 'cash', $3::jsonb, 0, $4) AS o`,
      [session.session_id, session.session_token, JSON.stringify([{ menu_item_id: item.rows[0].id, quantity: 2 }]), key]);
    return { order: placed.rows[0].o, price: Number(item.rows[0].price) };
  });
}

describe('a new database set up as the fixture pack', () => {
  let db: Db;

  beforeAll(async () => {
    db = await newProjectDatabase();
    await provision(db, fixturePack, fixtureSetup, { projectUrl: PROJECT });
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('has one restaurant, the pack\'s', async () => {
    const venues = await db.query(`SELECT id, slug, name, is_live FROM public.venues`);
    expect(venues.rows).toEqual([{ id: VENUE.dbId, slug: 'zelena-basta', name: 'Zelena Bašta', is_live: true }]);

    const settings = await db.query(
      `SELECT venue_id, print_header, print_footer, menu_only, ordering_enabled, reservations_enabled,
              reservations_open::text AS open, reservations_close::text AS close, reservations_max_party, reservations_phone, reservations_note
         FROM public.restaurant_settings`);
    expect(settings.rows).toEqual([{
      venue_id: VENUE.dbId, print_header: 'Zelena Bašta', print_footer: 'Hvala na posjeti / Thank you', menu_only: false,
      ordering_enabled: true, reservations_enabled: true, open: '12:00:00', close: '21:00:00', reservations_max_party: 8,
      reservations_phone: VENUE.phone, reservations_note: 'Tables are held for 15 minutes.',
    }]);
  });

  it('has nothing of a second restaurant: no row anywhere belongs to another venue', async () => {
    const tables = await db.query<{ t: string }>(
      `SELECT c.table_name AS t FROM information_schema.columns c JOIN information_schema.tables b
         ON b.table_schema = c.table_schema AND b.table_name = c.table_name AND b.table_type = 'BASE TABLE'
        WHERE c.table_schema = 'public' AND c.column_name = 'venue_id'`);
    expect(tables.rows.length).toBeGreaterThan(30);
    for (const { t } of tables.rows) {
      expect(await count(db, `public."${t}" WHERE venue_id IS DISTINCT FROM '${VENUE.dbId}' AND venue_id IS NOT NULL`), t).toBe(0);
    }
  });

  it('names no other restaurant in any column of any table', async () => {
    const columns = await db.query<{ t: string; c: string }>(
      `SELECT c.table_name AS t, c.column_name AS c FROM information_schema.columns c JOIN information_schema.tables b
         ON b.table_schema = c.table_schema AND b.table_name = c.table_name AND b.table_type = 'BASE TABLE'
        WHERE c.table_schema = 'public'`);
    expect(columns.rows.length).toBeGreaterThan(400);
    const found: string[] = [];
    for (const { t, c } of columns.rows) {
      // The time zone's name is the region's, not a restaurant's.
      const hit = await db.query<{ sample: string }>(
        `SELECT left("${c}"::text, 120) AS sample FROM public."${t}"
          WHERE replace("${c}"::text, 'Europe/Sarajevo', '') ~* $1 LIMIT 1`, [TRACES]);
      if (hit.rows.length) found.push(`${t}.${c}: ${hit.rows[0].sample}`);
    }
    expect(found).toEqual([]);
  });

  it('names no other restaurant in a column\'s default, and in a function only as an inner name nobody sees', async () => {
    const defaults = await db.query(
      `SELECT table_name, column_name, column_default FROM information_schema.columns
        WHERE table_schema = 'public' AND column_default ~* $1`, [TRACES]);
    expect(defaults.rows).toEqual([]);

    // Anything naming a restaurant in a function (a message, a project's address) would be a leak.
    const functions = await db.query<{ name: string; body: string }>(
      `SELECT p.proname AS name, p.prosrc AS body FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'`);
    const leaks: string[] = [];
    for (const { name, body } of functions.rows) {
      const code = body
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/--[^\n]*/g, '')
        .replace(/Europe\/Sarajevo/g, '');
      const hit = new RegExp(`.{0,40}(${TRACES}).{0,40}`, 'i').exec(code);
      if (hit) leaks.push(`${name}: ${hit[0]}`);
    }
    expect(leaks).toEqual([]);

    const urls = await db.query<{ a: string; b: string }>(`SELECT public.staff_push_url() AS a, public.reservation_messages_url() AS b`);
    expect(urls.rows[0]).toEqual({ a: `${PROJECT}/functions/v1/notify-staff`, b: `${PROJECT}/functions/v1/reservation-messages` });
  });

  it('has the pack\'s floor, each table with a QR token of its own', async () => {
    const sections = await db.query(`SELECT name, color, sort_order FROM public.sections ORDER BY sort_order`);
    expect(sections.rows).toEqual([
      { name: 'Bašta', color: '#5E7F5A', sort_order: 1 },
      { name: 'Sala', color: '#B4532A', sort_order: 2 },
    ]);
    const tables = await db.query<{ table_number: number; section: string; qr_token: string }>(
      `SELECT t.table_number, s.name AS section, t.qr_token FROM public.tables t JOIN public.sections s ON s.id = t.section_id ORDER BY t.table_number`);
    expect(tables.rows.map((t) => [t.table_number, t.section])).toEqual([
      [1, 'Bašta'], [2, 'Bašta'], [3, 'Bašta'], [4, 'Bašta'], [5, 'Bašta'], [6, 'Bašta'], [7, 'Sala'], [8, 'Sala'], [9, 'Sala'], [10, 'Sala'],
    ]);
    expect(tables.rows.every((t) => /^[0-9a-f]{64}$/.test(t.qr_token))).toBe(true);
    expect(new Set(tables.rows.map((t) => t.qr_token)).size).toBe(10);
    // The tokens are drawn by the database, never written in the script: a second project gets others.
    expect(provisioningSql({ pack: fixturePack, setup: fixtureSetup, projectUrl: PROJECT }).sql).not.toMatch(/qr_token\s*[,)=]/);
  });

  it('shows a guest who has not signed in the whole menu, in three languages', async () => {
    const menu = await asGuest(db, VENUE.slug, async () => ({
      categories: (await db.query<{ name: string; name_bs: string; name_ar: string }>(`SELECT name, name_bs, name_ar FROM public.categories ORDER BY sort_order`)).rows,
      sections: (await db.query<{ name: string }>(`SELECT name FROM public.subcategories ORDER BY sort_order`)).rows,
      items: (await db.query<Record<string, unknown>>(
        `SELECT name, name_bs, name_ar, price::float8 AS price, food_cost::float8 AS food_cost, station, meal_role::text AS meal_role,
                allergens, dietary_tags, featured_rank, margin_score, image_url
           FROM public.menu_items ORDER BY name`)).rows,
    }));
    expect(menu.categories).toEqual([
      { name: 'Grill', name_bs: 'Roštilj', name_ar: 'المشاوي' },
      { name: 'Desserts', name_bs: 'Deserti', name_ar: 'الحلويات' },
      { name: 'Drinks', name_bs: 'Pića', name_ar: 'المشروبات' },
    ]);
    expect(menu.sections.map((s) => s.name)).toEqual(['From the Grill', 'Sides', 'House Desserts', 'Hot Drinks', 'Cold Drinks']);
    expect(menu.items).toHaveLength(11);
    expect(menu.items.every((i) => i.name_bs && i.name_ar)).toBe(true);
    expect(menu.items.find((i) => i.name === 'Ćevapi (10 pieces)')).toEqual({
      name: 'Ćevapi (10 pieces)', name_bs: 'Ćevapi (10 komada)', name_ar: 'تشيفابي (10 قطع)', price: 12, food_cost: 4.6,
      station: 'kitchen', meal_role: 'main', allergens: ['gluten'], dietary_tags: [], featured_rank: 1, margin_score: 62, image_url: null,
    });
    expect(menu.items.find((i) => i.name === 'Tufahija')).toMatchObject({ allergens: ['nuts', 'dairy'], dietary_tags: ['vegetarian', 'contains_nuts'], meal_role: 'dessert' });
    expect(menu.items.find((i) => i.name === 'Bosnian Coffee')).toMatchObject({ station: 'bar', meal_role: 'hot_drink' });
  });

  it('takes a guest\'s order through the app\'s own functions, and the kitchen sees it', async () => {
    const { order, price } = await sitAndOrder(db, 3, 'Ćevapi (10 pieces)', '9f0e8d7c-6b5a-4c3d-2e1f-0a9b8c7d6e01');
    expect(order.status).toBe('pending');
    expect(Number(order.total)).toBe(2 * price);

    // A guest reads no orders.
    await expect(asGuest(db, VENUE.slug, () => db.query(`SELECT id FROM public.orders`))).rejects.toThrow(/permission denied/);

    // The kitchen tablet: a staff account of this restaurant.
    const cook = 'c0000000-0000-4000-8000-000000000001';
    await db.query(`INSERT INTO auth.users(id, email) VALUES ($1, 'kitchen@waiter.staff.local')`, [cook]);
    await db.query(`INSERT INTO public.user_roles(user_id, role, venue_id) VALUES ($1, 'staff', $2)`, [cook, VENUE.dbId]);
    const board = await asStaff(db, cook, VENUE.slug, () => db.query<{ id: string; table_number: number; item: string; quantity: number; station: string }>(
      `SELECT o.id, t.table_number, m.name AS item, i.quantity, i.station
         FROM public.orders o
         JOIN public.order_items i ON i.order_id = o.id
         JOIN public.menu_items m ON m.id = i.menu_item_id
         JOIN public.table_sessions s ON s.id = o.table_session_id
         JOIN public.tables t ON t.id = s.table_id
        WHERE o.status IN ('pending', 'confirmed', 'preparing')`));
    expect(board.rows).toEqual([{ id: order.order_id, table_number: 3, item: 'Ćevapi (10 pieces)', quantity: 2, station: 'kitchen' }]);

    // And moves it on, as the kitchen screen does.
    await asStaff(db, cook, VENUE.slug, () => db.query(`SELECT public.staff_update_order_status($1, 'preparing')`, [order.order_id]));
    expect((await db.query(`SELECT status::text FROM public.orders WHERE id = $1`, [order.order_id])).rows).toEqual([{ status: 'preparing' }]);
  });

  it('changes nothing when it is run again', async () => {
    const before = await everything(db);
    await provision(db, fixturePack, fixtureSetup, { projectUrl: PROJECT });
    await provision(db, fixturePack, fixtureSetup, { projectUrl: PROJECT });
    expect(await everything(db)).toEqual(before);
  });

  it('leaves alone what the restaurant has changed since: its settings, its floor, its menu', async () => {
    await db.exec(`
      UPDATE public.restaurant_settings SET print_header = 'Zelena Bašta Mostar', menu_only = true WHERE venue_id = '${VENUE.dbId}';
      UPDATE public.menu_items SET price = 13.5 WHERE name = 'Ćevapi (10 pieces)';
      DELETE FROM public.tables WHERE table_number = 10;
    `);
    const before = await everything(db);
    await provision(db, fixturePack, fixtureSetup, { projectUrl: PROJECT });
    expect(await everything(db)).toEqual(before);
    await db.exec(`UPDATE public.restaurant_settings SET menu_only = false WHERE venue_id = '${VENUE.dbId}'`);
  });

  it('does not load the menu again once the restaurant has taken an order', async () => {
    await expect(provision(db, fixturePack, fixtureSetup, { projectUrl: PROJECT, replaceMenu: ['zelena-basta'] }))
      .rejects.toThrow(/Zelena Bašta has taken orders/);
    expect(await count(db, 'public.menu_items')).toBe(11);
  });

  it('adds a venue the pack gains later, without touching the one that is open', async () => {
    const second = { ...VENUE, slug: 'zelena-basta-neum', dbId: 'b6000000-0000-4000-8000-000000000002', name: 'Zelena Bašta Neum', city: 'Neum' };
    const grown: RestaurantPack = { ...fixturePack, venues: { ...fixturePack.venues, 'zelena-basta-neum': second } };
    const grownSetup: PackSetup = { venues: { ...fixtureSetup.venues, 'zelena-basta-neum': { mode: 'menu-only', floor: [{ name: 'Terasa', tables: [1, 2] }] } } };
    const first = JSON.stringify((await everything(db)).menu_items);
    await provision(db, grown, grownSetup, { projectUrl: PROJECT });

    expect((await db.query(`SELECT slug FROM public.venues ORDER BY slug`)).rows).toEqual([{ slug: 'zelena-basta' }, { slug: 'zelena-basta-neum' }]);
    expect((await db.query(`SELECT print_header, menu_only, reservations_enabled FROM public.restaurant_settings WHERE venue_id = $1`, [second.dbId])).rows)
      .toEqual([{ print_header: 'Zelena Bašta Neum', menu_only: true, reservations_enabled: false }]);
    expect(await count(db, `public.tables WHERE venue_id = '${second.dbId}'`)).toBe(2);
    expect(JSON.stringify((await everything(db)).menu_items)).toBe(first);
    expect(await count(db, 'public.orders')).toBe(1);
  });
});

describe('a menu corrected before opening', () => {
  it('is loaded again from the pack when asked, and only then', async () => {
    const db = await newProjectDatabase();
    try {
      await provision(db, fixturePack, fixtureSetup);
      const dearer: PackSetup = JSON.parse(JSON.stringify(fixtureSetup));
      const grill = dearer.venues['zelena-basta'].menu!.categories[0].sections[0];
      grill.items[0].price = 14;
      grill.items.pop();

      await provision(db, fixturePack, dearer);
      expect((await db.query(`SELECT price::float8 AS price FROM public.menu_items WHERE name = 'Ćevapi (10 pieces)'`)).rows).toEqual([{ price: 12 }]);

      await provision(db, fixturePack, dearer, { replaceMenu: ['zelena-basta'] });
      expect((await db.query(`SELECT price::float8 AS price FROM public.menu_items WHERE name = 'Ćevapi (10 pieces)'`)).rows).toEqual([{ price: 14 }]);
      expect(await count(db, 'public.menu_items')).toBe(10);
      expect(await count(db, 'public.categories')).toBe(3);
    } finally {
      await db.close();
    }
  }, 120_000);
});

describe('a database that is somebody\'s already', () => {
  it('is refused, untouched, when another restaurant is using it', async () => {
    const db = await newProjectDatabase();
    try {
      await db.exec(`INSERT INTO public.tables(table_number, venue_id) VALUES (1, 'a5000000-0000-4000-8000-000000000001')`);
      const before = await everything(db);
      await expect(provision(db, fixturePack, fixtureSetup, { projectUrl: PROJECT })).rejects.toThrow(/already a restaurant's.*in use \(it has tables\).*Nothing was changed/s);
      expect(await everything(db)).toEqual(before);
    } finally {
      await db.close();
    }
  }, 120_000);

  it('is refused when the schema is not there yet', async () => {
    const { PGlite } = await import('@electric-sql/pglite');
    const empty = new PGlite();
    try {
      await expect(provision(empty as unknown as Db, fixturePack, fixtureSetup)).rejects.toThrow(/Apply the migrations first/);
    } finally {
      await empty.close();
    }
  });
});

describe('a pack with several venues', () => {
  it('takes over both rows the schema ships and adds a third', async () => {
    const venue = (slug: string, dbId: string, name: string) => ({ ...VENUE, slug, dbId, name });
    const pack: RestaurantPack = {
      id: 'three-rooms', defaultVenue: 'old-town', storagePrefix: 'tr', sites: {},
      venues: {
        'old-town': venue('old-town', 'a5000000-0000-4000-8000-000000000001', 'Stari Grad'),
        riverside: venue('riverside', 'a5000000-0000-4000-8000-000000000002', 'Na Obali'),
        hilltop: venue('hilltop', 'c7000000-0000-4000-8000-000000000003', 'Na Brdu'),
      },
    };
    const setup: PackSetup = { venues: { riverside: { printHeader: 'NA OBALI', floor: [{ name: 'Deck', tables: [1, 2, 3] }] } } };
    const db = await newProjectDatabase();
    try {
      const codes = await db.query<{ venue_qr_token: string }>(`SELECT venue_qr_token FROM public.restaurant_settings ORDER BY id`);
      await provision(db, pack, setup);
      expect((await db.query(`SELECT v.slug, v.name, s.print_header, s.print_footer FROM public.venues v JOIN public.restaurant_settings s ON s.venue_id = v.id ORDER BY s.id`)).rows).toEqual([
        { slug: 'old-town', name: 'Stari Grad', print_header: 'Stari Grad', print_footer: 'Hvala / Thank you' },
        { slug: 'riverside', name: 'Na Obali', print_header: 'NA OBALI', print_footer: 'Hvala / Thank you' },
        { slug: 'hilltop', name: 'Na Brdu', print_header: 'Na Brdu', print_footer: 'Hvala / Thank you' },
      ]);
      // No menu comes with the schema; the room codes drawn for this database stay.
      expect(await count(db, 'public.menu_items')).toBe(0);
      expect(await count(db, 'public.menu_item_recommendations')).toBe(0);
      expect(await count(db, 'public.tables')).toBe(3);
      const kept = await db.query<{ venue_qr_token: string }>(`SELECT venue_qr_token FROM public.restaurant_settings ORDER BY id LIMIT 2`);
      expect(kept.rows).toEqual(codes.rows);
      const all = await db.query<{ venue_qr_token: string }>(`SELECT venue_qr_token FROM public.restaurant_settings`);
      expect(new Set(all.rows.map((r) => r.venue_qr_token)).size).toBe(3);

      const before = await everything(db);
      await provision(db, pack, setup);
      expect(await everything(db)).toEqual(before);
    } finally {
      await db.close();
    }
  }, 120_000);
});

describe('a pack that is not right', () => {
  const broken = (change: (setup: PackSetup) => void, pack: RestaurantPack = fixturePack) => {
    const setup: PackSetup = JSON.parse(JSON.stringify(fixtureSetup));
    change(setup);
    try {
      provisioningSql({ pack, setup, projectUrl: PROJECT });
    } catch (error) {
      if (error instanceof SetupError) return error.problems;
      throw error;
    }
    return [];
  };

  it('is stopped before any SQL is made, with a sentence for each reason', () => {
    expect(broken((s) => { s.venues['zelena-basta'].floor![1].tables.push(3); }))
      .toEqual(['restaurants/fixture/setup.ts, zelena-basta: table 3 is in "Bašta" and in "Sala". A table number is used once.']);
    expect(broken((s) => { s.venues['zelena-basta'].reservations!.close = '9pm'; }))
      .toEqual(['restaurants/fixture/setup.ts, zelena-basta: reservations.open and .close must be times like "11:00" and "21:00", not "12:00" and "9pm".']);
    expect(broken((s) => { s.venues.elsewhere = {}; }))
      .toEqual(['restaurants/fixture/setup.ts: it sets up "elsewhere", which is not a venue of this pack (zelena-basta).']);
    expect(broken((s) => { delete (s.venues['zelena-basta'].menu!.categories[0].sections[0].items[0] as { price?: number }).price; }))
      .toEqual(['zelena-basta\'s menu: "Ćevapi (10 pieces)" (Grill › From the Grill): the price is missing.']);
    expect(broken((s) => { s.functions = { staffEmailDomain: 'zelenabasta.ba' }; })[0]).toMatch(/must look like "waiter.<name>.local"/);
  });

  it('must put its default venue on the row the database answers with', () => {
    const moved: RestaurantPack = { ...fixturePack, venues: { 'zelena-basta': { ...VENUE, dbId: 'b6000000-0000-4000-8000-000000000009' } } };
    expect(broken(() => undefined, moved)[0]).toMatch(/the default venue "zelena-basta" must have dbId a5000000-0000-4000-8000-000000000001/);
  });

  it('must give the project\'s address as an address', () => {
    expect(() => provisioningSql({ pack: fixturePack, setup: fixtureSetup, projectUrl: 'fixtureprojectref' })).toThrow(/must be like https:\/\/abcdefghijklmnop\.supabase\.co/);
  });
});

describe('the files beside the script', () => {
  const read = (file: string) => readFileSync(path.join(__dirname, '..', '..', file), 'utf8');

  it('schedule.sql names every job a migration schedules, at the same times', () => {
    const scheduled = (sql: string) => [...sql.matchAll(/cron\.schedule\('([a-z-]+)',\s*'([^']+)',\s*'([^']+)'/g)].map((m) => `${m[1]} | ${m[2]} | ${m[3]}`).sort();
    const dir = path.join(__dirname, '..', 'migrations');
    const inMigrations = new Set(readdirSync(dir).filter((f) => f.endsWith('.sql')).flatMap((f) => scheduled(readFileSync(path.join(dir, f), 'utf8'))));
    expect(inMigrations.size).toBeGreaterThanOrEqual(5);
    expect(scheduled(read('scripts/provision/schedule.sql'))).toEqual([...inMigrations].sort());
  });

  it('verify.sql reads a database without changing it, and is one statement', async () => {
    const db = await newProjectDatabase();
    try {
      await provision(db, fixturePack, fixtureSetup, { projectUrl: PROJECT });
      const before = await everything(db);
      const sql = read('scripts/provision/verify.sql');
      expect(sql.replace(/--[^\n]*/g, '').split(';').filter((part) => part.trim())).toHaveLength(1);
      const { rows } = await db.query<Record<string, unknown>>(sql);
      expect(rows).toEqual([{
        venues: 'Zelena Bašta (zelena-basta)', ticket_headers: 'Zelena Bašta', tables: 10, dishes: 11, owners: 0,
        database_calls_functions_at: `${PROJECT}/functions/v1/notify-staff`, pg_net_on: false, scheduled_jobs: 0, photo_bucket: true,
      }]);
      expect(await everything(db)).toEqual(before);
    } finally {
      await db.close();
    }
  }, 120_000);
});
