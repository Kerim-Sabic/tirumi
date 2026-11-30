/**
 * @vitest-environment node
 *
 * Casa Demo's inventory (src/demo/seed/phase1/inventory.ts): thirty ingredients in three places, recipes for the
 * coffees (with milk options), drinks, burgers and two mains, three posted deliveries dated over the last weeks, a
 * count of the bar with small differences, computed food costs that menu engineering uses, and a second run that
 * changes nothing. The demo's live floor then takes ingredients out of stock like any order.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDemo } from '../../src/demo/seed';
import { ITEM } from '../../src/demo/seed/menu';
import { DEMO_INGREDIENT_IDS, DEMO_OPTION_IDS, seedInventory } from '../../src/demo/seed/phase1/inventory';
import { createDemoSchema } from '../../src/demo/testing/node-database';

const DAY = '2026-12-04';
let db: PGlite;

const n = async (sql: string, params: unknown[] = []) => (await db.query<{ n: number }>(sql, params)).rows[0].n;

beforeAll(async () => {
  db = await createDemoSchema();
  await db.exec(`SELECT set_config('tirumi.now', '${DAY} 20:00 Europe/Sarajevo', false)`);
  await seedDemo(db, new Date(`${DAY}T20:00:00+01:00`));
}, 300_000);
afterAll(async () => { await db?.close(); });

describe('Casa Demo, inventory', () => {
  it('has three places, two suppliers and thirty ingredients with their cost, place and low level', async () => {
    expect((await db.query<{ name: string }>(`SELECT name FROM public.inventory_locations ORDER BY sort_order`)).rows.map((r) => r.name)).toEqual(['Bar', 'Kitchen', 'Store room']);
    expect(await n(`SELECT count(*)::int AS n FROM public.inventory_suppliers`)).toBe(2);
    expect(await n(`SELECT count(*)::int AS n FROM public.ingredients`)).toBe(30);
    expect(await n(`SELECT count(*)::int AS n FROM public.ingredients WHERE location_id IS NULL OR supplier_id IS NULL OR low_threshold_base IS NULL`)).toBe(0);
    const { rows } = await db.query<{ unit: string; cost: string }>(`SELECT unit, (avg_cost_base * public.inv_unit_factor(unit))::numeric(12,2)::text AS cost FROM public.ingredients WHERE id = $1`, [DEMO_INGREDIENT_IDS.coffee]);
    // The coffee price moved with the third delivery: 10 kg at 32.00, then 8 kg at 33.50 (less the count's 0.15 kg, which leaves the average alone).
    expect(rows[0].unit).toBe('kg');
    expect(Number(rows[0].cost)).toBeGreaterThan(3200);
    expect(Number(rows[0].cost)).toBeLessThan(3350);
  });

  it('has recipes for the coffees, drinks, burgers, fries and two mains, and lines for the options', async () => {
    expect(await n(`SELECT count(DISTINCT menu_item_id)::int AS n FROM public.recipe_lines WHERE menu_item_id IS NOT NULL`)).toBe(16);
    const options = (await db.query<{ option_id: string; replaces: string | null }>(`SELECT option_id, replaces_ingredient_id AS replaces FROM public.recipe_lines WHERE option_id IS NOT NULL`)).rows;
    expect(options).toHaveLength(8);
    const oat = options.find((o) => o.option_id === DEMO_OPTION_IDS.oat);
    expect(oat?.replaces).toBe(DEMO_INGREDIENT_IDS.cow);
    expect(options.find((o) => o.option_id === DEMO_OPTION_IDS.extraShot)?.replaces).toBeNull();
    // The names the ids stand for have not drifted from the modifiers seed.
    const names = (await db.query<{ id: string; name: string }>(`SELECT id, name FROM public.modifier_options WHERE id = ANY($1::uuid[])`, [Object.values(DEMO_OPTION_IDS)])).rows;
    expect(Object.fromEntries(names.map((r) => [r.id, r.name]))).toEqual({
      [DEMO_OPTION_IDS.oat]: 'Oat milk', [DEMO_OPTION_IDS.almond]: 'Almond milk', [DEMO_OPTION_IDS.lactoseFree]: 'Lactose-free milk',
      [DEMO_OPTION_IDS.extraShot]: 'Extra shot', [DEMO_OPTION_IDS.vanilla]: 'Vanilla syrup', [DEMO_OPTION_IDS.extraCheese]: 'Extra cheese',
      [DEMO_OPTION_IDS.friedEgg]: 'Fried egg', [DEMO_OPTION_IDS.extraPatty]: 'Extra patty',
    });
  });

  it('gives those dishes a computed food cost that menu engineering treats as a real one', async () => {
    const { rows } = await db.query<{ id: string; food_cost: string; src: string }>(
      `SELECT id, food_cost::text, food_cost_source AS src FROM public.menu_items WHERE id = ANY($1::uuid[])`, [[ITEM.casaBurger, ITEM.cappuccino, ITEM.fettuccine, ITEM.cola]]);
    expect(rows).toHaveLength(4);
    for (const r of rows) {
      expect(r.src).toBe('recipe');
      expect(Number(r.food_cost)).toBeGreaterThan(0);
    }
    const burger = rows.find((r) => r.id === ITEM.casaBurger)!;
    // beef 150 g + bun + cheddar 20 g + lettuce (20 % waste) + tomato (10 % waste): about 3.5 KM, a fifth of the price without VAT
    expect(Number(burger.food_cost)).toBeGreaterThan(3);
    expect(Number(burger.food_cost)).toBeLessThan(4.5);
    expect(await n(`SELECT count(*)::int AS n FROM public.menu_items WHERE food_cost_source = 'recipe'`)).toBe(16);
    await db.query(`SELECT set_config('tirumi.venue', 'a5000000-0000-4000-8000-000000000001', false)`);
    const margins = await db.query<{ item_id: string; cost_estimated: boolean }>(`SELECT item_id, cost_estimated FROM public.menu_unit_margins() WHERE item_id = ANY($1::uuid[])`, [[ITEM.casaBurger, ITEM.cappuccino]]);
    expect(margins.rows.map((m) => m.cost_estimated)).toEqual([false, false]);
  });

  it('has three posted deliveries dated back over the weeks, with their stock card rows', async () => {
    const { rows } = await db.query<{ document_number: string; status: string; days: number; posted_day: string; document_date: string }>(
      `SELECT document_number, status, (date '${DAY}' - document_date)::int AS days, posted_at::date::text AS posted_day, document_date::text FROM public.goods_receipts ORDER BY document_date`);
    expect(rows.map((r) => [r.document_number, r.status])).toEqual([['KP-2418', 'posted'], ['ST-7731', 'posted'], ['KP-2455', 'posted']]);
    expect(rows.map((r) => r.days)).toEqual([24, 11, 3]);
    // Dated to the day on the document, not to the moment the demo was seeded.
    expect(rows.every((r) => r.posted_day === r.document_date)).toBe(true);
    const cards = await db.query<{ n: number; days: number }>(`SELECT count(*)::int AS n, count(DISTINCT created_at::date)::int AS days FROM public.stock_movements WHERE kind = 'goods_in'`);
    expect(cards.rows[0].n).toBeGreaterThan(30);
    expect(cards.rows[0].days).toBe(3);
    const audit = await db.query<{ days: number }>(`SELECT count(DISTINCT created_at::date)::int AS days FROM public.audit_log WHERE action = 'goods_in.posted'`);
    expect(audit.rows[0].days).toBe(3);
  });

  it('has one count of the bar with small differences, valued at the average cost', async () => {
    const { rows } = await db.query<{ name: string; status: string; lines_counted: number; shortage_minor: string; surplus_minor: string }>(
      `SELECT name, status, lines_counted, shortage_minor::text, surplus_minor::text FROM public.stock_counts`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'Bar count', status: 'posted', lines_counted: 13 });
    expect(Number(rows[0].shortage_minor)).toBeGreaterThan(0);
    expect(Number(rows[0].shortage_minor)).toBeLessThan(5000);            // small: under 50 KM
    expect(Number(rows[0].surplus_minor)).toBeGreaterThan(0);
    const differing = await n(`SELECT count(*)::int AS n FROM public.stock_count_lines WHERE difference_base <> 0`);
    expect(differing).toBe(7);
  });

  it('shows something real on the reports', async () => {
    await db.query(`SELECT set_config('request.jwt.claim.sub', 'de300000-0000-4000-8000-000000000004', false), set_config('tirumi.venue', 'a5000000-0000-4000-8000-000000000001', false)`);
    try {
      const o = (await db.query<{ r: { ingredients: number; stock_value_minor: number; last_count: { lines_counted: number } | null; low_count: number } }>(`SELECT public.admin_inventory_overview() AS r`)).rows[0].r;
      expect(o.ingredients).toBe(30);
      expect(o.stock_value_minor).toBeGreaterThan(100_000);                  // well over 1,000 KM on the shelves
      expect(o.last_count?.lines_counted).toBe(13);
      const food = (await db.query<{ r: { coverage: { with_recipe: number }; categories: { category: string; cost_pct: number | null }[] } }>(`SELECT public.admin_food_cost_report(28) AS r`)).rows[0].r;
      expect(food.coverage.with_recipe).toBe(16);
      expect(food.categories.some((c) => c.cost_pct !== null)).toBe(true);
    } finally {
      await db.query(`SELECT set_config('request.jwt.claim.sub', '', false), set_config('tirumi.venue', '', false)`);
    }
  });

  it('is idempotent: a second run changes nothing, and what the demo\'s orders took stays taken', async () => {
    const before = {
      ingredients: await n(`SELECT count(*)::int AS n FROM public.ingredients`),
      lines: await n(`SELECT count(*)::int AS n FROM public.recipe_lines`),
      receipts: await n(`SELECT count(*)::int AS n FROM public.goods_receipts`),
      counts: await n(`SELECT count(*)::int AS n FROM public.stock_counts`),
      movements: await n(`SELECT count(*)::int AS n FROM public.stock_movements WHERE kind <> 'sale'`),
      onHand: (await db.query<{ on_hand_base: string }>(`SELECT sum(on_hand_base)::text AS on_hand_base FROM public.ingredients`)).rows[0].on_hand_base,
    };
    await seedInventory(db, new Date(`${DAY}T20:05:00+01:00`));
    expect({
      ingredients: await n(`SELECT count(*)::int AS n FROM public.ingredients`),
      lines: await n(`SELECT count(*)::int AS n FROM public.recipe_lines`),
      receipts: await n(`SELECT count(*)::int AS n FROM public.goods_receipts`),
      counts: await n(`SELECT count(*)::int AS n FROM public.stock_counts`),
      movements: await n(`SELECT count(*)::int AS n FROM public.stock_movements WHERE kind <> 'sale'`),
      onHand: (await db.query<{ on_hand_base: string }>(`SELECT sum(on_hand_base)::text AS on_hand_base FROM public.ingredients`)).rows[0].on_hand_base,
    }).toEqual(before);
  });

  it('takes ingredients out of stock for the demo\'s own orders', async () => {
    // The live floor seated tables with burgers, drinks and coffees after the deliveries: some stock card rows are sales.
    const sales = await n(`SELECT count(*)::int AS n FROM public.stock_movements WHERE kind = 'sale'`);
    expect(sales).toBeGreaterThan(0);
    expect(await n(`SELECT count(*)::int AS n FROM public.ingredient_takes`)).toBeGreaterThan(0);
  });
});
