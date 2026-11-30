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
  BURGER, CAKE, EGGS, MANAGER, OTHER_DISH, OTHER_MANAGER, SOUP, STEW, VENUE, WAITER, as, audits, key, seedMenuTime, type Db,
} from './d-harness';

let db: Db;

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await seedMenuTime(db);
  await db.exec(`
    TRUNCATE public.stock_movements, public.ingredients, public.inventory_suppliers, public.inventory_locations,
             public.inventory_settings, public.modifier_groups RESTART IDENTITY CASCADE;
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
    const r = await saveRecipe(MANAGER, BURGER, [
      { ingredient_id: beef, quantity: 150, unit: 'g' },
      { ingredient_id: bun, quantity: 1, unit: 'piece' },
      { ingredient_id: lettuce, quantity: 30, unit: 'g', waste_pct: 25 },   // 30 g left after 25 % waste: 40 g bought
    ], {}, k);
    expect(r.error).toBeNull();
    // 150 x 2 + 40 + 40 x 0.4 = 356 minor
    expect(r.data).toMatchObject({ cost_minor: 356, food_cost: 3.56, food_cost_source: 'recipe', portions: 1 });
    expect(await dish(BURGER)).toEqual({ food_cost: '3.56', source: 'recipe' });
    expect(r.data!.lines.map((l) => [l.unit, num(l.quantity)])).toEqual([['g', 150], ['piece', 1], ['g', 30]]);

    const audit = await audits(db, 'recipe.saved');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity_id: BURGER, correlation_id: k, actor_user_id: MANAGER, venue_id: VENUE });
    expect((await saveRecipe(MANAGER, BURGER, [{ ingredient_id: beef, quantity: 150, unit: 'g' }], {}, k)).error?.message).toBe('idempotency_conflict');
    expect((await saveRecipe(MANAGER, BURGER, r.data!.lines.map((l) => ({ ingredient_id: l.ingredient_id, quantity: num(l.quantity), unit: l.unit, waste_pct: num(l.waste_pct) })), {}, k)).data)
      .toMatchObject({ replayed: true });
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
