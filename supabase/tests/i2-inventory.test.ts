/**
 * @vitest-environment node
 *
 * Inventory (supabase/migrations/20261218*): ingredients and units, recipes with options and the food cost
 * they give a dish, goods in (primka) and its storno, use at sale and its give-back (the rule of workstream D:
 * only what the kitchen had not started), the off-by-default "sold out when an ingredient runs out", counts
 * (popis), write-offs, reports and the accountant's export.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';
import {
  BURGER, CAKE, EGGS, MANAGER, OTHER_DISH, OTHER_MANAGER, OTHER_VENUE, SESSION, SOUP, STEW, TOKEN, VENUE, WAITER, as, audits, events, key, orderable, seedMenuTime, type Db,
} from './d-harness';

let db: Db;

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await seedMenuTime(db);
  await db.exec(`
    TRUNCATE public.stock_movements, public.ingredients, public.inventory_suppliers, public.inventory_locations,
             public.inventory_settings, public.modifier_groups, public.stock_write_offs, public.goods_receipts, public.stock_counts RESTART IDENTITY CASCADE;
    SELECT set_config('request.headers', '', false);`);
});

// ------------------------------------------------------------------ helpers

interface Ing { id: string; name: string; unit: string; on_hand_base: string; avg_cost_base: string; low_threshold_base: string | null;
  supplier_id: string | null; location_id: string | null; is_active: boolean; count_period: number; replayed?: boolean }

const saveIngredient = (who: string | null, ingredient: Record<string, unknown>, k = key()) =>
  as<Ing>(db, who, `SELECT public.admin_save_ingredient($1::jsonb, $2) AS r`, [JSON.stringify(ingredient), k]);
const saveLocation = (who: string | null, location: Record<string, unknown>, k = key()) =>
  as<{ id: string; name: string; replayed?: boolean }>(db, who, `SELECT public.admin_save_inventory_location($1::jsonb, $2) AS r`, [JSON.stringify(location), k]);
const saveSupplier = (who: string | null, supplier: Record<string, unknown>, k = key()) =>
  as<{ id: string; name: string; replayed?: boolean }>(db, who, `SELECT public.admin_save_supplier($1::jsonb, $2) AS r`, [JSON.stringify(supplier), k]);

const ingredient = async (id: string) =>
  (await db.query<{ on_hand: string; cost: string; period: number }>(
    `SELECT on_hand_base::text AS on_hand, avg_cost_base::text AS cost, count_period AS period FROM public.ingredients WHERE id = $1`, [id])).rows[0];
const num = (v: string | number | null | undefined) => Number(v);

/** A new ingredient the admin has typed in, returned with its id. */
async function newIngredient(name: string, unit: string, costMinor: number, extra: Record<string, unknown> = {}) {
  const r = await saveIngredient(MANAGER, { name, unit, cost_minor: costMinor, ...extra });
  expect(r.error, name).toBeNull();
  return r.data!.id;
}

// ================================================================ slice 1

describe('ingredients, units, locations, suppliers', () => {
  it('converts units: a cost per kg is kept per gram, a threshold per kg per gram', async () => {
    const r = await saveIngredient(MANAGER, { name: 'Coffee beans', unit: 'kg', cost_minor: 2800, low_threshold: 2 });
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ name: 'Coffee beans', unit: 'kg', is_active: true });
    expect(num(r.data!.avg_cost_base)).toBeCloseTo(2.8, 6);          // 28.00 KM a kg = 2.8 minor a gram
    expect(num(r.data!.low_threshold_base)).toBe(2000);
    expect(num(r.data!.on_hand_base)).toBe(0);
    const litre = await saveIngredient(MANAGER, { name: 'Oat milk', unit: 'l', cost_minor: 330 });
    expect(num(litre.data!.avg_cost_base)).toBeCloseTo(0.33, 6);
    const piece = await saveIngredient(MANAGER, { name: 'Cola 0.25', unit: 'piece', cost_minor: 85 });
    expect(num(piece.data!.avg_cost_base)).toBe(85);
    const f = async (sql: string) => (await db.query<{ v: string | null }>(sql)).rows[0].v;
    expect(await f(`SELECT public.inv_to_base(0.15, 'l', 'ml')::text AS v`)).toBe('150.00');
    expect(await f(`SELECT public.inv_to_base(7, 'g', 'kg')::text AS v`)).toBe('7');
    expect(await f(`SELECT public.inv_to_base(2, 'kg', 'g')::text AS v`)).toBe('2000');
    expect(await f(`SELECT public.inv_unit_base('l') AS v`)).toBe('ml');
    expect(await f(`SELECT public.inv_unit_factor('cup')::text AS v`)).toBeNull();
    await expect(db.query(`SELECT public.inv_to_base(1, 'kg', 'ml')`)).rejects.toThrow(/Cannot use kg for an ingredient counted in ml/);
    await expect(db.query(`SELECT public.inv_to_base(1, 'cup', 'ml')`)).rejects.toThrow(/Unknown unit/);
  });

  it('audits, replays, and refuses a conflicting replay', async () => {
    const k = key();
    const first = await saveIngredient(MANAGER, { name: 'Sugar', unit: 'kg', cost_minor: 190 }, k);
    expect(first.error).toBeNull();
    const audit = await audits(db, 'ingredient.saved');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: first.data!.id, correlation_id: k, actor_user_id: MANAGER, venue_id: VENUE });
    expect(audit[0].after_state).toMatchObject({ name: 'Sugar', unit: 'kg' });

    const again = await saveIngredient(MANAGER, { name: 'Sugar', unit: 'kg', cost_minor: 190 }, k);
    expect(again.data).toMatchObject({ id: first.data!.id, replayed: true });
    expect((await saveIngredient(MANAGER, { name: 'Sugar', unit: 'kg', cost_minor: 200 }, k)).error?.message).toBe('idempotency_conflict');
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.ingredients`)).rows[0].n).toBe(1);
    expect(await audits(db, 'ingredient.saved')).toHaveLength(1);
  });

  it('is for the restaurant\'s managers only: waiter, guest and the other restaurant\'s manager are refused', async () => {
    expect((await saveIngredient(WAITER, { name: 'Milk', unit: 'l' })).error?.message).toMatch(/Only a manager of this restaurant/);
    expect((await saveIngredient(null, { name: 'Milk', unit: 'l' })).error?.message).toMatch(/Sign in first/);
    const id = await newIngredient('Milk', 'l', 190);
    // The other restaurant's manager cannot reach this restaurant's ingredient, naming it or not.
    expect((await saveIngredient(OTHER_MANAGER, { id, name: 'Milk', unit: 'l', cost_minor: 1 })).error?.message).toMatch(/Ingredient not found/);
    await db.query(`SELECT set_config('request.headers', $1, false)`, [JSON.stringify({ 'x-venue': VENUE })]);
    expect((await saveIngredient(OTHER_MANAGER, { id, name: 'Milk', unit: 'l', cost_minor: 1 })).error?.message).toMatch(/Ingredient not found/);
    expect(num((await ingredient(id)).cost)).toBeCloseTo(0.19, 6);

    for (const sql of [
      `SELECT public.admin_save_ingredient('{"name":"x","unit":"g"}'::jsonb, 'anon-key-0001')`,
      `SELECT public.admin_save_supplier('{"name":"x"}'::jsonb, 'anon-key-0002')`,
      `SELECT public.admin_save_inventory_location('{"name":"x"}'::jsonb, 'anon-key-0003')`,
      `SELECT public.inv_move('${id}', 'sale', -1, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`,
    ]) {
      await db.exec('SET ROLE anon');
      try { await expect(db.query(sql)).rejects.toThrow(/permission denied/); } finally { await db.exec('RESET ROLE'); }
    }
    await db.exec('SET ROLE authenticated');
    try {
      await expect(db.query(`SELECT public.inv_move('${id}', 'sale', -1, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
  });

  it('is read by this restaurant\'s manager alone (purchase prices are the owner\'s business)', async () => {
    const id = await newIngredient('Flour', 'kg', 150);
    const read = async (who: string | null, headerVenue: string | null = null) => {
      await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [who ?? '']);
      await db.query(`SELECT set_config('request.headers', $1, false)`, [headerVenue ? JSON.stringify({ 'x-venue': headerVenue }) : '']);
      await db.exec('SET ROLE authenticated');
      try { return (await db.query<{ id: string }>(`SELECT id FROM public.ingredients`)).rows.map((r) => r.id); }
      finally { await db.exec('RESET ROLE'); await db.query(`SELECT set_config('request.jwt.claim.sub', '', false)`); }
    };
    expect(await read(MANAGER)).toEqual([id]);
    expect(await read(WAITER)).toEqual([]);
    expect(await read(OTHER_MANAGER)).toEqual([]);
    expect(await read(OTHER_MANAGER, VENUE)).toEqual([]);
    await db.exec('SET ROLE anon');
    try { await expect(db.query(`SELECT * FROM public.ingredients`)).rejects.toThrow(/permission denied/); } finally { await db.exec('RESET ROLE'); }
    await db.exec('SET ROLE authenticated');
    try {
      await expect(db.query(`UPDATE public.ingredients SET on_hand_base = 5`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`INSERT INTO public.ingredients(name, unit) VALUES ('x', 'g')`)).rejects.toThrow(/permission denied/);
    } finally { await db.exec('RESET ROLE'); }
  });

  it('keeps one list of locations and suppliers per restaurant, with names that are not repeated', async () => {
    const bar = await saveLocation(MANAGER, { name: 'Bar' });
    expect(bar.error).toBeNull();
    expect((await saveLocation(MANAGER, { name: ' bar ' })).error?.message).toMatch(/already a location called/);
    expect((await saveLocation(MANAGER, { name: '' })).error?.message).toMatch(/needs a name/);
    expect((await saveLocation(OTHER_MANAGER, { name: 'Bar' })).error).toBeNull();           // another restaurant's own list
    expect((await saveLocation(WAITER, { name: 'Cellar' })).error?.message).toMatch(/Only a manager/);
    const renamed = await saveLocation(MANAGER, { id: bar.data!.id, name: 'Main bar', sort_order: 3 });
    expect(renamed.data).toMatchObject({ name: 'Main bar' });
    expect((await saveLocation(OTHER_MANAGER, { id: bar.data!.id, name: 'Mine now' })).error?.message).toMatch(/Location not found/);

    const supplier = await saveSupplier(MANAGER, { name: 'Bosnia Coffee d.o.o.', contact: '+387 33 000 000' });
    expect(supplier.error).toBeNull();
    expect((await saveSupplier(MANAGER, { name: 'bosnia coffee d.o.o.' })).error?.message).toMatch(/already a supplier called/);
    expect((await audits(db, 'supplier.saved'))).toHaveLength(1);
    expect((await audits(db, 'location.saved'))).toHaveLength(3);
    const k = key();
    const a = await saveSupplier(MANAGER, { name: 'Pekara Sarajevo' }, k);
    expect((await saveSupplier(MANAGER, { name: 'Pekara Sarajevo' }, k)).data).toMatchObject({ id: a.data!.id, replayed: true });
    expect((await saveSupplier(MANAGER, { name: 'Other name' }, k)).error?.message).toBe('idempotency_conflict');
  });

  it('puts an ingredient in a location of its own restaurant only', async () => {
    const bar = await saveLocation(MANAGER, { name: 'Bar' });
    const theirs = await saveLocation(OTHER_MANAGER, { name: 'Their bar' });
    const ok = await saveIngredient(MANAGER, { name: 'Lemons', unit: 'kg', location_id: bar.data!.id });
    expect(ok.data).toMatchObject({ location_id: bar.data!.id });
    expect((await saveIngredient(MANAGER, { name: 'Limes', unit: 'kg', location_id: theirs.data!.id })).error?.message).toMatch(/Not available at this restaurant/);
  });

  it('refuses a unit of another kind once there is stock, lets g become kg, and does not repeat names', async () => {
    const id = await newIngredient('Rice', 'kg', 300);
    expect((await saveIngredient(MANAGER, { name: 'rice', unit: 'g' })).error?.message).toMatch(/already an ingredient called/);
    expect((await saveIngredient(MANAGER, { name: 'Salt', unit: 'cup' })).error?.message).toMatch(/Pick a unit/);
    expect((await saveIngredient(MANAGER, { name: '', unit: 'g' })).error?.message).toMatch(/needs a name/);
    expect((await saveIngredient(MANAGER, { name: 'Pepper', unit: 'g', cost_minor: -1 })).error?.message).toMatch(/below zero/);
    // Inside the kind: stock stays where it is, the cost per base unit stays unless a new one is typed.
    await db.query(`SELECT public.inv_move($1, 'count', 5000, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`, [id]);
    const g = await saveIngredient(MANAGER, { id, name: 'Rice', unit: 'g' });
    expect(g.error).toBeNull();
    expect(num((await ingredient(id)).on_hand)).toBe(5000);
    expect(num((await ingredient(id)).cost)).toBeCloseTo(0.3, 6);
    // Another kind: refused while it holds stock.
    expect((await saveIngredient(MANAGER, { id, name: 'Rice', unit: 'l' })).error?.message).toMatch(/cannot be counted in l now/);
    // Archiving an ingredient out of any recipe is fine, and it can come back.
    expect((await saveIngredient(MANAGER, { id, name: 'Rice', unit: 'g', is_active: false })).data).toMatchObject({ is_active: false });
    expect((await saveIngredient(MANAGER, { id, name: 'Rice', unit: 'g', is_active: true })).data).toMatchObject({ is_active: true });
  });

  it('moves stock only through inv_move, with a stock card row and the balance after; the card is append only', async () => {
    const id = await newIngredient('Butter', 'kg', 1100);
    await db.query(`SELECT public.inv_move($1, 'goods_in', 2500, 1.1, 'goods_receipt', gen_random_uuid(), NULL, NULL, NULL, NULL)`, [id]);
    await db.query(`SELECT public.inv_move($1, 'write_off', -300, NULL, NULL, NULL, NULL, 'spoilage', 'Left out overnight', 'Marko')`, [id]);
    const { rows } = await db.query<{ kind: string; q: string; value: string; balance: string; reason_code: string | null; person_label: string | null }>(
      `SELECT kind, quantity_base::text AS q, value_minor::text AS value, balance_base::text AS balance, reason_code, person_label
         FROM public.stock_movements WHERE ingredient_id = $1 ORDER BY id`, [id]);
    expect(rows).toEqual([
      { kind: 'goods_in', q: '2500.0000', value: '2750', balance: '2500.0000', reason_code: null, person_label: null },
      { kind: 'write_off', q: '-300.0000', value: '-330', balance: '2200.0000', reason_code: 'spoilage', person_label: 'Marko' },
    ]);
    await expect(db.query(`UPDATE public.stock_movements SET quantity_base = 1`)).rejects.toThrow(/cannot be changed/);
    await expect(db.query(`SELECT public.inv_move(gen_random_uuid(), 'sale', -1, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`)).rejects.toThrow(/Ingredient not found/);
  });
});


// ================================================================ slice 2

interface RecipeLine { ingredient_id: string; quantity: number; unit: string; waste_pct?: number; replaces_ingredient_id?: string }
interface Recipe { menu_item_id: string; portions: string; food_cost: string | null; food_cost_source: string; cost_minor: number | null;
  lines: { ingredient_id: string; quantity: string; unit: string; waste_pct: string }[]; replayed?: boolean }

const saveRecipe = (who: string | null, dishId: string, lines: RecipeLine[], extra: Record<string, unknown> = {}, k = key()) =>
  as<Recipe>(db, who, `SELECT public.admin_save_recipe($1::jsonb, $2) AS r`, [JSON.stringify({ menu_item_id: dishId, lines, ...extra }), k]);
const saveOptionRecipe = (who: string | null, option: string, lines: RecipeLine[], k = key()) =>
  as<{ option_id: string; lines: unknown[]; replayed?: boolean }>(db, who, `SELECT public.admin_save_option_recipe($1::jsonb, $2) AS r`,
    [JSON.stringify({ option_id: option, lines }), k]);
const dish = async (id: string) =>
  (await db.query<{ food_cost: string | null; source: string }>(
    `SELECT food_cost::text AS food_cost, food_cost_source AS source FROM public.menu_items WHERE id = $1`, [id])).rows[0];
const usage = async (dishId: string, options: unknown) =>
  Object.fromEntries((await db.query<{ ingredient_id: string; q: string }>(
    `SELECT ingredient_id, qty_base::text AS q FROM public.inv_line_usage($1, $2::jsonb)`, [dishId, JSON.stringify(options)])).rows
    .map((r) => [r.ingredient_id, num(r.q)]));

/** A latte-like dish: coffee and milk, with a Milk group (cow milk by default, oat milk replacing it) and an extra shot. */
async function coffeeMenu() {
  const coffee = await newIngredient('Coffee beans', 'kg', 3500);      // 3.5 minor a gram
  const cow = await newIngredient('Cow milk', 'l', 180);               // 0.18 a ml
  const oat = await newIngredient('Oat milk', 'l', 330);               // 0.33 a ml
  const ids = { group: 'a1000000-0000-4000-8000-000000000001', cowOpt: 'a1000000-0000-4000-8000-000000000011',
                oatOpt: 'a1000000-0000-4000-8000-000000000012', extras: 'a1000000-0000-4000-8000-000000000002',
                shotOpt: 'a1000000-0000-4000-8000-000000000021' };
  await db.exec(`
    INSERT INTO public.modifier_groups(id, venue_id, name, min_select, max_select, sort_order) VALUES
      ('${ids.group}', '${VENUE}', 'Milk', 1, 1, 1), ('${ids.extras}', '${VENUE}', 'Extras', 0, 3, 2);
    INSERT INTO public.modifier_options(id, group_id, venue_id, name, is_default, max_quantity, sort_order) VALUES
      ('${ids.cowOpt}', '${ids.group}', '${VENUE}', 'Cow milk', true, 1, 1),
      ('${ids.oatOpt}', '${ids.group}', '${VENUE}', 'Oat milk', false, 1, 2),
      ('${ids.shotOpt}', '${ids.extras}', '${VENUE}', 'Extra shot', false, 2, 1);
    INSERT INTO public.menu_item_modifier_groups(menu_item_id, group_id, venue_id) VALUES
      ('${STEW}', '${ids.group}', '${VENUE}'), ('${STEW}', '${ids.extras}', '${VENUE}');`);
  return { coffee, cow, oat, ...ids };
}

describe('recipes and the food cost they give a dish', () => {
  it('computes a dish\'s cost from its recipe at the average cost, with waste, and writes it to the dish as computed', async () => {
    const beef = await newIngredient('Beef', 'kg', 2000);              // 2 minor a gram
    const bun = await newIngredient('Bun', 'piece', 40);
    const lettuce = await newIngredient('Lettuce', 'kg', 400);         // 0.4 a gram
    expect(await dish(BURGER)).toEqual({ food_cost: null, source: 'manual' });
    const k = key();
    const lines = [
      { ingredient_id: beef, quantity: 150, unit: 'g' },
      { ingredient_id: bun, quantity: 1, unit: 'piece' },
      { ingredient_id: lettuce, quantity: 30, unit: 'g', waste_pct: 25 },   // 30 g left after 25 % waste: 40 g bought
    ];
    const r = await saveRecipe(MANAGER, BURGER, lines, {}, k);
    expect(r.error).toBeNull();
    // 150 x 2 + 40 + 40 x 0.4 = 356 minor
    expect(r.data).toMatchObject({ cost_minor: 356, food_cost: 3.56, food_cost_source: 'recipe', portions: 1 });
    expect(await dish(BURGER)).toEqual({ food_cost: '3.56', source: 'recipe' });
    expect(r.data!.lines.map((l) => [l.unit, num(l.quantity)])).toEqual([['g', 150], ['piece', 1], ['g', 30]]);

    const audit = await audits(db, 'recipe.saved');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: BURGER, correlation_id: k, actor_user_id: MANAGER, venue_id: VENUE });
    expect((await saveRecipe(MANAGER, BURGER, [{ ingredient_id: beef, quantity: 150, unit: 'g' }], {}, k)).error?.message).toBe('idempotency_conflict');
    expect((await saveRecipe(MANAGER, BURGER, lines, {}, k)).data).toMatchObject({ replayed: true, cost_minor: 356 });
    expect(await audits(db, 'recipe.saved')).toHaveLength(1);
  });

  it('divides a batch recipe by its yield, and converts the units a line is typed in', async () => {
    const stock = await newIngredient('Veg stock', 'l', 300);          // 0.3 a ml
    const carrot = await newIngredient('Carrots', 'kg', 150);          // 0.15 a gram
    const r = await saveRecipe(MANAGER, SOUP, [
      { ingredient_id: stock, quantity: 5, unit: 'l' },                // 5000 ml x 0.3 = 1500
      { ingredient_id: carrot, quantity: 1, unit: 'kg' },              // 1000 g x 0.15 = 150
    ], { portions: 20, note: 'A pot for the day' });
    expect(r.data).toMatchObject({ portions: 20, cost_minor: 83 });
    expect(await dish(SOUP)).toEqual({ food_cost: '0.83', source: 'recipe' });   // (1500 + 150) / 20 = 82.5 minor
    expect(await usage(SOUP, [])).toEqual({ [stock]: 250, [carrot]: 50 });       // one portion: 250 ml, 50 g
  });

  it('options add or replace lines: oat milk replaces cow milk, an extra shot adds coffee', async () => {
    const m = await coffeeMenu();
    await saveRecipe(MANAGER, STEW, [
      { ingredient_id: m.coffee, quantity: 9, unit: 'g' },
      { ingredient_id: m.cow, quantity: 200, unit: 'ml' },
    ]);
    expect((await saveOptionRecipe(MANAGER, m.oatOpt, [{ ingredient_id: m.oat, quantity: 200, unit: 'ml', replaces_ingredient_id: m.cow }])).error).toBeNull();
    expect((await saveOptionRecipe(MANAGER, m.shotOpt, [{ ingredient_id: m.coffee, quantity: 7, unit: 'g' }])).error).toBeNull();

    expect(await usage(STEW, [])).toEqual({ [m.coffee]: 9, [m.cow]: 200 });
    expect(await usage(STEW, [{ option_id: m.oatOpt, quantity: 1 }])).toEqual({ [m.coffee]: 9, [m.oat]: 200 });
    expect(await usage(STEW, [{ option_id: m.cowOpt, quantity: 1 }, { option_id: m.shotOpt, quantity: 2 }])).toEqual({ [m.coffee]: 23, [m.cow]: 200 });
    expect(await usage(STEW, [{ option_id: m.oatOpt, quantity: 1 }, { option_id: m.shotOpt, quantity: 1 }])).toEqual({ [m.coffee]: 16, [m.oat]: 200 });
    // The dish as it comes: coffee 9 x 3.5 + cow milk 200 x 0.18 = 31.5 + 36 = 67.5 minor
    expect(await dish(STEW)).toEqual({ food_cost: '0.68', source: 'recipe' });
    expect((await audits(db, 'option_recipe.saved'))).toHaveLength(2);
  });

  it('an option with a recipe of its own changes the cost of a dish that comes with it by default', async () => {
    const m = await coffeeMenu();
    await saveRecipe(MANAGER, STEW, [{ ingredient_id: m.coffee, quantity: 9, unit: 'g' }]);
    expect(await dish(STEW)).toEqual({ food_cost: '0.32', source: 'recipe' });     // 31.5 minor
    // The default milk (cow) is an option line this time.
    await saveOptionRecipe(MANAGER, m.cowOpt, [{ ingredient_id: m.cow, quantity: 150, unit: 'ml' }]);
    expect(await dish(STEW)).toEqual({ food_cost: '0.59', source: 'recipe' });     // 31.5 + 27 = 58.5
    expect(await usage(STEW, [{ option_id: m.cowOpt, quantity: 1 }])).toEqual({ [m.coffee]: 9, [m.cow]: 150 });
    // An ingredient used by an option or a dish cannot be switched off.
    expect((await saveIngredient(MANAGER, { id: m.cow, name: 'Cow milk', unit: 'l', is_active: false })).error?.message).toMatch(/It is in a recipe \(Cow milk\)/);
    expect((await saveIngredient(MANAGER, { id: m.coffee, name: 'Coffee beans', unit: 'kg', is_active: false })).error?.message).toMatch(/It is in a recipe \(Bosnian Pot\)/);
  });

  it('follows the average cost: a new price changes the dishes that use it', async () => {
    const beef = await newIngredient('Beef', 'kg', 2000);
    await saveRecipe(MANAGER, BURGER, [{ ingredient_id: beef, quantity: 100, unit: 'g' }]);
    expect(await dish(BURGER)).toEqual({ food_cost: '2.00', source: 'recipe' });
    await saveIngredient(MANAGER, { id: beef, name: 'Beef', unit: 'kg', cost_minor: 2400 });
    expect(await dish(BURGER)).toEqual({ food_cost: '2.40', source: 'recipe' });
  });

  it('keeps a typed cost where there is no recipe, refuses to type over a computed one, and lets a removed recipe leave its last cost', async () => {
    await db.exec(`UPDATE public.menu_items SET food_cost = 4.10 WHERE id = '${EGGS}'`);
    expect(await dish(EGGS)).toEqual({ food_cost: '4.10', source: 'manual' });
    const sugar = await newIngredient('Sugar', 'kg', 200);
    await saveRecipe(MANAGER, CAKE, [{ ingredient_id: sugar, quantity: 50, unit: 'g' }]);
    expect(await dish(EGGS)).toEqual({ food_cost: '4.10', source: 'manual' });     // an unrelated dish is not touched
    expect(await dish(CAKE)).toEqual({ food_cost: '0.10', source: 'recipe' });
    await expect(db.query(`UPDATE public.menu_items SET food_cost = 9 WHERE id = '${CAKE}'`)).rejects.toThrow(/comes from its recipe/);
    // Saved again with the same value (the dish editor sends the whole row): fine.
    await db.exec(`UPDATE public.menu_items SET food_cost = 0.10, name = name WHERE id = '${CAKE}'`);
    // The source cannot be switched by hand.
    await db.exec(`UPDATE public.menu_items SET food_cost_source = 'manual' WHERE id = '${CAKE}'`);
    expect(await dish(CAKE)).toEqual({ food_cost: '0.10', source: 'recipe' });
    // No lines: the recipe goes, the cost stays as a typed one.
    const gone = await saveRecipe(MANAGER, CAKE, []);
    expect(gone.data).toMatchObject({ cost_minor: null, food_cost_source: 'manual', lines: [] });
    expect(await dish(CAKE)).toEqual({ food_cost: '0.10', source: 'manual' });
    await db.exec(`UPDATE public.menu_items SET food_cost = 0.20 WHERE id = '${CAKE}'`);
    expect(await dish(CAKE)).toEqual({ food_cost: '0.20', source: 'manual' });
  });

  it('is menu engineering\'s cost: a computed cost is a real one, not an estimate', async () => {
    const beef = await newIngredient('Beef', 'kg', 2000);
    const margin = async () => {
      await db.query(`SELECT set_config('tirumi.venue', $1, false)`, [VENUE]);
      return (await db.query<{ unit_cost: string; cost_estimated: boolean }>(
        `SELECT unit_cost::text, cost_estimated FROM public.menu_unit_margins() WHERE item_id = $1`, [BURGER])).rows[0];
    };
    expect((await margin()).cost_estimated).toBe(true);
    await saveRecipe(MANAGER, BURGER, [{ ingredient_id: beef, quantity: 150, unit: 'g' }]);
    expect(await margin()).toEqual({ unit_cost: '3.00', cost_estimated: false });
    await db.query(`SELECT set_config('tirumi.venue', $1, false)`, [VENUE]);
    expect((await db.query<{ cov: { with_cost: number } }>(`SELECT public.food_cost_coverage() AS cov`)).rows[0].cov.with_cost).toBe(1);
  });

  it('refuses what a person could get wrong, naming the ingredient', async () => {
    const beef = await newIngredient('Beef', 'kg', 2000);
    const theirs = (await saveIngredient(OTHER_MANAGER, { name: 'Their beef', unit: 'kg' })).data!.id;
    const bad = async (lines: RecipeLine[], extra: Record<string, unknown> = {}) => (await saveRecipe(MANAGER, BURGER, lines, extra)).error?.message;
    expect(await bad([{ ingredient_id: beef, quantity: 100, unit: 'ml' }])).toMatch(/Cannot use ml for an ingredient counted in kg/);
    expect(await bad([{ ingredient_id: beef, quantity: 0, unit: 'g' }])).toMatch(/Beef: the quantity must be more than zero/);
    expect(await bad([{ ingredient_id: beef, quantity: 100, unit: 'g', waste_pct: 95 }])).toMatch(/Beef: waste must be between 0 and 90/);
    expect(await bad([{ ingredient_id: beef, quantity: 1, unit: 'g' }, { ingredient_id: beef, quantity: 2, unit: 'g' }])).toMatch(/Beef: it is in this recipe twice/);
    expect(await bad([{ ingredient_id: theirs, quantity: 1, unit: 'g' }])).toMatch(/Line 1: pick an ingredient from your list/);
    expect(await bad([{ ingredient_id: beef, quantity: 1, unit: 'g' }], { portions: 0 })).toMatch(/between 0 and 1000 portions/);
    expect((await saveRecipe(MANAGER, OTHER_DISH, [{ ingredient_id: beef, quantity: 1, unit: 'g' }])).error?.message).toMatch(/Dish not found/);
    expect((await saveOptionRecipe(MANAGER, 'a1000000-0000-4000-8000-0000000000ff', [])).error?.message).toMatch(/Option not found/);
    // Nothing was written by any of them.
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.recipe_lines`)).rows[0].n).toBe(0);
  });

  it('is for this restaurant\'s managers only, and reads as a list of dishes with their cost share', async () => {
    const beef = await newIngredient('Beef', 'kg', 2000);
    const lines = [{ ingredient_id: beef, quantity: 100, unit: 'g' }];
    expect((await saveRecipe(WAITER, BURGER, lines)).error?.message).toMatch(/Only a manager of this restaurant/);
    expect((await saveRecipe(null, BURGER, lines)).error?.message).toMatch(/Sign in first/);
    expect((await saveRecipe(OTHER_MANAGER, BURGER, lines)).error?.message).toMatch(/Dish not found/);
    for (const sql of [`SELECT public.admin_save_recipe('{}'::jsonb, 'anon-key-0010')`, `SELECT public.admin_save_option_recipe('{}'::jsonb, 'anon-key-0011')`,
                       `SELECT public.admin_recipes_overview()`, `SELECT public.inv_line_usage('${BURGER}', '[]'::jsonb)`]) {
      await db.exec('SET ROLE anon');
      try { await expect(db.query(sql)).rejects.toThrow(/permission denied/); } finally { await db.exec('RESET ROLE'); }
    }
    await saveRecipe(MANAGER, BURGER, lines);                       // 2.00 KM
    await db.exec(`UPDATE public.menu_items SET price = 18.50, tax_rate_bp = 1700 WHERE id = '${BURGER}'`);
    const o = await as<{ currency: string; dishes: { menu_item_id: string; name: string; category: string; section: string; has_recipe: boolean;
      lines: number; food_cost: number | null; food_cost_source: string; net_price: number; cost_pct: number | null }[] }>(db, MANAGER, `SELECT public.admin_recipes_overview() AS r`);
    expect(o.error).toBeNull();
    expect(o.data!.currency).toBe('BAM');
    const row = o.data!.dishes.find((d) => d.menu_item_id === BURGER)!;
    // 18.50 with 17 % VAT is 15.81 without it; 2.00 / 15.81 = 12.6 %
    expect(row).toMatchObject({ name: 'House Burger', category: 'Food', section: 'Kitchen', has_recipe: true, lines: 1, food_cost: 2, food_cost_source: 'recipe', net_price: 15.81, cost_pct: 12.6 });
    expect(o.data!.dishes.find((d) => d.menu_item_id === EGGS)).toMatchObject({ has_recipe: false, lines: 0, food_cost: null, cost_pct: null });
    expect(o.data!.dishes.some((d) => d.menu_item_id === OTHER_DISH)).toBe(false);
    expect((await as(db, WAITER, `SELECT public.admin_recipes_overview() AS r`)).error?.message).toMatch(/Only a manager/);
  });
});

// ================================================================ slice 3

interface GoodsLine { ingredient_id: string; quantity: number; unit: string; unit_cost_minor: number; vat_rate_bp?: number }
interface Receipt { id: string; status: string; kind: string; document_number: string | null; document_date: string; supplier_name: string | null;
  net_minor: number; vat_minor: number; gross_minor: number; reversal_of: string | null; reversed_by: string | null; cost_basis: string | null; replayed?: boolean;
  lines: { ingredient_id: string; ingredient_name: string; quantity: number; unit: string; unit_cost_minor: number; vat_rate_bp: number;
           net_minor: number; vat_minor: number; gross_minor: number }[] }

const TODAY = new Date().toISOString().slice(0, 10);
const saveReceipt = (who: string | null, receipt: Record<string, unknown>, k = key()) =>
  as<Receipt>(db, who, `SELECT public.admin_save_goods_receipt($1::jsonb, $2) AS r`, [JSON.stringify(receipt), k]);
const postReceipt = (who: string | null, id: string, k = key()) =>
  as<Receipt>(db, who, `SELECT public.admin_post_goods_receipt($1, $2) AS r`, [id, k]);
const deleteReceipt = (who: string | null, id: string, k = key()) =>
  as<{ id: string; deleted: boolean; replayed?: boolean }>(db, who, `SELECT public.admin_delete_goods_receipt($1, $2) AS r`, [id, k]);
const reverseReceipt = (who: string | null, id: string, reason: string, k = key()) =>
  as<{ reversed: Receipt; storno: Receipt; replayed?: boolean }>(db, who, `SELECT public.admin_reverse_goods_receipt($1, $2, $3) AS r`, [id, reason, k]);
/** A draft with these lines, from this supplier, as the owner typed it. */
const draft = (lines: GoodsLine[], extra: Record<string, unknown> = {}) =>
  saveReceipt(MANAGER, { document_number: 'RN-1001', document_date: TODAY, lines, ...extra });
const setStock = (id: string, grams: number, costPerBase: number) =>
  db.query(`UPDATE public.ingredients SET on_hand_base = $2, avg_cost_base = $3 WHERE id = $1`, [id, grams, costPerBase]);
const card = async (id: string) =>
  (await db.query<{ kind: string; q: string; value: string; balance: string; note: string | null; reason_code: string | null }>(
    `SELECT kind, quantity_base::text AS q, value_minor::text AS value, balance_base::text AS balance, note, reason_code
       FROM public.stock_movements WHERE ingredient_id = $1 ORDER BY id`, [id])).rows;

describe('goods in (primka): draft, post, storno', () => {
  it('saves a draft with totals worked out line by line, and a draft changes no stock', async () => {
    const coffee = await newIngredient('Coffee beans', 'kg', 2800);
    const sugar = await newIngredient('Sugar', 'kg', 190);
    const supplier = (await saveSupplier(MANAGER, { name: 'Bosnia Coffee' })).data!.id;
    const r = await draft([
      { ingredient_id: coffee, quantity: 5, unit: 'kg', unit_cost_minor: 2800 },      // 14000 + 2380 VAT
      { ingredient_id: sugar, quantity: 10, unit: 'kg', unit_cost_minor: 190 },       // 1900 + 323 VAT
    ], { supplier_id: supplier, note: 'Delivered to the back door' });
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ status: 'draft', kind: 'receipt', document_number: 'RN-1001', supplier_name: 'Bosnia Coffee',
      net_minor: 15900, vat_minor: 2703, gross_minor: 18603 });
    expect(r.data!.document_date).toBe(TODAY);
    expect(r.data!.lines.map((l) => [l.ingredient_name, l.net_minor, l.vat_minor, l.gross_minor, l.vat_rate_bp]))
      .toEqual([['Coffee beans', 14000, 2380, 16380, 1700], ['Sugar', 1900, 323, 2223, 1700]]);
    expect(num((await ingredient(coffee)).on_hand)).toBe(0);
    expect(await card(coffee)).toEqual([]);

    // The same draft saved again (new lines, another VAT rate) replaces its lines, it does not add to them.
    const again = await saveReceipt(MANAGER, { id: r.data!.id, document_number: 'RN-1001', document_date: TODAY,
      lines: [{ ingredient_id: coffee, quantity: 2.5, unit: 'kg', unit_cost_minor: 2800, vat_rate_bp: 0 }] });
    expect(again.data).toMatchObject({ id: r.data!.id, net_minor: 7000, vat_minor: 0, gross_minor: 7000 });
    expect(again.data!.lines).toHaveLength(1);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.goods_receipt_lines`)).rows[0].n).toBe(1);
  });

  it('refuses a draft that cannot be right, naming what is wrong', async () => {
    const coffee = await newIngredient('Coffee beans', 'kg', 2800);
    const theirs = (await saveIngredient(OTHER_MANAGER, { name: 'Their coffee', unit: 'kg' })).data!.id;
    const line = { ingredient_id: coffee, quantity: 1, unit: 'kg', unit_cost_minor: 100 };
    const bad = async (receipt: Record<string, unknown>) => (await saveReceipt(MANAGER, { document_number: 'X-1', document_date: TODAY, lines: [line], ...receipt })).error?.message;
    expect(await bad({ document_date: null })).toMatch(/Enter the date on the supplier's document/);
    expect(await bad({ document_date: '2099-01-01' })).toMatch(/Enter the date/);
    expect(await bad({ lines: 'none' })).toMatch(/needs a list of lines/);
    expect(await bad({ lines: [{ ...line, quantity: 0 }] })).toMatch(/Coffee beans: the quantity must be more than zero/);
    expect(await bad({ lines: [{ ...line, unit_cost_minor: undefined }] })).toMatch(/Coffee beans: enter the price/);
    expect(await bad({ lines: [{ ...line, vat_rate_bp: 20000 }] })).toMatch(/VAT rate must be between 0 and 100/);
    expect(await bad({ lines: [{ ...line, unit: 'l' }] })).toMatch(/Cannot use l for an ingredient counted in kg/);
    expect(await bad({ lines: [line, line] })).toMatch(/Coffee beans: it is on this document twice/);
    expect(await bad({ lines: [{ ...line, ingredient_id: theirs }] })).toMatch(/Line 1: pick an ingredient from your list/);
    expect(await bad({ supplier_id: 'a1000000-0000-4000-8000-0000000000aa' })).toMatch(/Supplier not found/);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.goods_receipts`)).rows[0].n).toBe(0);
  });

  it('posting raises stock and moves the weighted average cost, with a stock card row valued at the purchase price', async () => {
    const coffee = await newIngredient('Coffee beans', 'kg', 3000);
    await setStock(coffee, 2000, 3);                     // 2 kg on hand at 3.0 a gram
    const k = key();
    const d = await draft([{ ingredient_id: coffee, quantity: 3, unit: 'kg', unit_cost_minor: 3500 }]);  // 3 kg at 3.5 a gram
    expect((await ingredient(coffee)).on_hand).toBe('2000.0000');
    const posted = await postReceipt(MANAGER, d.data!.id, k);
    expect(posted.error).toBeNull();
    expect(posted.data).toMatchObject({ status: 'posted', cost_basis: 'net', gross_minor: 12285 });
    const after = await ingredient(coffee);
    expect(num(after.on_hand)).toBe(5000);
    expect(num(after.cost)).toBeCloseTo(3.3, 6);         // (2000 x 3.0 + 3000 x 3.5) / 5000
    expect(await card(coffee)).toEqual([{ kind: 'goods_in', q: '3000.0000', value: '10500', balance: '5000.0000', note: 'RN-1001', reason_code: null }]);

    const audit = await audits(db, 'goods_in.posted');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: d.data!.id, correlation_id: k, actor_user_id: MANAGER, venue_id: VENUE });
    expect(audit[0].after_state).toMatchObject({ document_number: 'RN-1001', net_minor: 10500, vat_minor: 1785, gross_minor: 12285, cost_basis: 'net' });
    expect(JSON.stringify(audit[0].after_state)).not.toMatch(/phone|email/);

    expect((await postReceipt(MANAGER, d.data!.id, k)).data).toMatchObject({ id: d.data!.id, status: 'posted', replayed: true });
    expect((await postReceipt(MANAGER, d.data!.id)).error?.message).toMatch(/already posted/);
    expect(await audits(db, 'goods_in.posted')).toHaveLength(1);
    expect(num((await ingredient(coffee)).on_hand)).toBe(5000);
  });

  it('with no stock, or less than none, the purchase cost is the new average', async () => {
    const milk = await newIngredient('Milk', 'l', 100);
    await setStock(milk, -300, 0.1);                     // 300 ml more was sold than bought
    const d = await draft([{ ingredient_id: milk, quantity: 10, unit: 'l', unit_cost_minor: 180 }]);
    await postReceipt(MANAGER, d.data!.id);
    const after = await ingredient(milk);
    expect(num(after.on_hand)).toBe(9700);
    expect(num(after.cost)).toBeCloseTo(0.18, 8);
    const fresh = await newIngredient('Cream', 'l', 500);
    const d2 = await draft([{ ingredient_id: fresh, quantity: 2, unit: 'l', unit_cost_minor: 620 }], { document_number: 'RN-1002' });
    await postReceipt(MANAGER, d2.data!.id);
    expect(num((await ingredient(fresh)).cost)).toBeCloseTo(0.62, 8);
  });

  it('a restaurant outside the VAT system averages what it pays, VAT included', async () => {
    await db.exec(`INSERT INTO public.inventory_settings(venue_id, cost_basis) VALUES ('${VENUE}', 'gross')`);
    const flour = await newIngredient('Flour', 'kg', 100);
    const d = await draft([{ ingredient_id: flour, quantity: 20, unit: 'kg', unit_cost_minor: 100 }]);   // 1.00 net, 1.17 with 17 % VAT
    const posted = await postReceipt(MANAGER, d.data!.id);
    expect(posted.data).toMatchObject({ cost_basis: 'gross', net_minor: 2000, vat_minor: 340, gross_minor: 2340 });
    expect(num((await ingredient(flour)).cost)).toBeCloseTo(0.117, 8);
    expect((await card(flour))[0]).toMatchObject({ q: '20000.0000', value: '2340' });
  });

  it('refuses to post what has no document number or no lines, and the same document twice', async () => {
    const coffee = await newIngredient('Coffee beans', 'kg', 2800);
    const a = (await saveSupplier(MANAGER, { name: 'Supplier A' })).data!.id;
    const b = (await saveSupplier(MANAGER, { name: 'Supplier B' })).data!.id;
    const line = { ingredient_id: coffee, quantity: 1, unit: 'kg', unit_cost_minor: 2800 };
    const noNumber = await draft([line], { document_number: '' });
    expect((await postReceipt(MANAGER, noNumber.data!.id)).error?.message).toMatch(/Enter the supplier's document number/);
    const empty = await draft([]);
    expect((await postReceipt(MANAGER, empty.data!.id)).error?.message).toMatch(/Add at least one ingredient/);

    const first = await draft([line], { supplier_id: a, document_number: ' rn-77 ' });
    await postReceipt(MANAGER, first.data!.id);
    const dup = await draft([line], { supplier_id: a, document_number: 'RN-77' });
    expect((await postReceipt(MANAGER, dup.data!.id)).error?.message).toMatch(/Document RN-77 from this supplier is already posted/);
    const other = await draft([line], { supplier_id: b, document_number: 'RN-77' });
    expect((await postReceipt(MANAGER, other.data!.id)).error).toBeNull();
    // After a reversal the number can be entered again.
    await reverseReceipt(MANAGER, first.data!.id, 'Entered with the wrong price');
    expect((await postReceipt(MANAGER, dup.data!.id)).error).toBeNull();
    expect(num((await ingredient(coffee)).on_hand)).toBe(2000);         // two of three posted documents stand: 1 kg + 1 kg
  });

  it('a posted goods-in is never edited, even by a direct write; a draft can be thrown away, a posted one cannot', async () => {
    const coffee = await newIngredient('Coffee beans', 'kg', 2800);
    const line = { ingredient_id: coffee, quantity: 1, unit: 'kg', unit_cost_minor: 2800 };
    const d = await draft([line]);
    const posted = await postReceipt(MANAGER, d.data!.id);
    expect((await saveReceipt(MANAGER, { id: d.data!.id, document_number: 'RN-1001', document_date: TODAY, lines: [{ ...line, quantity: 9 }] })).error?.message)
      .toMatch(/A posted goods-in is never edited/);
    await expect(db.query(`UPDATE public.goods_receipts SET note = 'x' WHERE id = $1`, [d.data!.id])).rejects.toThrow(/never edited/);
    await expect(db.query(`UPDATE public.goods_receipts SET gross_minor = 1 WHERE id = $1`, [d.data!.id])).rejects.toThrow(/never edited/);
    await expect(db.query(`UPDATE public.goods_receipt_lines SET quantity = 9 WHERE receipt_id = $1`, [d.data!.id])).rejects.toThrow(/never edited/);
    await expect(db.query(`INSERT INTO public.goods_receipt_lines(receipt_id, venue_id, ingredient_id, quantity, unit, quantity_base, unit_cost_minor, net_minor, vat_minor, gross_minor)
                           VALUES ($1, $2, $3, 1, 'kg', 1000, 1, 1, 0, 1)`, [d.data!.id, VENUE, coffee])).rejects.toThrow(/never edited/);
    expect((await deleteReceipt(MANAGER, posted.data!.id)).error?.message).toMatch(/cannot be deleted: reverse it/);

    const scrap = await draft([line], { document_number: 'RN-2000' });
    const k = key();
    expect((await deleteReceipt(MANAGER, scrap.data!.id, k)).data).toMatchObject({ id: scrap.data!.id, deleted: true });
    expect((await deleteReceipt(MANAGER, scrap.data!.id, k)).data).toMatchObject({ replayed: true });
    expect((await deleteReceipt(MANAGER, scrap.data!.id)).error?.message).toMatch(/Goods-in not found/);
    expect(await audits(db, 'goods_in.deleted')).toHaveLength(1);
  });

  it('reverses with a storno: stock out again, the average undone, both documents kept, a reason required', async () => {
    const coffee = await newIngredient('Coffee beans', 'kg', 3000);
    await setStock(coffee, 2000, 3);
    const d = await draft([{ ingredient_id: coffee, quantity: 3, unit: 'kg', unit_cost_minor: 3500 }]);
    await postReceipt(MANAGER, d.data!.id);
    expect(num((await ingredient(coffee)).cost)).toBeCloseTo(3.3, 6);

    expect((await reverseReceipt(MANAGER, d.data!.id, '  ')).error?.message).toMatch(/Say why you are reversing it/);
    const k = key();
    const r = await reverseReceipt(MANAGER, d.data!.id, 'Wrong supplier on the note', k);
    expect(r.error).toBeNull();
    expect(r.data!.reversed).toMatchObject({ status: 'reversed', kind: 'receipt', gross_minor: 12285 });
    expect(r.data!.storno).toMatchObject({ status: 'posted', kind: 'storno', document_number: 'Storno RN-1001', reversal_of: d.data!.id,
      net_minor: -10500, vat_minor: -1785, gross_minor: -12285 });
    expect(r.data!.storno.lines.map((l) => [l.quantity, l.net_minor])).toEqual([[-3, -10500]]);
    expect(r.data!.reversed.reversed_by).toBe(r.data!.storno.id);

    const after = await ingredient(coffee);
    expect(num(after.on_hand)).toBe(2000);
    expect(num(after.cost)).toBeCloseTo(3.0, 6);          // (5000 x 3.3 - 3000 x 3.5) / 2000
    expect(await card(coffee)).toEqual([
      { kind: 'goods_in', q: '3000.0000', value: '10500', balance: '5000.0000', note: 'RN-1001', reason_code: null },
      { kind: 'goods_in_storno', q: '-3000.0000', value: '-10500', balance: '2000.0000', note: 'Storno of RN-1001', reason_code: 'Wrong supplier on the note' },
    ]);
    const audit = await audits(db, 'goods_in.reversed');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: d.data!.id, correlation_id: k });
    expect((await db.query<{ reason: string }>(`SELECT reason FROM public.audit_log WHERE action = 'goods_in.reversed'`)).rows[0].reason).toBe('Wrong supplier on the note');

    expect((await reverseReceipt(MANAGER, d.data!.id, 'again')).error?.message).toMatch(/Only a posted goods-in that has not been reversed/);
    expect((await reverseReceipt(MANAGER, r.data!.storno.id, 'undo the storno')).error?.message).toMatch(/Only a posted goods-in that has not been reversed/);
    expect((await reverseReceipt(MANAGER, d.data!.id, 'Wrong supplier on the note', k)).data).toMatchObject({ replayed: true });
    expect((await reverseReceipt(MANAGER, d.data!.id, 'Another reason', k)).error?.message).toBe('idempotency_conflict');
    await expect(db.query(`UPDATE public.goods_receipts SET note = 'x' WHERE id = $1`, [r.data!.storno.id])).rejects.toThrow(/never edited/);
    expect(num((await ingredient(coffee)).on_hand)).toBe(2000);
  });

  it('a reversal that finds the stock already used leaves the average and takes the stock below zero', async () => {
    const lemons = await newIngredient('Lemons', 'kg', 300);
    const d = await draft([{ ingredient_id: lemons, quantity: 4, unit: 'kg', unit_cost_minor: 300 }]);
    await postReceipt(MANAGER, d.data!.id);
    await db.query(`SELECT public.inv_move($1, 'sale', -3500, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`, [lemons]);     // 3.5 kg used
    await reverseReceipt(MANAGER, d.data!.id, 'Never arrived');
    const after = await ingredient(lemons);
    expect(num(after.on_hand)).toBe(-3500);
    expect(num(after.cost)).toBeCloseTo(0.3, 8);
  });

  it('a new average changes the dishes that use the ingredient', async () => {
    const beef = await newIngredient('Beef', 'kg', 2000);
    await saveRecipe(MANAGER, BURGER, [{ ingredient_id: beef, quantity: 100, unit: 'g' }]);
    expect(await dish(BURGER)).toEqual({ food_cost: '2.00', source: 'recipe' });
    const d = await draft([{ ingredient_id: beef, quantity: 10, unit: 'kg', unit_cost_minor: 2600 }]);     // no stock yet: 2.6 a gram
    await postReceipt(MANAGER, d.data!.id);
    expect(await dish(BURGER)).toEqual({ food_cost: '2.60', source: 'recipe' });
    await reverseReceipt(MANAGER, d.data!.id, 'Entered twice');
    expect(num((await ingredient(beef)).on_hand)).toBe(0);
  });

  it('is for this restaurant\'s managers only: waiter, guest, another restaurant\'s manager', async () => {
    const coffee = await newIngredient('Coffee beans', 'kg', 2800);
    const line = { ingredient_id: coffee, quantity: 1, unit: 'kg', unit_cost_minor: 2800 };
    const receipt = { document_number: 'RN-1', document_date: TODAY, lines: [line] };
    expect((await saveReceipt(WAITER, receipt)).error?.message).toMatch(/Only a manager of this restaurant/);
    expect((await saveReceipt(null, receipt)).error?.message).toMatch(/Sign in first/);
    expect((await saveReceipt(OTHER_MANAGER, receipt)).error?.message).toMatch(/Line 1: pick an ingredient from your list/);
    const d = await draft([line]);
    for (const who of [WAITER, OTHER_MANAGER]) {
      expect((await postReceipt(who, d.data!.id)).error?.message, who).toMatch(/Only a manager|Goods-in not found/);
      expect((await deleteReceipt(who, d.data!.id)).error?.message, who).toMatch(/Only a manager|Goods-in not found/);
    }
    await postReceipt(MANAGER, d.data!.id);
    expect((await reverseReceipt(OTHER_MANAGER, d.data!.id, 'mine now')).error?.message).toMatch(/Goods-in not found/);
    expect((await reverseReceipt(WAITER, d.data!.id, 'no')).error?.message).toMatch(/Only a manager/);
    for (const sql of [`SELECT public.admin_save_goods_receipt('{}'::jsonb, 'anon-key-0020')`, `SELECT public.admin_post_goods_receipt(gen_random_uuid(), 'anon-key-0021')`,
                       `SELECT public.admin_reverse_goods_receipt(gen_random_uuid(), 'x', 'anon-key-0022')`, `SELECT public.admin_delete_goods_receipt(gen_random_uuid(), 'anon-key-0023')`,
                       `SELECT * FROM public.goods_receipts`]) {
      await db.exec('SET ROLE anon');
      try { await expect(db.query(sql)).rejects.toThrow(/permission denied/); } finally { await db.exec('RESET ROLE'); }
    }
    // Read by this restaurant's manager only.
    const read = async (who: string) => {
      await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [who]);
      await db.exec('SET ROLE authenticated');
      try { return (await db.query<{ id: string }>(`SELECT id FROM public.goods_receipts`)).rows.length; }
      finally { await db.exec('RESET ROLE'); await db.query(`SELECT set_config('request.jwt.claim.sub', '', false)`); }
    };
    expect(await read(MANAGER)).toBe(1);
    expect(await read(WAITER)).toBe(0);
    expect(await read(OTHER_MANAGER)).toBe(0);
  });
});

// ================================================================ slice 4

type Placed = { order_id: string };
/** A guest's order with options on its lines (the shared helper sends none). */
const place = (items: { menu_item_id: string; quantity?: number; modifiers?: { option_id: string; quantity?: number }[] }[], session = SESSION, token = TOKEN) =>
  as<Placed>(db, null, `SELECT public.guest_place_order($1, $2, 'Amina', 'cash', $3::jsonb, 0) AS r`, [session, token, JSON.stringify(items)]);
const lineIds = async (orderId: string) =>
  (await db.query<{ id: string; menu_item_id: string }>(`SELECT id, menu_item_id FROM public.order_items WHERE order_id = $1 ORDER BY created_at, id`, [orderId])).rows;
const onHand = async (id: string) => num((await ingredient(id)).on_hand);
const takes = async (orderItem: string) =>
  Object.fromEntries((await db.query<{ ingredient_id: string; q: string; r: string }>(
    `SELECT ingredient_id, quantity_base::text AS q, restored_base::text AS r FROM public.ingredient_takes WHERE order_item_id = $1`, [orderItem])).rows
    .map((x) => [x.ingredient_id, [num(x.q), num(x.r)]]));
const cancel = (who: string, orderId: string) => as(db, who, `SELECT public.cancel_order($1, 'Guest left') AS r`, [orderId]);
const voidLine = (who: string, line: string, qty: number, k = key()) =>
  as(db, who, `SELECT public.void_order_line($1, $2, 'Wrong dish', $3) AS r`, [line, qty, k]);
/** The kitchen starts the order's lines (of one dish, or all), the way the kitchen screen does. */
async function start(orderId: string, menuItem?: string) {
  const { rows } = await db.query<{ id: string }>(
    `SELECT id FROM public.order_items WHERE order_id = $1 AND ($2::uuid IS NULL OR menu_item_id = $2)`, [orderId, menuItem ?? null]);
  for (const line of rows) {
    const r = await as(db, WAITER, `SELECT public.staff_bump_order_item($1, 'preparing') AS r`, [line.id]);
    expect(r.error, 'the kitchen starts a line').toBeNull();
  }
}
const saveSettings = (who: string | null, settings: Record<string, unknown>, k = key()) =>
  as<{ sold_out_on_ingredient: boolean; cost_basis: string; dishes_changed: number; replayed?: boolean }>(
    db, who, `SELECT public.admin_save_inventory_settings($1::jsonb, $2) AS r`, [JSON.stringify(settings), k]);
const closedDishesList = async () =>
  (await db.query<{ menu_item_id: string }>(`SELECT menu_item_id FROM public.inventory_closures ORDER BY menu_item_id`)).rows.map((r) => r.menu_item_id);
const isOn = async (id: string) => (await db.query<{ on: boolean }>(`SELECT is_available AS on FROM public.menu_items WHERE id = $1`, [id])).rows[0].on;

/** A burger (beef 150 g, a bun) with stock in hand. */
async function burgerStock(beefGrams = 5000, buns = 20) {
  const beef = await newIngredient('Beef', 'kg', 2000);
  const bun = await newIngredient('Bun', 'piece', 40);
  await setStock(beef, beefGrams, 2);
  await setStock(bun, buns, 40);
  await saveRecipe(MANAGER, BURGER, [{ ingredient_id: beef, quantity: 150, unit: 'g' }, { ingredient_id: bun, quantity: 1, unit: 'piece' }]);
  return { beef, bun };
}

describe('use at sale', () => {
  it('takes the recipe out of stock for each portion, with a stock card row and a record of what the line took', async () => {
    const { beef, bun } = await burgerStock();
    const placed = await place([{ menu_item_id: BURGER, quantity: 2 }]);
    expect(placed.error).toBeNull();
    expect(await onHand(beef)).toBe(4700);
    expect(await onHand(bun)).toBe(18);
    const [line] = await lineIds(placed.data!.order_id);
    expect(await takes(line.id)).toEqual({ [beef]: [300, 0], [bun]: [2, 0] });
    expect((await card(beef)).at(-1)).toMatchObject({ kind: 'sale', q: '-300.0000', value: '-600', balance: '4700.0000' });
    const row = (await db.query<{ order_item_id: string; ref_type: string }>(`SELECT order_item_id, ref_type FROM public.stock_movements WHERE ingredient_id = $1`, [beef])).rows[0];
    expect(row).toEqual({ order_item_id: line.id, ref_type: 'order_item' });
    // A dish with no recipe takes nothing.
    await place([{ menu_item_id: EGGS }]);
    expect(await onHand(beef)).toBe(4700);
  });

  it('takes what the chosen options use: oat milk replaces cow milk, two extra shots add coffee, and a plain line is the dish as it comes', async () => {
    const m = await coffeeMenu();
    await saveRecipe(MANAGER, STEW, [{ ingredient_id: m.coffee, quantity: 9, unit: 'g' }, { ingredient_id: m.cow, quantity: 200, unit: 'ml' }]);
    await saveOptionRecipe(MANAGER, m.oatOpt, [{ ingredient_id: m.oat, quantity: 200, unit: 'ml', replaces_ingredient_id: m.cow }]);
    await saveOptionRecipe(MANAGER, m.shotOpt, [{ ingredient_id: m.coffee, quantity: 7, unit: 'g' }]);
    for (const [id, grams] of [[m.coffee, 5000], [m.cow, 20000], [m.oat, 20000]] as const) await setStock(id, grams, 1);

    // As it comes: A's snapshot holds the default (cow milk), so cow milk and coffee.
    const plain = await place([{ menu_item_id: STEW }]);
    expect(plain.error).toBeNull();
    expect([await onHand(m.coffee), await onHand(m.cow), await onHand(m.oat)]).toEqual([4991, 19800, 20000]);

    // Oat milk and two extra shots, two cups: coffee (9 + 14) x 2, oat 200 x 2, no cow milk.
    const fancy = await place([{ menu_item_id: STEW, quantity: 2, modifiers: [{ option_id: m.oatOpt }, { option_id: m.shotOpt, quantity: 2 }] }]);
    expect(fancy.error).toBeNull();
    expect([await onHand(m.coffee), await onHand(m.cow), await onHand(m.oat)]).toEqual([4991 - 46, 19800, 20000 - 400]);
    const [line] = await lineIds(fancy.data!.order_id);
    expect(await takes(line.id)).toEqual({ [m.coffee]: [46, 0], [m.oat]: [400, 0] });
  });

  it('takes the recipes of the dishes a combo is made of', async () => {
    const { beef, bun } = await burgerStock();
    const placed = await place([{ menu_item_id: EGGS }]);
    await db.query(`INSERT INTO public.order_items(order_id, menu_item_id, quantity, unit_price, status, components)
                    VALUES ($1, $2, 2, 21, 'pending', $3::jsonb)`, [placed.data!.order_id, CAKE, JSON.stringify([{ slot_label: 'Burger', item_id: BURGER }])]);
    expect(await onHand(beef)).toBe(4700);
    expect(await onHand(bun)).toBe(18);
  });

  it('never refuses an order: stock goes negative and is shown, and a failure in the stock books lets the order through', async () => {
    const { beef } = await burgerStock(100, 1);
    const placed = await place([{ menu_item_id: BURGER, quantity: 3 }]);
    expect(placed.error).toBeNull();
    expect(await onHand(beef)).toBe(-350);

    // Even a stock card that cannot be written does not stop the order.
    await db.exec(`CREATE FUNCTION public.zz_boom() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'boom'; END $$;
                   CREATE TRIGGER zz_boom BEFORE INSERT ON public.stock_movements FOR EACH ROW EXECUTE FUNCTION public.zz_boom();`);
    try {
      const again = await place([{ menu_item_id: BURGER }]);
      expect(again.error).toBeNull();
      expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.orders WHERE id = $1`, [again.data!.order_id])).rows[0].n).toBe(1);
      expect(await onHand(beef)).toBe(-350);                    // nothing half taken
    } finally {
      await db.exec(`DROP TRIGGER zz_boom ON public.stock_movements; DROP FUNCTION public.zz_boom();`);
    }
  });
});

describe('what is given back (the rule of workstream D)', () => {
  it('a cancelled order gives back the lines the kitchen had not started, and keeps what was cooking', async () => {
    const { beef, bun } = await burgerStock();
    const eggs = await newIngredient('Eggs', 'piece', 30);
    await setStock(eggs, 30, 30);
    await saveRecipe(MANAGER, EGGS, [{ ingredient_id: eggs, quantity: 2, unit: 'piece' }]);
    const placed = await place([{ menu_item_id: BURGER, quantity: 2 }, { menu_item_id: EGGS }]);
    expect([await onHand(beef), await onHand(bun), await onHand(eggs)]).toEqual([4700, 18, 28]);
    await start(placed.data!.order_id, BURGER);                          // the kitchen has started the burgers
    expect((await cancel(MANAGER, placed.data!.order_id)).error).toBeNull();        // a manager cancels what is in production
    expect([await onHand(beef), await onHand(bun), await onHand(eggs)]).toEqual([4700, 18, 30]);     // only the eggs came back
    const lines = await lineIds(placed.data!.order_id);
    expect(await takes(lines.find((l) => l.menu_item_id === EGGS)!.id)).toEqual({ [eggs]: [2, 2] });
    expect(await takes(lines.find((l) => l.menu_item_id === BURGER)!.id)).toEqual({ [beef]: [300, 0], [bun]: [2, 0] });
    expect((await card(eggs)).map((c) => c.kind)).toEqual(['sale', 'sale_return']);

    // Nothing started: all of it comes back, once.
    const second = await place([{ menu_item_id: BURGER }]);
    await cancel(WAITER, second.data!.order_id);
    expect([await onHand(beef), await onHand(bun)]).toEqual([4700, 18]);
    await cancel(WAITER, second.data!.order_id);
    expect(await onHand(beef)).toBe(4700);
  });

  it('a voided line gives back what was voided if it was not started, and what is left of it on a later cancel, never twice', async () => {
    const { beef, bun } = await burgerStock();
    const placed = await place([{ menu_item_id: BURGER, quantity: 4 }]);
    expect(await onHand(beef)).toBe(4400);
    const [line] = await lineIds(placed.data!.order_id);
    expect((await voidLine(MANAGER, line.id, 1)).error).toBeNull();
    expect([await onHand(beef), await onHand(bun)]).toEqual([4550, 17]);        // one burger back
    expect((await voidLine(MANAGER, line.id, 2)).error).toBeNull();
    expect([await onHand(beef), await onHand(bun)]).toEqual([4850, 19]);        // three back
    await cancel(WAITER, placed.data!.order_id);
    expect([await onHand(beef), await onHand(bun)]).toEqual([5000, 20]);        // the last one; the whole four, once
    expect(await takes(line.id)).toEqual({ [beef]: [600, 600], [bun]: [4, 4] });
    await cancel(WAITER, placed.data!.order_id);
    expect(await onHand(beef)).toBe(5000);
  });

  it('a line the kitchen started is used up: voiding it by a manager gives nothing back', async () => {
    const { beef } = await burgerStock();
    const placed = await place([{ menu_item_id: BURGER, quantity: 2 }]);
    await start(placed.data!.order_id);
    const [line] = await lineIds(placed.data!.order_id);
    expect((await voidLine(MANAGER, line.id, 1)).error).toBeNull();
    expect(await onHand(beef)).toBe(4700);
    expect(await takes(line.id)).toMatchObject({ [beef]: [300, 0] });
  });

  it('is given back only into the count it was taken from: a count posted since replaced the figure', async () => {
    const { beef } = await burgerStock();
    const placed = await place([{ menu_item_id: BURGER }]);
    expect(await onHand(beef)).toBe(4850);
    await db.query(`UPDATE public.ingredients SET on_hand_base = 4700, count_period = count_period + 1 WHERE id = $1`, [beef]);   // a count says 4700
    await cancel(WAITER, placed.data!.order_id);
    expect(await onHand(beef)).toBe(4700);
    const [line] = await lineIds(placed.data!.order_id);
    expect(await takes(line.id)).toMatchObject({ [beef]: [150, 150] });           // marked given back: not tried again
    await cancel(WAITER, placed.data!.order_id);
    expect(await onHand(beef)).toBe(4700);
  });

  it('gives back portions of a counted dish and its ingredients together, each once', async () => {
    const sugar = await newIngredient('Sugar', 'kg', 200);
    await setStock(sugar, 1000, 0.2);
    await saveRecipe(MANAGER, CAKE, [{ ingredient_id: sugar, quantity: 50, unit: 'g' }]);
    await as(db, MANAGER, `SELECT public.admin_set_stock($1, 5, NULL, NULL, NULL, $2) AS r`, [CAKE, key()]);
    const placed = await place([{ menu_item_id: CAKE, quantity: 2 }]);
    expect(await onHand(sugar)).toBe(900);
    expect((await db.query<{ remaining: number }>(`SELECT remaining FROM public.menu_item_stock WHERE menu_item_id = $1`, [CAKE])).rows[0].remaining).toBe(3);
    await cancel(WAITER, placed.data!.order_id);
    expect(await onHand(sugar)).toBe(1000);
    expect((await db.query<{ remaining: number }>(`SELECT remaining FROM public.menu_item_stock WHERE menu_item_id = $1`, [CAKE])).rows[0].remaining).toBe(5);
  });
});

describe('"sold out when an ingredient runs out" (off by default)', () => {
  it('is off unless the restaurant switches it on: an order that uses the last of an ingredient does not close the dish', async () => {
    const { beef } = await burgerStock(300, 20);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.inventory_settings`)).rows[0].n).toBe(0);
    await place([{ menu_item_id: BURGER, quantity: 2 }]);                // exactly the last 300 g
    expect(await onHand(beef)).toBe(0);
    expect(await isOn(BURGER)).toBe(true);
    expect(await orderable(db, BURGER)).toBe(true);
    expect((await place([{ menu_item_id: BURGER }])).error).toBeNull();
    expect(await onHand(beef)).toBe(-150);
    expect(await closedDishesList()).toEqual([]);
  });

  it('when on, a dish goes off through D\'s path when its ingredient is out, the order that took the last is accepted, and goods in bring it back', async () => {
    const { beef } = await burgerStock(300, 20);
    const k = key();
    expect((await saveSettings(MANAGER, { sold_out_on_ingredient: true }, k)).data).toMatchObject({ sold_out_on_ingredient: true, cost_basis: 'net', dishes_changed: 0 });

    const last = await place([{ menu_item_id: BURGER, quantity: 2 }]);
    expect(last.error).toBeNull();                                        // the order that takes the last of it goes through
    expect(await isOn(BURGER)).toBe(false);
    expect(await orderable(db, BURGER)).toBe(false);
    expect(await closedDishesList()).toEqual([BURGER]);
    expect((await db.query<{ closed: boolean }>(`SELECT closed_by_stock AS closed FROM public.menu_item_stock WHERE menu_item_id = $1`, [BURGER])).rows[0].closed).toBe(true);
    expect((await place([{ menu_item_id: BURGER }])).error?.message).toBe('Unavailable: House Burger');
    expect((await events(db, 'item.availability_changed')).map((e) => [e.payload.menu_item_id, e.payload.available, e.payload.reason]))
      .toEqual([[BURGER, false, 'stock']]);

    // The delivery that brings the ingredient back opens the dish.
    const d = await draft([{ ingredient_id: beef, quantity: 5, unit: 'kg', unit_cost_minor: 2000 }]);
    await postReceipt(MANAGER, d.data!.id);
    expect(await onHand(beef)).toBe(5000);
    expect(await isOn(BURGER)).toBe(true);
    expect(await orderable(db, BURGER)).toBe(true);
    expect(await closedDishesList()).toEqual([]);
    expect((await events(db, 'item.availability_changed')).map((e) => [e.payload.available, e.payload.reason])).toEqual([[false, 'stock'], [true, 'stock']]);
    expect((await place([{ menu_item_id: BURGER }])).error).toBeNull();

    expect((await saveSettings(MANAGER, { sold_out_on_ingredient: true }, k)).data).toMatchObject({ replayed: true });
    expect((await saveSettings(MANAGER, { sold_out_on_ingredient: false }, k)).error?.message).toBe('idempotency_conflict');
    expect(await audits(db, 'inventory.settings_saved')).toHaveLength(1);
  });

  it('a cancelled order that gives the ingredient back brings the dish back; switching the setting off brings every closed dish back', async () => {
    const { beef } = await burgerStock(150, 20);
    await saveSettings(MANAGER, { sold_out_on_ingredient: true });
    const placed = await place([{ menu_item_id: BURGER }]);
    expect(await isOn(BURGER)).toBe(false);
    await cancel(WAITER, placed.data!.order_id);
    expect(await onHand(beef)).toBe(150);
    expect(await isOn(BURGER)).toBe(true);

    await place([{ menu_item_id: BURGER }]);
    expect(await isOn(BURGER)).toBe(false);
    expect((await saveSettings(MANAGER, { sold_out_on_ingredient: false })).data).toMatchObject({ sold_out_on_ingredient: false, dishes_changed: 1 });
    expect(await isOn(BURGER)).toBe(true);
    expect(await closedDishesList()).toEqual([]);
  });

  it('switching it on closes the dishes whose ingredient is already out, and a dish a person switched off is left alone', async () => {
    const { beef } = await burgerStock(0, 20);
    const sugar = await newIngredient('Sugar', 'kg', 200);
    await setStock(sugar, 0, 0.2);
    await saveRecipe(MANAGER, CAKE, [{ ingredient_id: sugar, quantity: 50, unit: 'g' }]);
    await db.exec(`UPDATE public.menu_items SET is_available = false WHERE id = '${CAKE}'`);       // a person switched the cake off
    expect((await saveSettings(MANAGER, { sold_out_on_ingredient: true })).data).toMatchObject({ dishes_changed: 1 });
    expect(await closedDishesList()).toEqual([BURGER]);
    await db.query(`SELECT public.inv_move($1, 'count', 1000, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`, [sugar]);
    await db.query(`SELECT public.inv_after_stock_change(ARRAY[$1::uuid])`, [sugar]);
    expect(await isOn(CAKE)).toBe(false);                                 // never ours to switch back on
    void beef;
  });

  it('does not reopen a dish that a count of portions still holds at zero', async () => {
    const { beef } = await burgerStock(150, 20);
    await saveSettings(MANAGER, { sold_out_on_ingredient: true });
    await as(db, MANAGER, `SELECT public.admin_set_stock($1, 0, NULL, NULL, NULL, $2) AS r`, [BURGER, key()]);
    expect(await isOn(BURGER)).toBe(false);
    await db.query(`SELECT public.inv_move($1, 'sale', -150, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`, [beef]);
    await db.query(`SELECT public.inv_after_stock_change(ARRAY[$1::uuid])`, [beef]);
    await db.query(`SELECT public.inv_move($1, 'count', 2000, NULL, NULL, NULL, NULL, NULL, NULL, NULL)`, [beef]);
    await db.query(`SELECT public.inv_after_stock_change(ARRAY[$1::uuid])`, [beef]);
    expect(await onHand(beef)).toBe(2000);
    expect(await isOn(BURGER)).toBe(false);                               // D's count (0 portions) keeps it off
    expect(await closedDishesList()).toEqual([]);
  });

  it('is for this restaurant\'s managers only, and takes net or gross only', async () => {
    expect((await saveSettings(WAITER, { sold_out_on_ingredient: true })).error?.message).toMatch(/Only a manager of this restaurant/);
    expect((await saveSettings(null, { sold_out_on_ingredient: true })).error?.message).toMatch(/Sign in first/);
    expect((await saveSettings(MANAGER, { cost_basis: 'both' })).error?.message).toMatch(/net or gross/);
    expect((await saveSettings(OTHER_MANAGER, { sold_out_on_ingredient: true })).data).toMatchObject({ sold_out_on_ingredient: true });
    expect((await db.query<{ venue_id: string }>(`SELECT venue_id FROM public.inventory_settings`)).rows.map((r) => r.venue_id)).toEqual([OTHER_VENUE]);
    expect((await saveSettings(MANAGER, { cost_basis: 'gross' })).data).toMatchObject({ cost_basis: 'gross', sold_out_on_ingredient: false });
    await db.exec('SET ROLE anon');
    try { await expect(db.query(`SELECT public.admin_save_inventory_settings('{}'::jsonb, 'anon-key-0030')`)).rejects.toThrow(/permission denied/); } finally { await db.exec('RESET ROLE'); }
  });
});

// ================================================================ slice 5

interface CountLine { ingredient_id: string; name: string; unit: string; location_name: string | null; expected: number; counted: number | null;
  difference: number | null; difference_minor: number | null }
interface Count { id: string; status: string; name: string | null; location_id: string | null; location_name: string | null; counted_lines: number; total_lines: number;
  lines_counted: number | null; shortage_minor: number | null; surplus_minor: number | null; uncounted: string | null; lines: CountLine[]; replayed?: boolean }

const startCount = (who: string | null, location: string | null, name: string | null = null, k = key()) =>
  as<Count>(db, who, `SELECT public.admin_start_stock_count($1, $2, $3) AS r`, [location, name, k]);
const saveCounted = (who: string | null, count: string, lines: { ingredient_id: string; counted: number | string | null; unit?: string }[], k = key()) =>
  as<Count>(db, who, `SELECT public.admin_save_count_lines($1, $2::jsonb, $3) AS r`, [count, JSON.stringify(lines), k]);
const postCount = (who: string | null, count: string, uncounted: string | null = null, k = key()) =>
  as<Count>(db, who, `SELECT public.admin_post_stock_count($1, $2, $3) AS r`, [count, uncounted, k]);
const cancelCount = (who: string | null, count: string, k = key()) =>
  as<Count>(db, who, `SELECT public.admin_cancel_stock_count($1, $2) AS r`, [count, k]);
const readCount = (who: string | null, count: string) => as<Count>(db, who, `SELECT public.admin_stock_count($1) AS r`, [count]);
interface WriteOff { id: string; reason_code: string; note: string | null; person_label: string | null; total_minor: number; replayed?: boolean;
  lines: { ingredient_id: string; name: string; quantity: number; unit: string; value_minor: number }[] }
const writeOff = (who: string | null, doc: Record<string, unknown>, k = key()) =>
  as<WriteOff>(db, who, `SELECT public.admin_write_off($1::jsonb, $2) AS r`, [JSON.stringify(doc), k]);

/** A bar with a shelf order: two locations, four ingredients. */
async function barAndKitchen() {
  const bar = (await saveLocation(MANAGER, { name: 'Bar' })).data!.id;
  const kitchen = (await saveLocation(MANAGER, { name: 'Kitchen' })).data!.id;
  const coffee = await newIngredient('Coffee beans', 'kg', 3000, { location_id: bar, shelf_order: 2 });
  const sugar = await newIngredient('Sugar', 'kg', 200, { location_id: bar, shelf_order: 1 });
  const cola = await newIngredient('Cola 0.25', 'piece', 85, { location_id: bar, shelf_order: 3 });
  const flour = await newIngredient('Flour', 'kg', 100, { location_id: kitchen });
  await setStock(coffee, 5000, 3);
  await setStock(sugar, 8000, 0.2);
  await setStock(cola, 48, 85);
  await setStock(flour, 20000, 0.1);
  return { bar, kitchen, coffee, sugar, cola, flour };
}

describe('counts (popis)', () => {
  it('starts a count of a location with its ingredients in shelf order, expected as the books say', async () => {
    const m = await barAndKitchen();
    const k = key();
    const c = await startCount(MANAGER, m.bar, 'Monthly bar count', k);
    expect(c.error).toBeNull();
    expect(c.data).toMatchObject({ status: 'open', name: 'Monthly bar count', location_name: 'Bar', counted_lines: 0, total_lines: 3 });
    expect(c.data!.lines.map((l) => [l.name, l.expected, l.counted, l.unit])).toEqual([['Sugar', 8, null, 'kg'], ['Coffee beans', 5, null, 'kg'], ['Cola 0.25', 48, null, 'piece']]);
    expect((await startCount(MANAGER, m.bar, 'Monthly bar count', k)).data).toMatchObject({ id: c.data!.id, replayed: true });
    expect((await startCount(MANAGER, m.bar, 'Another name', k)).error?.message).toBe('idempotency_conflict');
    expect((await startCount(MANAGER, m.bar, 'Another')).error?.message).toMatch(/already an open count of Bar: finish it or cancel it first/);
    const all = await startCount(MANAGER, null);
    expect(all.data!.total_lines).toBe(4);
    expect(all.data!.lines.map((l) => l.location_name)).toEqual(['Bar', 'Bar', 'Bar', 'Kitchen']);
    expect((await startCount(MANAGER, null)).error?.message).toMatch(/already an open count of all locations/);
    expect((await audits(db, 'stock_count.started'))).toHaveLength(2);
  });

  it('refuses a location that is not this restaurant\'s and a count with nothing in it', async () => {
    const empty = (await saveLocation(MANAGER, { name: 'Cellar' })).data!.id;
    const theirs = (await saveLocation(OTHER_MANAGER, { name: 'Their bar' })).data!.id;
    expect((await startCount(MANAGER, empty)).error?.message).toMatch(/There is nothing to count: add ingredients to Cellar/);
    expect((await startCount(MANAGER, theirs)).error?.message).toMatch(/Location not found/);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.stock_counts`)).rows[0].n).toBe(0);
  });

  it('saves counted quantities as they are entered, in any unit of the same kind, and clears a line', async () => {
    const m = await barAndKitchen();
    const c = (await startCount(MANAGER, m.bar)).data!;
    const saved = await saveCounted(MANAGER, c.id, [{ ingredient_id: m.coffee, counted: 4500, unit: 'g' }, { ingredient_id: m.sugar, counted: '7.5' }, { ingredient_id: m.cola, counted: 0 }]);
    expect(saved.error).toBeNull();
    expect(saved.data).toMatchObject({ counted_lines: 3, total_lines: 3 });
    expect(saved.data!.lines.map((l) => [l.name, l.counted, l.difference, l.difference_minor])).toEqual([
      ['Sugar', 7.5, -0.5, -100],           // 500 g short at 0.2 a gram
      ['Coffee beans', 4.5, -0.5, -1500],   // 500 g short at 3 a gram
      ['Cola 0.25', 0, -48, -4080],
    ]);
    const cleared = await saveCounted(MANAGER, c.id, [{ ingredient_id: m.cola, counted: null }]);
    expect(cleared.data).toMatchObject({ counted_lines: 2 });
    expect(cleared.data!.lines.find((l) => l.name === 'Cola 0.25')).toMatchObject({ counted: null, difference: null });
    expect((await saveCounted(MANAGER, c.id, [{ ingredient_id: m.flour, counted: 1 }])).error?.message).toMatch(/not in this count/);
    expect((await saveCounted(MANAGER, c.id, [{ ingredient_id: m.coffee, counted: -1 }])).error?.message).toMatch(/Coffee beans: a count cannot be below zero/);
    expect((await saveCounted(MANAGER, c.id, [{ ingredient_id: m.coffee, counted: 1, unit: 'l' }])).error?.message).toMatch(/Cannot use l/);
    expect((await saveCounted(MANAGER, c.id, 'x' as never)).error?.message).toMatch(/counted lines as a list/);
    expect(num((await ingredient(m.coffee)).on_hand)).toBe(5000);       // nothing moves until it is posted
  });

  it('posts: stock becomes what was counted, the differences are valued at the average cost, with a stock card row each', async () => {
    const m = await barAndKitchen();
    const c = (await startCount(MANAGER, m.bar, 'Bar count')).data!;
    await saveCounted(MANAGER, c.id, [
      { ingredient_id: m.coffee, counted: 4.5, unit: 'kg' },       // 500 g short = 1500
      { ingredient_id: m.sugar, counted: 8.25, unit: 'kg' },       // 250 g over = 50
      { ingredient_id: m.cola, counted: 48 },                      // as expected
    ]);
    const k = key();
    const posted = await postCount(MANAGER, c.id, null, k);
    expect(posted.error).toBeNull();
    expect(posted.data).toMatchObject({ status: 'posted', lines_counted: 3, shortage_minor: 1500, surplus_minor: 50, uncounted: 'skip' });
    expect(posted.data!.lines.map((l) => [l.name, l.expected, l.counted, l.difference, l.difference_minor])).toEqual([
      ['Sugar', 8, 8.25, 0.25, 50], ['Coffee beans', 5, 4.5, -0.5, -1500], ['Cola 0.25', 48, 48, 0, 0],
    ]);
    expect([await onHand(m.coffee), await onHand(m.sugar), await onHand(m.cola)]).toEqual([4500, 8250, 48]);
    expect(await card(m.coffee)).toEqual([{ kind: 'count', q: '-500.0000', value: '-1500', balance: '4500.0000', note: 'Bar count', reason_code: null }]);
    expect(await card(m.cola)).toEqual([]);                                        // no difference, no movement
    expect((await db.query<{ p: number }>(`SELECT count_period AS p FROM public.ingredients WHERE id = $1`, [m.cola])).rows[0].p).toBe(1);   // but a new count period
    expect((await db.query<{ p: number }>(`SELECT count_period AS p FROM public.ingredients WHERE id = $1`, [m.flour])).rows[0].p).toBe(0);  // another location: untouched

    const audit = await audits(db, 'stock_count.posted');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: c.id, correlation_id: k, actor_user_id: MANAGER, venue_id: VENUE });
    expect(audit[0].after_state).toMatchObject({ lines_counted: 3, shortage_minor: 1500, surplus_minor: 50 });
    expect((await postCount(MANAGER, c.id, null, k)).data).toMatchObject({ id: c.id, replayed: true });
    expect((await postCount(MANAGER, c.id)).error?.message).toMatch(/already posted/);
    expect((await cancelCount(MANAGER, c.id)).error?.message).toMatch(/already posted/);
    expect((await saveCounted(MANAGER, c.id, [{ ingredient_id: m.coffee, counted: 1 }])).error?.message).toMatch(/This count is posted/);
    // Never edited, even by a direct write.
    await expect(db.query(`UPDATE public.stock_count_lines SET counted_base = 1 WHERE count_id = $1`, [c.id])).rejects.toThrow(/never edited/);
    await expect(db.query(`UPDATE public.stock_counts SET name = 'x' WHERE id = $1`, [c.id])).rejects.toThrow(/never edited/);
    expect(await onHand(m.coffee)).toBe(4500);
    // The room is free for the next count.
    expect((await startCount(MANAGER, m.bar)).error).toBeNull();
  });

  it('takes the books as they are when it is posted: a sale made while counting is not mistaken for a shortage', async () => {
    const { beef } = await burgerStock(5000, 20);
    const c = (await startCount(MANAGER, null)).data!;
    await saveCounted(MANAGER, c.id, [{ ingredient_id: beef, counted: 5000, unit: 'g' }]);        // counted before the sale
    await place([{ menu_item_id: BURGER, quantity: 2 }]);                                       // 300 g go out
    expect(await onHand(beef)).toBe(4700);
    const live = await readCount(MANAGER, c.id);
    expect(live.data!.lines.find((l) => l.name === 'Beef')).toMatchObject({ expected: 4.7, counted: 5, difference: 0.3 });
    const posted = await postCount(MANAGER, c.id);
    expect(posted.data!.lines.find((l) => l.name === 'Beef')).toMatchObject({ expected: 4.7, counted: 5, difference: 0.3 });    // 5 kg were on the shelf: a surplus of the 300 g
    expect(await onHand(beef)).toBe(5000);
  });

  it('leaves what was not counted alone, or counts it as none when asked, and refuses to post an empty count', async () => {
    const m = await barAndKitchen();
    const first = (await startCount(MANAGER, m.bar)).data!;
    expect((await postCount(MANAGER, first.id)).error?.message).toMatch(/Nothing has been counted yet/);
    await saveCounted(MANAGER, first.id, [{ ingredient_id: m.coffee, counted: 5, unit: 'kg' }]);
    expect((await postCount(MANAGER, first.id, 'everything')).error?.message).toMatch(/Leave what was not counted alone/);
    const skipped = await postCount(MANAGER, first.id, 'skip');
    expect(skipped.data).toMatchObject({ lines_counted: 1, shortage_minor: 0, surplus_minor: 0 });
    expect([await onHand(m.sugar), await onHand(m.cola)]).toEqual([8000, 48]);

    const second = (await startCount(MANAGER, m.bar)).data!;
    await saveCounted(MANAGER, second.id, [{ ingredient_id: m.coffee, counted: 5, unit: 'kg' }]);
    const zeroed = await postCount(MANAGER, second.id, 'zero');
    expect(zeroed.data).toMatchObject({ lines_counted: 3, uncounted: 'zero', shortage_minor: 1600 + 4080 });     // sugar 8 kg x 0.2 = 1600, cola 48 x 85 = 4080
    expect([await onHand(m.sugar), await onHand(m.cola)]).toEqual([0, 0]);
  });

  it('gives nothing back into a count that has been replaced: a sale before the count, cancelled after it', async () => {
    const { beef } = await burgerStock(5000, 20);
    const placed = await place([{ menu_item_id: BURGER }]);              // 150 g out: 4850
    const c = (await startCount(MANAGER, null)).data!;
    await saveCounted(MANAGER, c.id, [{ ingredient_id: beef, counted: 4850, unit: 'g' }]);
    await postCount(MANAGER, c.id);
    await cancel(WAITER, placed.data!.order_id);
    expect(await onHand(beef)).toBe(4850);
  });

  it('cancels an open count and changes nothing', async () => {
    const m = await barAndKitchen();
    const c = (await startCount(MANAGER, m.bar)).data!;
    await saveCounted(MANAGER, c.id, [{ ingredient_id: m.coffee, counted: 1, unit: 'kg' }]);
    const k = key();
    expect((await cancelCount(MANAGER, c.id, k)).data).toMatchObject({ status: 'cancelled' });
    expect((await cancelCount(MANAGER, c.id, k)).data).toMatchObject({ replayed: true });
    expect((await postCount(MANAGER, c.id)).error?.message).toMatch(/already cancelled/);
    expect(await onHand(m.coffee)).toBe(5000);
    expect(await audits(db, 'stock_count.cancelled')).toHaveLength(1);
  });

  it('is for this restaurant\'s managers only', async () => {
    const m = await barAndKitchen();
    expect((await startCount(WAITER, m.bar)).error?.message).toMatch(/Only a manager of this restaurant/);
    expect((await startCount(null, m.bar)).error?.message).toMatch(/Sign in first/);
    expect((await startCount(OTHER_MANAGER, m.bar)).error?.message).toMatch(/Location not found/);
    const c = (await startCount(MANAGER, m.bar)).data!;
    for (const who of [WAITER, OTHER_MANAGER]) {
      expect((await saveCounted(who, c.id, [])).error?.message, who).toMatch(/Only a manager|Count not found/);
      expect((await postCount(who, c.id)).error?.message, who).toMatch(/Only a manager|Count not found/);
      expect((await cancelCount(who, c.id)).error?.message, who).toMatch(/Only a manager|Count not found/);
      expect((await readCount(who, c.id)).error?.message, who).toMatch(/Only a manager|Count not found/);
    }
    for (const sql of [`SELECT public.admin_start_stock_count(NULL, NULL, 'anon-key-0040')`, `SELECT public.admin_save_count_lines(gen_random_uuid(), '[]'::jsonb, 'anon-key-0041')`,
                       `SELECT public.admin_post_stock_count(gen_random_uuid(), NULL, 'anon-key-0042')`, `SELECT public.admin_cancel_stock_count(gen_random_uuid(), 'anon-key-0043')`,
                       `SELECT public.admin_stock_count(gen_random_uuid())`, `SELECT * FROM public.stock_counts`, `SELECT * FROM public.stock_write_offs`]) {
      await db.exec('SET ROLE anon');
      try { await expect(db.query(sql)).rejects.toThrow(/permission denied/); } finally { await db.exec('RESET ROLE'); }
    }
  });
});

describe('write-offs (otpis)', () => {
  it('takes stock out for a reason, valued at the average cost, with who and why on the stock card and an audit row', async () => {
    const m = await barAndKitchen();
    const k = key();
    const w = await writeOff(MANAGER, { reason_code: 'staff_drink', person: 'Marko', note: 'End of shift', lines: [
      { ingredient_id: m.cola, quantity: 2, unit: 'piece' }, { ingredient_id: m.coffee, quantity: 18, unit: 'g' }] }, k);
    expect(w.error).toBeNull();
    expect(w.data).toMatchObject({ reason_code: 'staff_drink', person_label: 'Marko', note: 'End of shift', total_minor: 2 * 85 + 54 });
    expect(w.data!.lines.map((l) => [l.name, l.quantity, l.unit, l.value_minor])).toEqual([['Cola 0.25', 2, 'piece', 170], ['Coffee beans', 18, 'g', 54]]);
    expect([await onHand(m.cola), await onHand(m.coffee)]).toEqual([46, 4982]);
    expect(await card(m.cola)).toEqual([{ kind: 'write_off', q: '-2.0000', value: '-170', balance: '46.0000', note: 'End of shift', reason_code: 'staff_drink' }]);
    expect((await db.query<{ person_label: string; created_by: string }>(`SELECT person_label, created_by FROM public.stock_movements WHERE ingredient_id = $1`, [m.cola])).rows[0])
      .toEqual({ person_label: 'Marko', created_by: MANAGER });
    const audit = await audits(db, 'stock.written_off');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: w.data!.id, correlation_id: k, actor_user_id: MANAGER });
    expect(audit[0].after_state).toMatchObject({ reason_code: 'staff_drink', total_minor: 224 });
    expect((await writeOff(MANAGER, { reason_code: 'staff_drink', person: 'Marko', note: 'End of shift', lines: [
      { ingredient_id: m.cola, quantity: 2, unit: 'piece' }, { ingredient_id: m.coffee, quantity: 18, unit: 'g' }] }, k)).data).toMatchObject({ id: w.data!.id, replayed: true });
    expect((await writeOff(MANAGER, { reason_code: 'breakage', lines: [{ ingredient_id: m.cola, quantity: 1, unit: 'piece' }] }, k)).error?.message).toBe('idempotency_conflict');
    expect([await onHand(m.cola)]).toEqual([46]);
    await expect(db.query(`UPDATE public.stock_write_offs SET note = 'x'`)).rejects.toThrow(/never edited/);
    await expect(db.query(`UPDATE public.stock_write_off_lines SET quantity = 9`)).rejects.toThrow(/never edited/);
  });

  it('can take stock below zero, and asks for what it needs: a reason, a note for "other", who for a staff drink', async () => {
    const m = await barAndKitchen();
    const line = { ingredient_id: m.cola, quantity: 1, unit: 'piece' };
    const bad = async (doc: Record<string, unknown>) => (await writeOff(MANAGER, { lines: [line], ...doc })).error?.message;
    expect(await bad({ reason_code: undefined })).toMatch(/Say why: breakage, spoilage/);
    expect(await bad({ reason_code: 'theft' })).toMatch(/Say why/);
    expect(await bad({ reason_code: 'other' })).toMatch(/Write a note for what is written off as other/);
    expect(await bad({ reason_code: 'staff_meal' })).toMatch(/Say who had it/);
    expect(await bad({ reason_code: 'breakage', lines: [] })).toMatch(/Add what is written off/);
    expect(await bad({ reason_code: 'breakage', lines: [{ ...line, quantity: 0 }] })).toMatch(/Cola 0.25: the quantity must be more than zero/);
    expect(await bad({ reason_code: 'breakage', lines: [line, line] })).toMatch(/Cola 0.25: it is here twice/);
    expect(await bad({ reason_code: 'breakage', lines: [{ ...line, unit: 'kg' }] })).toMatch(/Cannot use kg for an ingredient counted in piece/);
    expect(await bad({ reason_code: 'breakage', lines: [{ ...line, ingredient_id: 'a1000000-0000-4000-8000-0000000000ee' }] })).toMatch(/Line 1: pick an ingredient from your list/);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.stock_write_offs`)).rows[0].n).toBe(0);
    expect(await onHand(m.cola)).toBe(48);
    const over = await writeOff(MANAGER, { reason_code: 'other', note: 'Fridge failed overnight', lines: [{ ...line, quantity: 60 }] });
    expect(over.error).toBeNull();
    expect(await onHand(m.cola)).toBe(-12);
    expect(over.data!.person_label).toBeNull();
  });

  it('is for this restaurant\'s managers only', async () => {
    const m = await barAndKitchen();
    const doc = { reason_code: 'breakage', lines: [{ ingredient_id: m.cola, quantity: 1, unit: 'piece' }] };
    expect((await writeOff(WAITER, doc)).error?.message).toMatch(/Only a manager of this restaurant/);
    expect((await writeOff(null, doc)).error?.message).toMatch(/Sign in first/);
    expect((await writeOff(OTHER_MANAGER, doc)).error?.message).toMatch(/Line 1: pick an ingredient from your list/);
    await db.exec('SET ROLE anon');
    try { await expect(db.query(`SELECT public.admin_write_off('{}'::jsonb, 'anon-key-0050')`)).rejects.toThrow(/permission denied/); } finally { await db.exec('RESET ROLE'); }
    expect(await onHand(m.cola)).toBe(48);
  });
});

// ================================================================ slice 6

const call = <T = unknown>(who: string | null, sql: string, params: unknown[] = []) => as<T>(db, who, sql, params);
const today = async () => (await db.query<{ d: string }>(`SELECT public.business_day()::text AS d`)).rows[0].d;
const csvOf = async (who: string | null, kind: string, from: string | null, to: string | null, count: string | null = null) =>
  call<string>(who, `SELECT public.admin_inventory_export($1, $2::date, $3::date, $4) AS r`, [kind, from, to, count]);

describe('reports and the accountant\'s export', () => {
  it('an overview of value, low stock, the last count and what is waiting', async () => {
    const m = await barAndKitchen();
    await saveIngredient(MANAGER, { id: m.coffee, name: 'Coffee beans', unit: 'kg', low_threshold: 6 });           // 5 kg on hand: low
    await saveIngredient(MANAGER, { id: m.cola, name: 'Cola 0.25', unit: 'piece', low_threshold: 12 });            // 48: fine
    await setStock(m.flour, -500, 0.1);                                                                              // negative
    const o = await call<{ currency: string; settings: { sold_out_on_ingredient: boolean; cost_basis: string }; ingredients: number; stock_value_minor: number;
      negative: number; low_count: number; low: { name: string; unit: string; on_hand: number; low_threshold: number; location_name: string }[];
      open_counts: number; goods_in_drafts: number; last_count: { shortage_minor: number } | null }>(MANAGER, `SELECT public.admin_inventory_overview() AS r`);
    expect(o.error).toBeNull();
    // coffee 5000 g x 3 = 15000, sugar 8000 x 0.2 = 1600, cola 48 x 85 = 4080, flour below zero = 0
    expect(o.data).toMatchObject({ currency: 'BAM', ingredients: 4, stock_value_minor: 20680, negative: 1, low_count: 1, open_counts: 0, goods_in_drafts: 0, last_count: null,
      settings: { sold_out_on_ingredient: false, cost_basis: 'net' } });
    expect(o.data!.low).toEqual([{ ingredient_id: m.coffee, name: 'Coffee beans', unit: 'kg', on_hand: 5, low_threshold: 6, location_name: 'Bar' }]);

    await draft([{ ingredient_id: m.coffee, quantity: 1, unit: 'kg', unit_cost_minor: 3000 }]);
    const c = (await startCount(MANAGER, m.bar)).data!;
    expect((await call<{ open_counts: number; goods_in_drafts: number }>(MANAGER, `SELECT public.admin_inventory_overview() AS r`)).data).toMatchObject({ open_counts: 1, goods_in_drafts: 1 });
    await saveCounted(MANAGER, c.id, [{ ingredient_id: m.coffee, counted: 4, unit: 'kg' }]);
    await postCount(MANAGER, c.id);
    const after = (await call<{ low_count: number; last_count: { shortage_minor: number; location_name: string; lines_counted: number } }>(MANAGER, `SELECT public.admin_inventory_overview() AS r`)).data!;
    expect(after.last_count).toMatchObject({ location_name: 'Bar', lines_counted: 1, shortage_minor: 3000 });
    expect((await call(WAITER, `SELECT public.admin_inventory_overview() AS r`)).error?.message).toMatch(/Only a manager/);
    expect((await call(OTHER_MANAGER, `SELECT public.admin_inventory_overview() AS r`)).data).toMatchObject({ ingredients: 0, stock_value_minor: 0, low: [] });
  });

  it('lists stock on hand with its value, by location, in each ingredient\'s own unit', async () => {
    const m = await barAndKitchen();
    const old = await newIngredient('Old syrup', 'l', 400);
    await saveIngredient(MANAGER, { id: old, name: 'Old syrup', unit: 'l', is_active: false });
    const r = await call<{ currency: string; total_value_minor: number; ingredients: { name: string; unit: string; location_name: string | null; on_hand: number; cost_minor: number;
      value_minor: number; low: boolean; negative: boolean }[] }>(MANAGER, `SELECT public.admin_stock_report(NULL, false) AS r`);
    expect(r.data!.ingredients.map((i) => [i.name, i.location_name, i.unit, i.on_hand, i.cost_minor, i.value_minor])).toEqual([
      ['Sugar', 'Bar', 'kg', 8, 200, 1600], ['Coffee beans', 'Bar', 'kg', 5, 3000, 15000], ['Cola 0.25', 'Bar', 'piece', 48, 85, 4080], ['Flour', 'Kitchen', 'kg', 20, 100, 2000],
    ]);
    expect(r.data!.total_value_minor).toBe(22680);
    expect((await call<{ ingredients: unknown[] }>(MANAGER, `SELECT public.admin_stock_report($1, false) AS r`, [m.kitchen])).data!.ingredients).toHaveLength(1);
    expect((await call<{ ingredients: unknown[] }>(MANAGER, `SELECT public.admin_stock_report(NULL, true) AS r`)).data!.ingredients).toHaveLength(5);
    expect((await call(WAITER, `SELECT public.admin_stock_report(NULL, false) AS r`)).error?.message).toMatch(/Only a manager/);
  });

  it('gives an ingredient\'s stock card: every movement, newest first, with who, why and the order behind a sale', async () => {
    const { beef } = await burgerStock(5000, 20);
    const d = await draft([{ ingredient_id: beef, quantity: 1, unit: 'kg', unit_cost_minor: 2000 }]);
    await postReceipt(MANAGER, d.data!.id);
    const placed = await place([{ menu_item_id: BURGER }]);
    await writeOff(MANAGER, { reason_code: 'staff_meal', person: 'Marko', lines: [{ ingredient_id: beef, quantity: 100, unit: 'g' }] });
    const code = (await db.query<{ order_code: string }>(`SELECT order_code FROM public.orders WHERE id = $1`, [placed.data!.order_id])).rows[0].order_code;
    const r = await call<{ ingredient: { on_hand: number; unit: string }; movements: { kind: string; quantity: number; balance: number; person: string | null; reason_code: string | null; order_code: string | null }[] }>(
      MANAGER, `SELECT public.admin_stock_card($1, 50) AS r`, [beef]);
    expect(r.data!.ingredient).toMatchObject({ unit: 'kg', on_hand: 5.75 });
    expect(r.data!.movements.map((x) => [x.kind, x.quantity, x.balance, x.person, x.reason_code, x.order_code])).toEqual([
      ['write_off', -0.1, 5.75, 'Marko', 'staff_meal', null],
      ['sale', -0.15, 5.85, null, null, code],
      ['goods_in', 1, 6, null, null, null],
    ]);
    expect((await call<{ movements: unknown[] }>(MANAGER, `SELECT public.admin_stock_card($1, 1) AS r`, [beef])).data!.movements).toHaveLength(1);
    expect((await call(OTHER_MANAGER, `SELECT public.admin_stock_card($1, 10) AS r`, [beef])).error?.message).toMatch(/Ingredient not found/);
    expect((await call(WAITER, `SELECT public.admin_stock_card($1, 10) AS r`, [beef])).error?.message).toMatch(/Only a manager/);
  });

  it('adds up a period: received, used by the recipes, written off, count differences, and the actual use they make', async () => {
    const m = await barAndKitchen();
    const day = await today();
    const sugarRecipe = [{ ingredient_id: m.sugar, quantity: 50, unit: 'g' }];
    await saveRecipe(MANAGER, CAKE, sugarRecipe);
    const d = await draft([{ ingredient_id: m.sugar, quantity: 10, unit: 'kg', unit_cost_minor: 200 }]);          // +10 kg
    await postReceipt(MANAGER, d.data!.id);
    const sold = await place([{ menu_item_id: CAKE, quantity: 4 }]);                                           // -200 g
    const cancelled = await place([{ menu_item_id: CAKE, quantity: 2 }]);                                      // -100 g, given back
    await cancel(WAITER, cancelled.data!.order_id);
    await writeOff(MANAGER, { reason_code: 'spoilage', lines: [{ ingredient_id: m.sugar, quantity: 300, unit: 'g' }] });     // -300 g
    const c = (await startCount(MANAGER, m.bar)).data!;
    await saveCounted(MANAGER, c.id, [{ ingredient_id: m.sugar, counted: 17.4, unit: 'kg' }]);                // books say 17.5 kg: 100 g short
    await postCount(MANAGER, c.id);
    void sold;
    const r = await call<{ ingredients: { name: string; unit: string; received: number; used_by_sales: number; written_off: number; count_difference: number; actual_use: number;
      received_minor: number; used_by_sales_minor: number; written_off_minor: number; count_difference_minor: number; actual_use_minor: number }[] }>(
      MANAGER, `SELECT public.admin_consumption_report($1::date, $1::date) AS r`, [day]);
    expect(r.error).toBeNull();
    const sugar = r.data!.ingredients.find((i) => i.name === 'Sugar')!;
    expect(sugar).toMatchObject({ unit: 'kg', received: 10, used_by_sales: 0.2, written_off: 0.3, count_difference: -0.1, actual_use: 0.6 });
    // Valued at the average cost: 200 g, 300 g and 100 g at 0.2 a gram
    expect(sugar).toMatchObject({ received_minor: 2000, used_by_sales_minor: 40, written_off_minor: 60, count_difference_minor: -20, actual_use_minor: 120 });
    expect(r.data!.ingredients.map((i) => i.name)).toEqual(['Sugar']);                         // only what moved
    expect(await onHand(m.sugar)).toBe(17400);
    const wrong = await call(MANAGER, `SELECT public.admin_consumption_report($1::date, $2::date) AS r`, ['2026-01-02', '2026-01-01']);
    expect(wrong.error?.message).toMatch(/Pick a period of at most a year/);
    expect((await call<{ ingredients: unknown[] }>(MANAGER, `SELECT public.admin_consumption_report($1::date, $1::date) AS r`, ['2020-01-01'])).data!.ingredients).toEqual([]);
    expect((await call(WAITER, `SELECT public.admin_consumption_report($1::date, $1::date) AS r`, [day])).error?.message).toMatch(/Only a manager/);
  });

  it('reports food cost % per dish and per category, over what was sold, and does not guess a dish with no cost', async () => {
    const { beef } = await burgerStock();
    await db.exec(`UPDATE public.menu_items SET price = 18.50, tax_rate_bp = 1700 WHERE id = '${BURGER}'; UPDATE public.menu_items SET food_cost = 3.00, price = 11.70, tax_rate_bp = 1700 WHERE id = '${SOUP}';`);
    await saveRecipe(MANAGER, BURGER, [{ ingredient_id: beef, quantity: 150, unit: 'g' }]);                       // 3.00 KM
    await place([{ menu_item_id: BURGER, quantity: 3 }]);
    await place([{ menu_item_id: SOUP, quantity: 1 }]);
    await db.exec(`UPDATE public.orders SET released_to_kitchen_at = COALESCE(released_to_kitchen_at, now())`);
    const r = await call<{ days: number; dishes: { name: string; net_price: number; food_cost: number | null; food_cost_source: string; cost_pct: number | null; margin: number | null; units: number }[];
      categories: { category: string; dishes: number; with_cost: number; with_recipe: number; units: number; net_sales_minor: number; cost_minor: number; cost_pct: number }[];
      coverage: { dishes: number; with_cost: number; with_recipe: number }; total: { units: number; cost_pct: number | null } }>(MANAGER, `SELECT public.admin_food_cost_report(28) AS r`);
    expect(r.error).toBeNull();
    const byName = (n: string) => r.data!.dishes.find((d) => d.name === n)!;
    // 18.50 less 17 % VAT is 15.81; 3.00 / 15.81 = 19.0 %; the margin is 12.81
    expect(byName('House Burger')).toMatchObject({ net_price: 15.81, food_cost: 3, food_cost_source: 'recipe', cost_pct: 19, margin: 12.81, units: 3 });
    expect(byName('Lentil Soup')).toMatchObject({ net_price: 10, food_cost: 3, food_cost_source: 'manual', cost_pct: 30, margin: 7, units: 1 });
    expect(byName('Turkish Eggs')).toMatchObject({ food_cost: null, cost_pct: null, margin: null, units: 0 });
    // The category: cost over sales without VAT, only over dishes that have a cost.
    const food = r.data!.categories.find((c) => c.category === 'Food')!;
    expect(food).toMatchObject({ dishes: 5, with_cost: 2, with_recipe: 1, units: 4 });
    expect(food.cost_minor).toBe(3 * 300 + 1 * 300);
    expect(food.net_sales_minor).toBe(Math.round(3 * 1850 / 1.17) + Math.round(1170 / 1.17));
    expect(food.cost_pct).toBeCloseTo((1200 / (3 * 1850 / 1.17 + 1000)) * 100, 1);
    expect(r.data!.coverage).toEqual({ dishes: 5, with_cost: 2, with_recipe: 1 });
    expect(r.data!.total.units).toBe(4);
    expect((await call<{ days: number }>(MANAGER, `SELECT public.admin_food_cost_report(100000) AS r`)).data!.days).toBe(366);
    expect((await call(WAITER, `SELECT public.admin_food_cost_report(28) AS r`)).error?.message).toMatch(/Only a manager/);
    // Another restaurant's report holds none of this restaurant's dishes.
    expect((await call<{ dishes: unknown[] }>(OTHER_MANAGER, `SELECT public.admin_food_cost_report(28) AS r`)).data!.dishes.map((d) => (d as { name: string }).name)).toEqual(['Pizza']);
  });

  it('exports for the accountant as CSV: semicolons, decimal commas, quoted text, safe in a spreadsheet', async () => {
    const m = await barAndKitchen();
    const day = await today();
    const supplier = (await saveSupplier(MANAGER, { name: 'Bosnia Coffee d.o.o.' })).data!.id;
    const d = await draft([{ ingredient_id: m.coffee, quantity: 2.5, unit: 'kg', unit_cost_minor: 2800 }, { ingredient_id: m.sugar, quantity: 10, unit: 'kg', unit_cost_minor: 190, vat_rate_bp: 0 }],
      { supplier_id: supplier, document_number: '=RN-1001', document_date: day });
    await postReceipt(MANAGER, d.data!.id);
    await reverseReceipt(MANAGER, d.data!.id, 'Wrong note');
    await draft([{ ingredient_id: m.flour, quantity: 1, unit: 'kg', unit_cost_minor: 100 }], { document_number: 'DRAFT-1' });

    const goods = (await csvOf(MANAGER, 'goods_in', day, day)).data!;
    const rows = goods.split('\n');
    expect(rows[0]).toBe('date;document;supplier;kind;status;ingredient;quantity;unit;price_net;vat_rate;net;vat;gross;currency');
    expect(rows).toHaveLength(1 + 2 + 2);                                           // the delivery, its storno; a draft is not exported
    expect(rows[1]).toBe(`${day};"'=RN-1001";"Bosnia Coffee d.o.o.";receipt;reversed;"Coffee beans";2,5;kg;28,00;17;70,00;11,90;81,90;BAM`);
    expect(rows[2]).toContain(';"Sugar";10;kg;1,90;0;19,00;0,00;19,00;BAM');
    expect(rows[3]).toContain(';storno;posted;"Coffee beans";-2,5;kg;28,00;17;-70,00;-11,90;-81,90;BAM');
    expect(goods).not.toContain('DRAFT-1');

    const stock = (await csvOf(MANAGER, 'stock_list', null, null)).data!.split('\n');
    expect(stock[0]).toBe('ingredient;location;unit;on_hand;average_cost;value;low_level;currency');
    expect(stock[1]).toBe('"Sugar";"Bar";kg;8;2,00;16,00;;BAM');
    expect(stock).toHaveLength(5);

    const c = (await startCount(MANAGER, m.bar, 'Bar, December')).data!;
    await saveCounted(MANAGER, c.id, [{ ingredient_id: m.coffee, counted: 4.5, unit: 'kg' }, { ingredient_id: m.sugar, counted: 8, unit: 'kg' }]);
    await postCount(MANAGER, c.id);
    const diffs = (await csvOf(MANAGER, 'count_differences', null, null, c.id)).data!.split('\n');
    expect(diffs[0]).toBe('date;count;location;ingredient;unit;expected;counted;difference;average_cost;difference_value;currency');
    expect(diffs).toHaveLength(3);
    expect(diffs[1]).toBe(`${day};"Bar, December";"Bar";"Sugar";kg;8;8;0;2,00;0,00;BAM`);
    expect(diffs[2]).toBe(`${day};"Bar, December";"Bar";"Coffee beans";kg;5;4,5;-0,5;30,00;-15,00;BAM`);
    expect((await csvOf(MANAGER, 'count_differences', day, day)).data!.split('\n')).toHaveLength(3);

    await writeOff(MANAGER, { reason_code: 'staff_drink', person: 'Marko "Mak" Z', note: '@lunch', lines: [{ ingredient_id: m.cola, quantity: 2, unit: 'piece' }] });
    const wo = (await csvOf(MANAGER, 'write_offs', day, day)).data!.split('\n');
    expect(wo[0]).toBe('date;reason;person;note;ingredient;quantity;unit;value;currency');
    expect(wo[1]).toBe(`${day};staff_drink;"Marko ""Mak"" Z";"'@lunch";"Cola 0.25";2;piece;1,70;BAM`);

    expect((await audits(db, 'inventory.exported')).length).toBe(5);
  });

  it('refuses an export nobody may have: a waiter, a guest, another restaurant\'s manager sees only its own, a bad kind or period', async () => {
    const m = await barAndKitchen();
    const day = await today();
    expect((await csvOf(WAITER, 'stock_list', null, null)).error?.message).toMatch(/Only a manager/);
    expect((await csvOf(null, 'stock_list', null, null)).error?.message).toMatch(/Sign in first/);
    expect((await csvOf(OTHER_MANAGER, 'stock_list', null, null)).data).toBe('ingredient;location;unit;on_hand;average_cost;value;low_level;currency');
    expect((await csvOf(MANAGER, 'ledger', day, day)).error?.message).toMatch(/Unknown export/);
    expect((await csvOf(MANAGER, 'goods_in', '2026-01-01', '2027-06-01')).error?.message).toMatch(/Pick a period of at most a year/);
    expect((await csvOf(MANAGER, 'write_offs', null, null)).error?.message).toMatch(/Pick a period/);
    const c = (await startCount(MANAGER, m.bar)).data!;
    expect((await csvOf(OTHER_MANAGER, 'count_differences', day, day, c.id)).data).toBe('date;count;location;ingredient;unit;expected;counted;difference;average_cost;difference_value;currency');
    for (const sql of [`SELECT public.admin_inventory_export('stock_list', NULL, NULL, NULL)`, `SELECT public.admin_inventory_overview()`, `SELECT public.admin_stock_report(NULL, false)`,
                       `SELECT public.admin_stock_card(gen_random_uuid(), 1)`, `SELECT public.admin_consumption_report(NULL, NULL)`, `SELECT public.admin_food_cost_report(28)`,
                       `SELECT public.inv_csv_text('x')`, `SELECT * FROM public.stock_movements`]) {
      await db.exec('SET ROLE anon');
      try { await expect(db.query(sql)).rejects.toThrow(/permission denied/); } finally { await db.exec('RESET ROLE'); }
    }
    const f = async (sql: string) => (await db.query<{ v: string }>(sql)).rows[0].v;
    expect(await f(`SELECT public.inv_csv_num(1.50000) AS v`)).toBe('1,5');
    expect(await f(`SELECT public.inv_csv_num(NULL) AS v`)).toBe('');
    expect(await f(`SELECT public.inv_csv_money(1234.5) AS v`)).toBe('12,35');
    expect(await f(`SELECT public.inv_csv_text('-5 degrees') AS v`)).toBe(`"'-5 degrees"`);
    expect(await f(`SELECT public.inv_csv_text(NULL) AS v`)).toBe('""');
  });
});
