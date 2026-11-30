/**
 * @vitest-environment node
 *
 * Casa Demo's workstream-D rows (src/demo/seed/phase1/menu-time.ts): the
 * three dayparts in three languages, today's published daily menu, the
 * counts (one low, one sold out by stock), and a second run that changes
 * nothing a person changed in between.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RESTAURANT } from '../../src/demo/brand';
import { ITEM } from '../../src/demo/seed/menu';
import { DAYPART, seedMenuTime } from '../../src/demo/seed/phase1/menu-time';
import { createDemoSchema } from '../../src/demo/testing/node-database';

let db: PGlite;

beforeAll(async () => {
  db = await createDemoSchema();
  // The dishes the seed names, in a menu of their own (the full demo seed is src/demo/backend's test).
  await db.query(`INSERT INTO public.categories(id, name, sort_order, venue_id) VALUES ('ca7e0000-0000-4000-8000-0000000000aa', 'Menu', 1, $1)`, [RESTAURANT.dbId]);
  await db.query(`INSERT INTO public.subcategories(id, category_id, name, sort_order, venue_id) VALUES ('c5b00000-0000-4000-8000-0000000000aa', 'ca7e0000-0000-4000-8000-0000000000aa', 'All', 1, $1)`, [RESTAURANT.dbId]);
  for (const [name, id] of Object.entries(ITEM)) {
    await db.query(`INSERT INTO public.menu_items(id, subcategory_id, name, price, venue_id) VALUES ($1, 'c5b00000-0000-4000-8000-0000000000aa', $2, 10, $3)`, [id, name, RESTAURANT.dbId]);
  }
  await seedMenuTime(db, new Date());
}, 240_000);
afterAll(async () => { await db?.close(); });

describe('Casa Demo, workstream D', () => {
  it('has Breakfast, Lunch and Dinner in English, Bosnian and Arabic, and the features on', async () => {
    const { rows } = await db.query(`SELECT name, name_bs, name_ar, starts_at::text AS s, ends_at::text AS e FROM public.menu_dayparts ORDER BY starts_at`);
    expect(rows).toEqual([
      { name: 'Breakfast', name_bs: 'Doručak', name_ar: 'الفطور', s: '07:00:00', e: '11:30:00' },
      { name: 'Lunch', name_bs: 'Ručak', name_ar: 'الغداء', s: '11:30:00', e: '16:00:00' },
      { name: 'Dinner', name_bs: 'Večera', name_ar: 'العشاء', s: '16:00:00', e: '23:00:00' },
    ]);
    const { rows: links } = await db.query<{ menu_item_id: string; daypart_id: string }>(`SELECT menu_item_id, daypart_id FROM public.menu_item_dayparts`);
    // Breakfast only for the egg dishes; the Burger Combo on Lunch and Dinner.
    const expected = [
      `${ITEM.turkishEggs}|${DAYPART.breakfast}`, `${ITEM.shakshuka}|${DAYPART.breakfast}`, `${ITEM.benedict}|${DAYPART.breakfast}`,
      `${ITEM.burgerCombo}|${DAYPART.lunch}`, `${ITEM.burgerCombo}|${DAYPART.dinner}`,
    ];
    expect(links.map((l) => `${l.menu_item_id}|${l.daypart_id}`).sort()).toEqual(expected.sort());
    const { rows: flags } = await db.query(`SELECT feature FROM public.venue_features WHERE venue_id = $1 AND enabled ORDER BY 1`, [RESTAURANT.dbId]);
    expect(flags).toEqual([{ feature: 'dayparts' }, { feature: 'stock_86' }]);
  });

  it('publishes today\'s daily menu with three dishes', async () => {
    const { rows } = await db.query<{ r: { title_bs: string; note: string; note_bs: string; note_ar: string; published: boolean; entries: { menu_item_id: string }[] } }>(
      `SELECT public.public_get_daily_menu($1) AS r`, [RESTAURANT.dbId]);
    expect(rows[0].r.title_bs).toBe('Dnevni meni');
    expect(rows[0].r.note_bs).toBe('Juha, glavno jelo i desert, služi se cijeli dan.');
    expect(rows[0].r.note_ar).toBe('شوربة وطبق رئيسي وحلوى، تُقدَّم طوال اليوم.');
    expect(rows[0].r.entries.map((e) => e.menu_item_id)).toEqual([ITEM.mushroomSoup, ITEM.pestoRisotto, ITEM.cremeBrulee]);
  });

  it('counts three dishes: one low, one sold out by stock', async () => {
    const { rows } = await db.query<{ id: string; remaining: number; low: boolean; ok: boolean; is_available: boolean }>(
      `SELECT s.menu_item_id AS id, s.remaining, s.remaining <= s.low_threshold AS low, public.menu_item_orderable(mi) AS ok, mi.is_available
         FROM public.menu_item_stock s JOIN public.menu_items mi ON mi.id = s.menu_item_id ORDER BY s.remaining`);
    expect(rows).toEqual([
      { id: ITEM.lavaCake, remaining: 0, low: true, ok: false, is_available: false },
      { id: ITEM.burgerCombo, remaining: 3, low: true, ok: expect.any(Boolean), is_available: true },
      { id: ITEM.mezzeForTwo, remaining: 20, low: false, ok: true, is_available: true },
    ]);
  });

  it('runs again without changing what a person changed', async () => {
    await db.exec(`UPDATE public.menu_items SET is_available = true WHERE id = '${ITEM.lavaCake}'`);
    await db.exec(`UPDATE public.menu_item_stock SET remaining = 7 WHERE menu_item_id = '${ITEM.lavaCake}'`);
    await seedMenuTime(db, new Date());
    const { rows } = await db.query(`SELECT remaining, (SELECT is_available FROM public.menu_items WHERE id = $1) AS on FROM public.menu_item_stock WHERE menu_item_id = $1`, [ITEM.lavaCake]);
    expect(rows).toEqual([{ remaining: 7, on: true }]);
    const { rows: counts } = await db.query(`SELECT (SELECT count(*)::int FROM public.menu_dayparts) AS d, (SELECT count(*)::int FROM public.daily_menus) AS m, (SELECT count(*)::int FROM public.daily_menu_entries) AS e`);
    expect(counts).toEqual([{ d: 3, m: 1, e: 3 }]);
  });
});
