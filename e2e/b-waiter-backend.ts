import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { expect, type BrowserContext, type Page, type Route } from '@playwright/test';
import { sessionPayload } from '../src/demo/backend/auth';
import { buildSchema } from '../src/demo/backend/bootstrap';
import { DemoBackend } from '../src/demo/backend/router';

/**
 * A real backend for the browser tests of workstream B: one PostgreSQL (PGlite) in the test
 * process with every migration in supabase/migrations applied, behind the same stand-in for
 * PostgREST and sign-in the offline demo uses (src/demo/backend). Every page of a test talks to
 * it, so three phones at one table really share one database: what one sends, the others read.
 *
 * Nothing leaves the machine: the app's Supabase address is the e2e build's non-existent host,
 * and every request to it is answered here. Realtime is refused, so the phones poll (as guests
 * always do) and the staff screens fall back to their timers.
 */

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');

export const VENUE = 'a5000000-0000-4000-8000-000000000001';
export const WAITER = { id: '22222222-2222-4222-8222-222222222222', email: 'amra@zelenabasta.example', name: 'Amra' };
export const ITEMS = {
  burger: 'cccccccc-0000-4000-8000-000000000001',
  fries: 'cccccccc-0000-4000-8000-000000000002',
  cola: 'cccccccc-0000-4000-8000-000000000003',
  beer: 'cccccccc-0000-4000-8000-000000000004',
  latte: 'cccccccc-0000-4000-8000-000000000005',
  spritz: 'cccccccc-0000-4000-8000-000000000006',
} as const;
export const TABLE = { number: 7, token: 'sticker-zelena-basta-7' };
/** A table nobody sits at yet. */
export const FREE_TABLE = { number: 8, token: 'sticker-zelena-basta-8' };

export interface SharedBackend {
  db: PGlite;
  backend: DemoBackend;
  /** Rows of a query, as the database's owner. */
  rows: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;
  /** Every request a page makes to the app's Supabase address is answered from this database. */
  attach: (context: BrowserContext) => Promise<void>;
  /** Answer one request from the database without fulfilling it (to lose the answer on purpose). */
  run: (route: Route) => Promise<void>;
  /** Sign the context in as the waiter (the session supabase-js would have stored). */
  signInWaiter: (context: BrowserContext) => Promise<void>;
  close: () => Promise<void>;
}

async function seed(db: PGlite) {
  await db.exec(`
    UPDATE public.restaurant_settings
       SET ordering_enabled = true, online_card_enabled = false, pay_at_table_enabled = true,
           hold_first_order_km = NULL, hold_first_order_items = NULL, service_open = NULL, service_close = NULL
     WHERE venue_id = '${VENUE}';
    INSERT INTO auth.users(id, email, demo_password) VALUES ('${WAITER.id}', '${WAITER.email}', 'e2e-waiter-pass');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES ('${WAITER.id}', 'staff', '${VENUE}');
    INSERT INTO public.waiters(id, user_id, display_name, venue_id) VALUES ('f0000000-0000-4000-8000-000000000001', '${WAITER.id}', '${WAITER.name}', '${VENUE}');
    INSERT INTO public.categories(id, name, name_bs, sort_order, venue_id) VALUES
      ('aaaaaaaa-0000-4000-8000-000000000001', 'Food', 'Hrana', 1, '${VENUE}'),
      ('aaaaaaaa-0000-4000-8000-000000000002', 'Drinks', 'Pića', 2, '${VENUE}');
    INSERT INTO public.subcategories(id, category_id, name, sort_order) VALUES
      ('bbbbbbbb-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Burgers', 1),
      ('bbbbbbbb-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000002', 'Cold drinks', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, name_bs, description, price, is_available, station, sort_order) VALUES
      ('${ITEMS.burger}', 'bbbbbbbb-0000-4000-8000-000000000001', 'Garden Burger', 'Garden burger', 'Beef, cheddar, house sauce', 18.00, true, 'kitchen', 1),
      ('${ITEMS.fries}', 'bbbbbbbb-0000-4000-8000-000000000001', 'French Fries', 'Pomfrit', 'Hand cut', 6.00, true, 'kitchen', 2),
      ('${ITEMS.cola}', 'bbbbbbbb-0000-4000-8000-000000000002', 'Coca-Cola', 'Coca-Cola', '0.33 l', 3.50, true, 'bar', 1),
      ('${ITEMS.beer}', 'bbbbbbbb-0000-4000-8000-000000000002', 'Draught Beer', 'Točeno pivo', '0.5 l', 4.00, true, 'bar', 2),
      ('${ITEMS.latte}', 'bbbbbbbb-0000-4000-8000-000000000002', 'Caffè Latte', 'Caffè latte', 'Espresso with steamed milk', 4.50, true, 'bar', 3),
      ('${ITEMS.spritz}', 'bbbbbbbb-0000-4000-8000-000000000002', 'Aperol Spritz', 'Aperol Spritz', 'Aperol, prosecco, soda', 9.00, true, 'bar', 4);
    INSERT INTO public.modifier_groups(id, venue_id, name, min_select, max_select, sort_order, is_active) VALUES
      ('6a000000-0000-4000-8000-000000000001', '${VENUE}', 'Size', 1, 1, 1, true);
    INSERT INTO public.modifier_options(id, group_id, name, price_delta_minor, is_default, max_quantity, is_available, sort_order) VALUES
      ('60000000-0000-4000-8000-000000000001', '6a000000-0000-4000-8000-000000000001', 'Regular', 0, true, 1, true, 1),
      ('60000000-0000-4000-8000-000000000002', '6a000000-0000-4000-8000-000000000001', 'Large', 100, false, 1, true, 2);
    INSERT INTO public.menu_item_modifier_groups(menu_item_id, group_id, sort_order) VALUES
      ('${ITEMS.latte}', '6a000000-0000-4000-8000-000000000001', 1);
    INSERT INTO public.tables(id, table_number, qr_token, venue_id) VALUES
      ('dddddddd-0000-4000-8000-000000000007', ${TABLE.number}, '${TABLE.token}', '${VENUE}'),
      ('dddddddd-0000-4000-8000-000000000008', 8, 'sticker-zelena-basta-8', '${VENUE}');
    -- A waiter's rounds follow one another faster in a test than five a minute.
    ALTER TABLE public.orders DISABLE TRIGGER trg_enforce_order_limits;
  `);
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS,HEAD',
  'access-control-expose-headers': 'content-range',
};

export async function startSharedBackend(): Promise<SharedBackend> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.waitReady;
  const dir = path.join(ROOT, 'supabase', 'migrations');
  await buildSchema(db, {
    shim: read('supabase/tests/harness/00_shim.sql'),
    pre: read('src/demo/backend/sql/pre.sql'),
    migrations: readdirSync(dir).filter((f) => f.endsWith('.sql')).map((name) => ({ name, sql: readFileSync(path.join(dir, name), 'utf8') })),
    post: read('src/demo/backend/sql/post.sql'),
  });
  await seed(db);
  const backend = new DemoBackend(db);

  const handle = (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    let body: unknown = null;
    try { body = request.postDataJSON(); } catch { body = null; }
    return backend.handle({ method: request.method(), path: url.pathname, query: url.searchParams, body, headers: request.headers() });
  };
  const answer = async (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const res = await handle(route);
    return route.fulfill({ status: res.status, headers: { ...res.headers, ...CORS }, body: res.body ?? '' });
  };

  return {
    db,
    backend,
    rows: async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows,
    attach: async (context) => {
      await context.route('**/rest/v1/**', answer);
      await context.route('**/auth/v1/**', answer);
      await context.route('**/functions/v1/**', answer);
      await context.route('**/storage/v1/**', answer);
      await context.route('**/realtime/v1/**', (route) => route.abort());
    },
    run: async (route) => { await handle(route); },
    signInWaiter: async (context) => {
      const session = sessionPayload({ id: WAITER.id, email: WAITER.email, created_at: '2026-01-05T09:00:00.000Z', raw_user_meta_data: {} });
      await context.addInitScript((value) => localStorage.setItem('sb-e2e-auth-token', value), JSON.stringify(session));
    },
    close: () => db.close(),
  };
}

/**
 * A guest's phone sits down at the table: scans its code. The first phone at a free table, or
 * at one the waiter opened, goes straight to the menu (its name is asked at its first send);
 * a phone joining a table another phone opened gives its name, so the table knows who it is.
 */
export async function sitDown(page: Page, name: string, table: { number: number; token: string } = TABLE) {
  await page.goto(`/table/${table.number}?token=${table.token}`);
  const nameBox = page.getByPlaceholder(/Your name|Vaše ime/);
  await expect.poll(async () => /\/menu/.test(page.url()) || await nameBox.isVisible(), { timeout: 30_000 }).toBe(true);
  if (await nameBox.isVisible()) {
    await nameBox.fill(name);
    await page.getByRole('button', { name: /Ask to join|Zatraži pridruživanje|Continue|Nastavi/ }).click();
  }
  // A phone let in at once is on the menu straight away, with the menu's first requests still on
  // the way. Leaving at that moment (a test's next goto) cancels them, and WebKit reports each
  // cancelled fetch as a page error ("… due to access control checks"): let them finish first.
  if (/\/menu/.test(page.url())) await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
}
