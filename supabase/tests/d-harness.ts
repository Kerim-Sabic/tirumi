/**
 * Shared set-up for workstream D's SQL tests (d-*.test.ts): one restaurant
 * with a small menu, staff of both restaurants, an open table, the features
 * 'dayparts' and 'stock_86' on, and the menu clock (tirumi.now) to move.
 */
// @ts-expect-error -- plain JS harness, no types needed
import { actAs } from '../../scripts/db-harness.mjs';

export type Db = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
};

export const VENUE = 'a5000000-0000-4000-8000-000000000001';
export const OTHER_VENUE = 'a5000000-0000-4000-8000-000000000002';
export const MANAGER = '33333333-3333-3333-3333-333333333333';
export const WAITER = '22222222-2222-2222-2222-222222222222';
export const OTHER_MANAGER = '55555555-5555-5555-5555-555555555555';
export const OTHER_WAITER = '44444444-4444-4444-4444-444444444444';
export const SESSION = 'eeeeeeee-0000-0000-0000-000000000001';
export const SESSION_2 = 'eeeeeeee-0000-0000-0000-000000000002';
export const TOKEN = 'sess-token-7';
export const TOKEN_2 = 'sess-token-8';

export const EGGS = 'cccccccc-0000-0000-0000-000000000001';      // breakfast only
export const SOUP = 'cccccccc-0000-0000-0000-000000000002';      // lunch only
export const BURGER = 'cccccccc-0000-0000-0000-000000000003';    // always on
export const CAKE = 'cccccccc-0000-0000-0000-000000000004';      // counted
export const STEW = 'cccccccc-0000-0000-0000-000000000005';      // daily-menu dish
export const OTHER_DISH = 'cccccccc-0000-0000-0000-000000000009'; // the other restaurant's

let keyNo = 0;
/** A fresh idempotency key (8 to 128 characters). */
export const key = () => `test-key-${String(keyNo += 1).padStart(6, '0')}`;

/** Sets the menu clock: a wall-clock time in Sarajevo, e.g. '2026-12-04 09:00'. */
export async function at(db: Db, local: string) {
  await db.query(`SELECT set_config('tirumi.now', $1, false)`, [`${local} Europe/Sarajevo`]);
}

export async function seedMenuTime(db: Db) {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.financial_ctx', 'on', false);
    TRUNCATE public.menu_item_stock_takes, public.menu_item_stock, public.daily_menu_entries, public.daily_menus,
             public.menu_item_dayparts, public.menu_dayparts,
             public.payment_allocations, public.payments, public.check_adjustments, public.domain_events,
             public.idempotency_keys, public.venue_features, public.staff_permissions,
             public.audit_log, public.order_ticket_events, public.order_items, public.orders,
             public.table_sessions, public.tables, public.menu_item_availability_log, public.menu_items,
             public.subcategories, public.categories, public.order_code_counters
      RESTART IDENTITY CASCADE;
    SELECT set_config('tirumi.financial_ctx', '', false);
    SELECT set_config('tirumi.venue', '', false);
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    UPDATE public.restaurant_settings SET ordering_enabled = true, online_card_enabled = false, pay_at_table_enabled = true;

    INSERT INTO auth.users(id, email) VALUES
      ('${MANAGER}', 'manager@one.example'), ('${WAITER}', 'waiter@one.example'),
      ('${OTHER_MANAGER}', 'manager@two.example'), ('${OTHER_WAITER}', 'waiter@two.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${MANAGER}', 'admin', '${VENUE}'), ('${WAITER}', 'staff', '${VENUE}'),
      ('${OTHER_MANAGER}', 'admin', '${OTHER_VENUE}'), ('${OTHER_WAITER}', 'staff', '${OTHER_VENUE}');

    INSERT INTO public.categories(id, name, sort_order, venue_id) VALUES
      ('aaaaaaaa-0000-0000-0000-000000000001', 'Food', 1, '${VENUE}'),
      ('aaaaaaaa-0000-0000-0000-000000000002', 'Food', 1, '${OTHER_VENUE}');
    INSERT INTO public.subcategories(id, category_id, name, sort_order, venue_id) VALUES
      ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Kitchen', 1, '${VENUE}'),
      ('bbbbbbbb-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', 'Kitchen', 1, '${OTHER_VENUE}');
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available, sort_order) VALUES
      ('${EGGS}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Turkish Eggs', 13.50, true, 1),
      ('${SOUP}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Lentil Soup', 7.00, true, 2),
      ('${BURGER}', 'bbbbbbbb-0000-0000-0000-000000000001', 'House Burger', 18.50, true, 3),
      ('${CAKE}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Lava Cake', 9.00, true, 4),
      ('${STEW}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Bosnian Pot', 12.00, true, 5),
      ('${OTHER_DISH}', 'bbbbbbbb-0000-0000-0000-000000000002', 'Pizza', 15.00, true, 1);
    INSERT INTO public.tables(id, table_number, venue_id) VALUES
      ('dddddddd-0000-0000-0000-000000000001', 7, '${VENUE}'), ('dddddddd-0000-0000-0000-000000000002', 8, '${VENUE}');
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name) VALUES
      ('${SESSION}', 'dddddddd-0000-0000-0000-000000000001', '${TOKEN}', true, 'Amina'),
      ('${SESSION_2}', 'dddddddd-0000-0000-0000-000000000002', '${TOKEN_2}', true, 'Emir');
    INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES
      ('${VENUE}', 'dayparts', true), ('${VENUE}', 'stock_86', true);
  `);
  await at(db, '2026-12-04 12:00'); // a Friday, lunchtime
}

/** Runs a call as someone (a user id, or null = a guest) and gives back the result or the error. */
export async function as<T = unknown>(db: Db, who: string | null, sql: string, params: unknown[] = []):
  Promise<{ data: T | null; error: { message: string; code?: string; detail?: string } | null }> {
  await actAs(db, who);
  try {
    const { rows } = await db.query<{ r: T }>(sql, params);
    return { data: rows[0]?.r ?? null, error: null };
  } catch (e) {
    const err = e as { message: string; code?: string; detail?: string };
    return { data: null, error: { message: err.message, code: err.code, detail: err.detail } };
  } finally {
    await actAs(db, null);
  }
}

/** A guest's order, through guest_place_order. */
export function order(db: Db, items: { menu_item_id: string; quantity?: number }[], session = SESSION, token = TOKEN) {
  return as<{ order_id: string }>(db, null,
    `SELECT public.guest_place_order($1, $2, 'Amina', 'cash', $3::jsonb, 0) AS r`,
    [session, token, JSON.stringify(items)]);
}

export async function events(db: Db, type: string) {
  const { rows } = await db.query<{ payload: Record<string, unknown>; idempotency_key: string | null; venue_id: string }>(
    `SELECT payload, idempotency_key, venue_id FROM public.domain_events WHERE type = $1 ORDER BY id`, [type]);
  return rows;
}

export async function audits(db: Db, action: string) {
  const { rows } = await db.query<{ entity_id: string; correlation_id: string | null; actor_user_id: string | null; venue_id: string; after_state: Record<string, unknown> | null }>(
    `SELECT entity_id, correlation_id, actor_user_id, venue_id, after_state FROM public.audit_log WHERE action = $1 ORDER BY created_at, id`, [action]);
  return rows;
}

export async function orderable(db: Db, id: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(`SELECT public.menu_item_orderable(mi) AS ok FROM public.menu_items mi WHERE id = $1`, [id]);
  return rows[0].ok;
}
