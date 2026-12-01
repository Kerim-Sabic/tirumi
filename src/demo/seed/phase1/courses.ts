/**
 * Demo seed for courses, hold and fire (i7/courses): Casa Demo serves in courses, and table 6 shows it.
 *
 *   - Feature 'courses' on, the default list (Drinks sent at once, Starters, Mains, Desserts), nothing fired by
 *     itself (a waiter taps "Fire mains"). The categories take their courses: Starters & Salads → Starters,
 *     Mains → Mains, Desserts → Desserts, coffee and cold drinks → Drinks; Brunch takes the default (Mains).
 *     Set once, when the switch is first written, so an admin's later change is theirs.
 *   - Table 11 (seated by the live floor, or opened here): a coursed round from the waiter, two mushroom soups
 *     and two lemonades (started), a truffle risotto and a Casa burger (Mains, held: "Wait" on the kitchen
 *     screen, "Fire mains" on the waiter's phone and the till, and on the guest's tab).
 *
 * Every other demo table is taken by the live floor or a test, so the coursed round goes on a table the live
 * floor already seats. Seeded last (after the other workstreams): every other line was placed with the switch off
 * and has no course. Called on the first seed and on every keepAlive: once the table's check has a course sent or
 * fired, it does nothing, so a demo where someone fired the mains is left as it is.
 */
import { DemoBackend } from '../../backend/router';
import type { Identity, SqlDb } from '../../backend/types';
import { ACCOUNTS, RESTAURANT } from '../../brand';
import { CATEGORIES, ITEM } from '../menu';

/** The table with a held course. */
export const DEMO_COURSES_TABLE = 11;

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

  const table = await db.query<{ id: string; check_id: string | null; coursed: boolean }>(
    `SELECT t.id, s.id AS check_id,
            EXISTS (SELECT 1 FROM public.course_fires f WHERE f.check_id = s.id) AS coursed
       FROM public.tables t
       LEFT JOIN public.table_sessions s ON s.table_id = t.id AND s.is_active
      WHERE t.venue_id = $1::text::uuid AND t.table_number = $2::int
      ORDER BY s.opened_at DESC NULLS LAST LIMIT 1`,
    [VENUE, DEMO_COURSES_TABLE]);
  const row = table.rows[0];
  if (!row || row.coursed) return;

  const backend = new DemoBackend(db);
  const stamp = now.getTime();
  const must = async <T>(name: string, args: Record<string, unknown>, who: Identity): Promise<T> => {
    const { data, error } = await backend.rpc<T>(name, args, who, HEADERS);
    if (error) throw new Error(`${name}: ${error.message}${error.details ? ` (${error.details})` : ''}`);
    return data as T;
  };

  try {
    const checkId = row.check_id ?? (await must<{ check_id: string }>('staff_open_check', {
      _table_id: row.id, _covers: 2, _idempotency_key: `demo-courses-open-${stamp}`,
    }, WAITER)).check_id;
    const order = await must<{ order_id: string }>('staff_place_order', {
      _check_id: checkId, _idempotency_key: `demo-courses-round-${stamp}`, _guest_label: null,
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

/**
 * Fire every held course of a table, as its waiter would have while the meal went on: the live floor seats tables
 * that are already cooking, served or paid, and their later courses went to the kitchen long ago. A table that has
 * just ordered keeps its holds. Nothing when courses are off or the migration is missing.
 */
export async function fireHeldCourses(backend: DemoBackend, checkId: string): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    const { data, error } = await backend.rpc<{ fired: boolean }>('staff_fire_course', {
      _check_id: checkId, _idempotency_key: `demo-fire-${checkId}-${i}-${Date.now()}`, _course: null, _source: 'waiter',
    }, WAITER, HEADERS);
    if (error || !data?.fired) return;
  }
}
