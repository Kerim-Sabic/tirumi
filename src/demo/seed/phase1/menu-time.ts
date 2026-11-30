/**
 * Demo seed for phase-1 workstream D (dayparts, daily menu, stock 86):
 * Casa Demo's rows (docs/architecture/phase1.md 2.12, 3D).
 *
 * Called by seedPhase1() on the first seed and on every keepAlive, before the
 * live floor is seated, so it is idempotent: fixed ids, ON CONFLICT DO
 * NOTHING, and a person's later change (a dish switched back on, a count
 * edited) is never undone by a later run.
 *
 *   - Features 'dayparts' and 'stock_86' on.
 *   - Dayparts Breakfast 07:00-11:30, Lunch 11:30-16:00, Dinner 16:00-23:00
 *     (English, Bosnian, Arabic). Most of the menu stays on all day.
 *     The live floor (../live.ts) seats tables at any hour and picks brunch
 *     dishes by the hour an order is backdated to, filtering only dishes
 *     that are switched off; a brunch dish limited to Breakfast would refuse
 *     its orders outside 07:00-11:30. So only the Burger Combo, which the live
 *     floor never orders (it orders the burger on its own), is limited: lunch
 *     and dinner. BREAKFAST_ONLY lists the brunch dishes to limit once the live
 *     floor skips what menu_item_orderable() refuses.
 *   - Today's published daily menu ("Dnevni meni"), three dishes, at their
 *     menu prices (an override would not be charged yet; see the migration).
 *   - Counts: Burger Combo 3 a day (low: 5), Mezze Breakfast for Two 20 a
 *     day (low: 3), Chocolate Lava Cake at 0 (sold out by stock).
 *   - stock_daily_reset() once per business day, as the job does where
 *     pg_cron runs.
 */
import type { SqlDb } from '../../backend/types';
import { RESTAURANT } from '../../brand';
import { ITEM } from '../menu';

const VENUE = RESTAURANT.dbId;

/** Fixed ids: the same rows on every run. */
export const DAYPART = {
  breakfast: 'da7a0000-0000-4000-8000-000000000001',
  lunch: 'da7a0000-0000-4000-8000-000000000002',
  dinner: 'da7a0000-0000-4000-8000-000000000003',
} as const;

const DAYPARTS = [
  { id: DAYPART.breakfast, name: 'Breakfast', name_bs: 'Doručak', name_ar: 'الفطور', starts_at: '07:00', ends_at: '11:30', priority: 3 },
  { id: DAYPART.lunch, name: 'Lunch', name_bs: 'Ručak', name_ar: 'الغداء', starts_at: '11:30', ends_at: '16:00', priority: 2 },
  { id: DAYPART.dinner, name: 'Dinner', name_bs: 'Večera', name_ar: 'العشاء', starts_at: '16:00', ends_at: '23:00', priority: 1 },
];

/** Brunch dishes for Breakfast only, held back until the live floor respects dayparts (see above). */
export const BREAKFAST_ONLY: string[] = [];

const LINKS: [item: string, daypart: string][] = [
  ...BREAKFAST_ONLY.map((item): [string, string] => [item, DAYPART.breakfast]),
  [ITEM.burgerCombo, DAYPART.lunch],
  [ITEM.burgerCombo, DAYPART.dinner],
];

/** Today's daily menu: soup, a main and a dessert. */
const DAILY_MENU = [ITEM.mushroomSoup, ITEM.pestoRisotto, ITEM.cremeBrulee];

const STOCK = [
  { menu_item_id: ITEM.burgerCombo, remaining: 3, reset_to: 3, reset_policy: 'daily', low_threshold: 5 },
  { menu_item_id: ITEM.mezzeForTwo, remaining: 20, reset_to: 20, reset_policy: 'daily', low_threshold: 3 },
  { menu_item_id: ITEM.lavaCake, remaining: 0, reset_to: null, reset_policy: 'none', low_threshold: 2 },
];

export async function seedMenuTime(db: SqlDb, _now: Date): Promise<void> {
  await db.query(
    `INSERT INTO public.venue_features(venue_id, feature, enabled)
     VALUES ($1::text::uuid, 'dayparts', true), ($1::text::uuid, 'stock_86', true)
     ON CONFLICT (venue_id, feature) DO NOTHING`, [VENUE]);

  await db.query(
    `INSERT INTO public.menu_dayparts(id, venue_id, name, name_bs, name_ar, starts_at, ends_at, priority)
     SELECT x.id, $1::text::uuid, x.name, x.name_bs, x.name_ar, x.starts_at, x.ends_at, x.priority
       FROM jsonb_to_recordset($2::text::jsonb) AS x(id uuid, name text, name_bs text, name_ar text, starts_at time, ends_at time, priority int)
     ON CONFLICT (id) DO NOTHING`, [VENUE, JSON.stringify(DAYPARTS)]);
  // Links only when the daypart was new: an admin's later edit is theirs.
  await db.query(
    `INSERT INTO public.menu_item_dayparts(menu_item_id, daypart_id, venue_id)
     SELECT x.item, x.daypart, $1::text::uuid
       FROM jsonb_to_recordset($2::text::jsonb) AS x(item uuid, daypart uuid)
      WHERE EXISTS (SELECT 1 FROM public.menu_items mi WHERE mi.id = x.item)
        AND NOT EXISTS (SELECT 1 FROM public.audit_log a WHERE a.entity_id = x.daypart AND a.action IN ('daypart.saved', 'daypart.deleted'))
        AND EXISTS (SELECT 1 FROM public.menu_dayparts d WHERE d.id = x.daypart)
     ON CONFLICT DO NOTHING`,
    [VENUE, JSON.stringify(LINKS.map(([item, daypart]) => ({ item, daypart })))]);

  // Today's daily menu, one per business day (its id made from the day).
  await db.query(
    `WITH m AS (
       INSERT INTO public.daily_menus(id, venue_id, day, title, title_bs, title_ar, note, note_bs, note_ar, published, published_at)
       VALUES (md5('casa-demo:daily-menu:' || public.business_day(public.menu_time_now()))::uuid, $1::text::uuid,
               public.business_day(public.menu_time_now()), 'Daily menu', 'Dnevni meni', 'قائمة اليوم',
               'Soup, main and dessert, served all day.',
               'Juha, glavno jelo i desert, služi se cijeli dan.',
               'شوربة وطبق رئيسي وحلوى، تُقدَّم طوال اليوم.', true, now())
       ON CONFLICT (venue_id, day) DO NOTHING
       RETURNING id)
     INSERT INTO public.daily_menu_entries(daily_menu_id, menu_item_id, venue_id, sort_order)
     SELECT m.id, x.item::uuid, $1::text::uuid, x.n::int
       FROM m, jsonb_array_elements_text($2::text::jsonb) WITH ORDINALITY AS x(item, n)
      WHERE EXISTS (SELECT 1 FROM public.menu_items mi WHERE mi.id = x.item::uuid)
     ON CONFLICT DO NOTHING`, [VENUE, JSON.stringify(DAILY_MENU)]);

  // Counts, set once; a count at 0 switches its dish off the way stock does.
  await db.exec(`SELECT set_config('tirumi.menu_time_ctx', 'on', false)`);
  try {
    await db.query(
      `WITH ins AS (
         INSERT INTO public.menu_item_stock(menu_item_id, venue_id, remaining, reset_to, reset_policy, low_threshold,
                                            closed_by_stock, count_period, last_reset_day, last_reset_at)
         SELECT x.menu_item_id, $1::text::uuid, x.remaining, x.reset_to, x.reset_policy, x.low_threshold,
                x.remaining = 0, 1, public.business_day(public.menu_time_now()), public.menu_time_now()
           FROM jsonb_to_recordset($2::text::jsonb) AS x(menu_item_id uuid, remaining int, reset_to int, reset_policy text, low_threshold int)
          WHERE EXISTS (SELECT 1 FROM public.menu_items mi WHERE mi.id = x.menu_item_id)
         ON CONFLICT (menu_item_id) DO NOTHING
         RETURNING menu_item_id, closed_by_stock)
       UPDATE public.menu_items mi SET is_available = false
         FROM ins WHERE ins.menu_item_id = mi.id AND ins.closed_by_stock AND mi.is_available`,
      [VENUE, JSON.stringify(STOCK)]);
  } finally {
    await db.exec(`SELECT set_config('tirumi.menu_time_ctx', '', false)`);
  }

  // A new business day starts new counts (where pg_cron runs, the tirumi-stock-reset job does this).
  await db.query(`SELECT public.stock_daily_reset()`);
}
