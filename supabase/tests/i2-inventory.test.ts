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
  BURGER, CAKE, EGGS, MANAGER, OTHER_MANAGER, OTHER_VENUE, SOUP, STEW, VENUE, WAITER, as, audits, key, seedMenuTime, type Db,
} from './d-harness';

let db: Db;

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await seedMenuTime(db);
  await db.exec(`
    TRUNCATE public.stock_movements, public.ingredients, public.inventory_suppliers, public.inventory_locations,
             public.inventory_settings RESTART IDENTITY CASCADE;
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

void [BURGER, CAKE, EGGS, SOUP, STEW, OTHER_VENUE];
