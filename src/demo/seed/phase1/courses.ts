/**
 * Demo seed for courses, hold and fire (i7/courses): Casa Demo serves in courses, and table 10 shows it.
 *
 *   - Feature 'courses' on, the default list (Drinks sent at once, Starters, Mains, Desserts), nothing fired by
 *     itself (a waiter taps "Fire mains"). The categories take their courses: Starters & Salads → Starters,
 *     Mains → Mains, Desserts → Desserts, coffee and cold drinks → Drinks; Brunch takes the default (Mains).
 *     Set once, when the switch is first written, so an admin's later change is theirs.
 *   - Table 10: two mushroom soups (cooking), a truffle risotto and a Casa burger (Mains, held: "Wait" on the
 *     kitchen screen, "Fire mains" on the waiter's phone and the till) and two lemonades (sent at once).
 *
 * Seeded last (after the other workstreams), so no other demo table changes: their lines were placed with the
 * switch off and have no course. Called on the first seed and on every keepAlive: while table 10 has an open
 * check, it does nothing.
 */
import { DemoBackend } from '../../backend/router';
import type { Identity, SqlDb } from '../../backend/types';
import { ACCOUNTS, RESTAURANT } from '../../brand';
import { CATEGORIES, ITEM } from '../menu';

/** The table with a held course. */
export const DEMO_COURSES_TABLE = 10;

const VENUE = RESTAURANT.dbId;
const WAITER: Identity = { role: 'authenticated', sub: ACCOUNTS.waiter.id, email: ACCOUNTS.waiter.email };
const KITCHEN: Identity = { role: 'authenticated', sub: ACCOUNTS.kitchen.id, email: ACCOUNTS.kitchen.email };
const HEADERS = { 'x-venue': RESTAURANT.slug };

/** Category (by its English name) → course of the default list. */
const CATEGORY_COURSE: Record<string, number> = {
  'Starters & Salads': 2, Mains: 3, Desserts: 4, 'Coffee & Tea': 1, 'Cold Drinks': 1,
};

export async function seedCourses(db: SqlDb, now: Date): Promise<void> {
  // A database without the courses migration has nothing to seed into.
  const ready = await db.query<{ ok: boolean }>(`SELECT to_regprocedure('public.staff_fire_course(uuid,text,smallint,text)') IS NOT NULL AS ok`);
  if (!ready.rows[0]?.ok) return;

  const fresh = await db.query<{ venue_id: string }>(
    `INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES ($1::text::uuid, 'courses', true)
     ON CONFLICT (venue_id, feature) DO NOTHING RETURNING venue_id`, [VENUE]);
  if (fresh.rows.length > 0) {
    for (const cat of CATEGORIES) {
      const course = CATEGORY_COURSE[cat.name];
      if (course) await db.query(`UPDATE public.categories SET course = $2::int WHERE id = $1::text::uuid AND course IS NULL`, [cat.id, course]);
    }
  }

  const table = await db.query<{ id: string; open: boolean }>(
    `SELECT t.id, EXISTS (SELECT 1 FROM public.table_sessions s WHERE s.table_id = t.id AND s.is_active) AS open
       FROM public.tables t WHERE t.venue_id = $1::text::uuid AND t.table_number = $2::int`,
    [VENUE, DEMO_COURSES_TABLE]);
  if (!table.rows[0] || table.rows[0].open) return;

  const backend = new DemoBackend(db);
  const stamp = now.getTime();
  const must = async <T>(name: string, args: Record<string, unknown>, who: Identity): Promise<T> => {
    const { data, error } = await backend.rpc<T>(name, args, who, HEADERS);
    if (error) throw new Error(`${name}: ${error.message}${error.details ? ` (${error.details})` : ''}`);
    return data as T;
  };

  try {
    const check = await must<{ check_id: string }>('staff_open_check', {
      _table_id: table.rows[0].id, _covers: 2, _idempotency_key: `demo-courses-open-${stamp}`,
    }, WAITER);
    const order = await must<{ order_id: string }>('staff_place_order', {
      _check_id: check.check_id, _idempotency_key: `demo-courses-round-${stamp}`, _guest_label: null,
      _items: [
        { menu_item_id: ITEM.mushroomSoup, quantity: 2 },
        { menu_item_id: ITEM.truffleRisotto, quantity: 1 },
        { menu_item_id: ITEM.casaBurger, quantity: 1 },
        { menu_item_id: ITEM.lemonMint, quantity: 2 },
      ],
    }, WAITER);
    // The kitchen and the bar have started the soups and the lemonades; the mains wait (the database keeps them pending).
    await must('staff_update_order_status', { _order_id: order.order_id, _status: 'preparing' }, KITCHEN);
  } catch (error) {
    // The demo opens without the coursed table rather than not at all.
    console.warn('[demo] could not seed the coursed table', error);
  }
}
