/**
 * Demo seed for the inventory (supabase/migrations/20261218*): Casa Demo's ingredients, recipes, deliveries and one
 * count, so the stock page, the reports and menu engineering show something real.
 *
 *   - Three places (Bar, Kitchen, Store room) and two made-up suppliers.
 *   - Thirty ingredients with the cost per unit of a real price list, low levels on the bar's.
 *   - Recipes for the coffees (milk options replace cow milk, an extra shot adds coffee), a few drinks, the three
 *     burgers, fries and two mains. Their food cost is COMPUTED from the recipe at the average cost, so menu
 *     engineering shows real margins for them; the rest of the menu keeps the cost typed by hand.
 *   - Three posted goods-in documents over the last weeks (the third at a higher coffee price, so the average
 *     moves), and one count of the bar with small differences.
 *
 * Called by seedPhase1() on the first seed and on every keepAlive, so it is idempotent: fixed ids and
 * ON CONFLICT DO NOTHING for the master data, and the documents and the count only when they are not there
 * (looked up by their document number and name). What the demo's own orders take out of stock afterwards stays.
 * Documents and the count go through the real admin functions as the demo manager, then are dated back.
 */
import type { SqlDb } from '../../backend/types';
import { RESTAURANT } from '../../brand';
import { ITEM } from '../menu';
import { MANAGER } from '../restaurant';
import { addDays, asRestore, atLocal, businessDay, iso } from '../util';

const VENUE = RESTAURANT.dbId;

type Unit = 'g' | 'kg' | 'ml' | 'l' | 'piece';

const id = (prefix: string, n: number) => `${prefix}00000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** Fixed ids: 1ac… places, 1ad… suppliers, 1ab… ingredients. */
const PLACE = { bar: id('1ac', 1), kitchen: id('1ac', 2), store: id('1ac', 3) } as const;
const SUPPLIER = { kafa: id('1ad', 1), svjeze: id('1ad', 2) } as const;

interface Ing { key: string; name: string; unit: Unit; cost: number; place: keyof typeof PLACE; supplier: keyof typeof SUPPLIER; low?: number; shelf: number }

/** cost: minor units per unit (2800 = 28.00 KM a kg); low: in the unit. */
const INGREDIENTS: Ing[] = [
  { key: 'coffee', name: 'Coffee beans', unit: 'kg', cost: 3200, place: 'bar', supplier: 'kafa', low: 3, shelf: 1 },
  { key: 'cow', name: 'Cow milk', unit: 'l', cost: 190, place: 'bar', supplier: 'svjeze', low: 20, shelf: 2 },
  { key: 'oat', name: 'Oat milk', unit: 'l', cost: 340, place: 'bar', supplier: 'svjeze', low: 6, shelf: 3 },
  { key: 'almond', name: 'Almond milk', unit: 'l', cost: 390, place: 'bar', supplier: 'svjeze', low: 4, shelf: 4 },
  { key: 'lactosefree', name: 'Lactose-free milk', unit: 'l', cost: 260, place: 'bar', supplier: 'svjeze', low: 4, shelf: 5 },
  { key: 'vanilla', name: 'Vanilla syrup', unit: 'l', cost: 1100, place: 'bar', supplier: 'kafa', low: 0.5, shelf: 6 },
  { key: 'matcha', name: 'Matcha powder', unit: 'kg', cost: 6500, place: 'bar', supplier: 'kafa', low: 0.3, shelf: 7 },
  { key: 'cocoa', name: 'Cocoa powder', unit: 'kg', cost: 900, place: 'bar', supplier: 'kafa', low: 0.5, shelf: 8 },
  { key: 'sugar', name: 'Sugar', unit: 'kg', cost: 190, place: 'bar', supplier: 'kafa', low: 3, shelf: 9 },
  { key: 'lemons', name: 'Lemons', unit: 'kg', cost: 250, place: 'bar', supplier: 'svjeze', low: 1.5, shelf: 10 },
  { key: 'mint', name: 'Fresh mint', unit: 'piece', cost: 80, place: 'bar', supplier: 'svjeze', low: 6, shelf: 11 },
  { key: 'cola', name: 'Cola 0.25 l', unit: 'piece', cost: 85, place: 'bar', supplier: 'kafa', low: 24, shelf: 12 },
  { key: 'water', name: 'Still water 0.5 l', unit: 'piece', cost: 40, place: 'bar', supplier: 'kafa', low: 24, shelf: 13 },
  { key: 'beef', name: 'Ground beef', unit: 'kg', cost: 1450, place: 'kitchen', supplier: 'svjeze', low: 4, shelf: 1 },
  { key: 'chicken', name: 'Chicken fillet', unit: 'kg', cost: 950, place: 'kitchen', supplier: 'svjeze', low: 3, shelf: 2 },
  { key: 'bun', name: 'Burger bun', unit: 'piece', cost: 45, place: 'kitchen', supplier: 'svjeze', low: 30, shelf: 3 },
  { key: 'cheddar', name: 'Cheddar', unit: 'kg', cost: 1100, place: 'kitchen', supplier: 'svjeze', low: 0.8, shelf: 4 },
  { key: 'lettuce', name: 'Lettuce', unit: 'kg', cost: 400, place: 'kitchen', supplier: 'svjeze', low: 1, shelf: 5 },
  { key: 'tomato', name: 'Tomatoes', unit: 'kg', cost: 280, place: 'kitchen', supplier: 'svjeze', low: 2, shelf: 6 },
  { key: 'potato', name: 'Potatoes', unit: 'kg', cost: 120, place: 'store', supplier: 'svjeze', low: 8, shelf: 1 },
  { key: 'oil', name: 'Cooking oil', unit: 'l', cost: 380, place: 'store', supplier: 'svjeze', low: 3, shelf: 2 },
  { key: 'fettuccine', name: 'Fettuccine', unit: 'kg', cost: 320, place: 'store', supplier: 'svjeze', low: 2, shelf: 3 },
  { key: 'mushrooms', name: 'Mushrooms', unit: 'kg', cost: 900, place: 'kitchen', supplier: 'svjeze', low: 1.5, shelf: 7 },
  { key: 'cream', name: 'Cooking cream', unit: 'l', cost: 520, place: 'kitchen', supplier: 'svjeze', low: 2, shelf: 8 },
  { key: 'parmesan', name: 'Parmesan', unit: 'kg', cost: 2800, place: 'kitchen', supplier: 'svjeze', low: 0.5, shelf: 9 },
  { key: 'butter', name: 'Butter', unit: 'kg', cost: 1100, place: 'kitchen', supplier: 'svjeze', low: 0.8, shelf: 10 },
  { key: 'rice', name: 'Arborio rice', unit: 'kg', cost: 520, place: 'store', supplier: 'svjeze', low: 2, shelf: 4 },
  { key: 'pesto', name: 'Basil pesto', unit: 'kg', cost: 2400, place: 'kitchen', supplier: 'svjeze', low: 0.5, shelf: 11 },
  { key: 'eggs', name: 'Eggs', unit: 'piece', cost: 28, place: 'kitchen', supplier: 'svjeze', low: 30, shelf: 12 },
  { key: 'olive', name: 'Olive oil', unit: 'l', cost: 1100, place: 'store', supplier: 'svjeze', low: 1, shelf: 5 },
];

const ING_ID = Object.fromEntries(INGREDIENTS.map((i, n) => [i.key, id('1ab', n + 1)])) as Record<string, string>;
export const DEMO_INGREDIENT_IDS = ING_ID;

type Line = [ingredient: string, quantity: number, unit: Unit, waste?: number];

/** What one portion uses (the dish's yield is 1). */
const RECIPES: [dish: string, lines: Line[]][] = [
  [ITEM.espresso, [['coffee', 9, 'g']]],
  [ITEM.cappuccino, [['coffee', 9, 'g'], ['cow', 150, 'ml']]],
  [ITEM.flatWhite, [['coffee', 14, 'g'], ['cow', 120, 'ml']]],
  [ITEM.latte, [['coffee', 9, 'g'], ['cow', 220, 'ml']]],
  [ITEM.icedLatte, [['coffee', 9, 'g'], ['cow', 180, 'ml']]],
  [ITEM.matcha, [['matcha', 3, 'g'], ['cow', 200, 'ml'], ['sugar', 5, 'g']]],
  [ITEM.hotChocolate, [['cocoa', 25, 'g'], ['cow', 200, 'ml'], ['sugar', 8, 'g']]],
  [ITEM.lemonMint, [['lemons', 60, 'g'], ['mint', 1, 'piece'], ['sugar', 15, 'g']]],
  [ITEM.cola, [['cola', 1, 'piece']]],
  [ITEM.water, [['water', 1, 'piece']]],
  [ITEM.casaBurger, [['beef', 150, 'g'], ['bun', 1, 'piece'], ['cheddar', 20, 'g'], ['lettuce', 20, 'g', 20], ['tomato', 30, 'g', 10]]],
  [ITEM.chickenBurger, [['chicken', 140, 'g'], ['bun', 1, 'piece'], ['lettuce', 20, 'g', 20], ['tomato', 30, 'g', 10]]],
  [ITEM.smashBurger, [['beef', 160, 'g'], ['bun', 1, 'piece'], ['cheddar', 20, 'g']]],
  [ITEM.fries, [['potato', 250, 'g', 15], ['oil', 15, 'ml']]],
  [ITEM.fettuccine, [['fettuccine', 120, 'g'], ['mushrooms', 100, 'g', 10], ['cream', 60, 'ml'], ['parmesan', 15, 'g'], ['butter', 10, 'g']]],
  [ITEM.pestoRisotto, [['rice', 90, 'g'], ['pesto', 40, 'g'], ['parmesan', 15, 'g'], ['olive', 10, 'ml']]],
];

/** The ids of src/demo/seed/phase1/modifiers.ts (group, option): milk 2.x, coffee extras 3.x, burger extras 4.x. */
const option = (group: number, n: number) => `a5a00000-0000-4000-8000-${String(group).padStart(2, '0')}${String(n).padStart(2, '0')}00000000`;
export const DEMO_OPTION_IDS = {
  oat: option(2, 2), almond: option(2, 3), lactoseFree: option(2, 4), extraShot: option(3, 1), vanilla: option(3, 2),
  extraCheese: option(4, 1), friedEgg: option(4, 2), extraPatty: option(4, 4),
} as const;

/** Per option unit: milk replaces the dish's cow milk, the rest adds. */
const OPTION_LINES: [optionId: string, ingredient: string, quantity: number, unit: Unit, replaces?: string][] = [
  [DEMO_OPTION_IDS.oat, 'oat', 180, 'ml', 'cow'],
  [DEMO_OPTION_IDS.almond, 'almond', 180, 'ml', 'cow'],
  [DEMO_OPTION_IDS.lactoseFree, 'lactosefree', 180, 'ml', 'cow'],
  [DEMO_OPTION_IDS.extraShot, 'coffee', 9, 'g'],
  [DEMO_OPTION_IDS.vanilla, 'vanilla', 15, 'ml'],
  [DEMO_OPTION_IDS.extraCheese, 'cheddar', 20, 'g'],
  [DEMO_OPTION_IDS.friedEgg, 'eggs', 1, 'piece'],
  [DEMO_OPTION_IDS.extraPatty, 'beef', 150, 'g'],
];

interface Delivery { number: string; supplier: keyof typeof SUPPLIER; daysAgo: number; price: Record<string, number>; lines: [ingredient: string, quantity: number][] }

/** Prices are per the ingredient's unit, net of VAT; a key left out of `price` is bought at the list cost. */
const DELIVERIES: Delivery[] = [
  { number: 'KP-2418', supplier: 'kafa', daysAgo: 24, price: {}, lines: [['coffee', 10], ['vanilla', 2], ['matcha', 1], ['cocoa', 3], ['sugar', 25], ['cola', 96], ['water', 96]] },
  {
    number: 'ST-7731', supplier: 'svjeze', daysAgo: 11, price: {},
    lines: [['cow', 120], ['oat', 24], ['almond', 12], ['lactosefree', 12], ['lemons', 8], ['mint', 30], ['beef', 25], ['chicken', 12], ['bun', 200], ['cheddar', 4], ['lettuce', 6],
      ['tomato', 10], ['potato', 60], ['oil', 20], ['fettuccine', 8], ['mushrooms', 6], ['cream', 10], ['parmesan', 2], ['butter', 3], ['rice', 8], ['pesto', 2], ['eggs', 120], ['olive', 5]],
  },
  { number: 'KP-2455', supplier: 'kafa', daysAgo: 3, price: { coffee: 3350 }, lines: [['coffee', 8], ['sugar', 10], ['cola', 48], ['water', 48]] },
];

/** The bar count: what was found against what the books expected (counted = expected + delta, in the ingredient's unit). */
const COUNT_NAME = 'Bar count';
const COUNT_DELTAS: Record<string, number> = { coffee: -0.15, cow: -2.5, sugar: 0.4, cola: -2, lemons: -0.3, mint: -2, matcha: -0.04 };

async function asManager<T>(db: SqlDb, work: () => Promise<T>): Promise<T> {
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false), set_config('tirumi.venue', $2, false)`, [MANAGER.id, VENUE]);
  try {
    return await work();
  } finally {
    await db.query(`SELECT set_config('request.jwt.claim.sub', '', false), set_config('tirumi.venue', '', false)`);
  }
}

export async function seedInventory(db: SqlDb, now: Date): Promise<void> {
  // A database without the inventory's migration has nothing to seed into.
  const { rows: has } = await db.query<{ ok: boolean }>(`SELECT to_regclass('public.ingredients') IS NOT NULL AND to_regclass('public.modifier_options') IS NOT NULL AS ok`);
  if (!has[0]?.ok) return;

  const place = (key: keyof typeof PLACE, name: string, order: number) => db.query(
    `INSERT INTO public.inventory_locations(id, venue_id, name, sort_order) VALUES ($1::text::uuid, $2::text::uuid, $3, $4) ON CONFLICT (id) DO NOTHING`, [PLACE[key], VENUE, name, order]);
  await place('bar', 'Bar', 1); await place('kitchen', 'Kitchen', 2); await place('store', 'Store room', 3);
  const supplier = (key: keyof typeof SUPPLIER, name: string, contact: string) => db.query(
    `INSERT INTO public.inventory_suppliers(id, venue_id, name, contact) VALUES ($1::text::uuid, $2::text::uuid, $3, $4) ON CONFLICT (id) DO NOTHING`, [SUPPLIER[key], VENUE, name, contact]);
  await supplier('kafa', 'Kafa Plus d.o.o.', 'narudzbe@kafaplus.example');
  await supplier('svjeze', 'Svježe Tržnica d.o.o.', 'narudzbe@svjeze.example');

  for (const i of INGREDIENTS) {
    const factor = i.unit === 'kg' || i.unit === 'l' ? 1000 : 1;
    await db.query(
      `INSERT INTO public.ingredients(id, venue_id, name, unit, supplier_id, location_id, shelf_order, avg_cost_base, low_threshold_base)
       VALUES ($1::text::uuid, $2::text::uuid, $3, $4, $5::text::uuid, $6::text::uuid, $7, $8::numeric / $9::numeric, $10::numeric * $9::numeric)
       ON CONFLICT (id) DO NOTHING`,
      [ING_ID[i.key], VENUE, i.name, i.unit, SUPPLIER[i.supplier], PLACE[i.place], i.shelf, i.cost, factor, i.low ?? null]);
  }

  // Recipes: only for a dish that has none yet, so a recipe the owner changed in the demo is theirs.
  const base = (unit: Unit) => (unit === 'kg' || unit === 'l' ? 1000 : 1);
  for (const [dish, lines] of RECIPES) {
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.recipe_lines WHERE menu_item_id = $1::text::uuid`, [dish]);
    const { rows: dishRow } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.menu_items WHERE id = $1::text::uuid`, [dish]);
    if (rows[0].n || !dishRow[0].n) continue;
    await db.query(`INSERT INTO public.recipes(menu_item_id, venue_id, portions) VALUES ($1::text::uuid, $2::text::uuid, 1) ON CONFLICT (menu_item_id) DO NOTHING`, [dish, VENUE]);
    for (const [n, [ing, quantity, unit, waste]] of lines.entries()) {
      await db.query(
        `INSERT INTO public.recipe_lines(venue_id, menu_item_id, ingredient_id, quantity, unit, quantity_base, waste_pct, sort_order)
         VALUES ($1::text::uuid, $2::text::uuid, $3::text::uuid, $4::numeric, $5, $4::numeric * $6::numeric, $7::numeric, $8) ON CONFLICT DO NOTHING`,
        [VENUE, dish, ING_ID[ing], quantity, unit, base(unit), waste ?? 0, n + 1]);
    }
  }
  for (const [opt, ing, quantity, unit, replaces] of OPTION_LINES) {
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.modifier_options WHERE id = $1::text::uuid`, [opt]);
    if (!rows[0].n) continue;
    const { rows: has2 } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.recipe_lines WHERE option_id = $1::text::uuid`, [opt]);
    if (has2[0].n) continue;
    await db.query(
      `INSERT INTO public.recipe_lines(venue_id, option_id, ingredient_id, quantity, unit, quantity_base, replaces_ingredient_id)
       VALUES ($1::text::uuid, $2::text::uuid, $3::text::uuid, $4::numeric, $5, $4::numeric * $6::numeric, $7::text::uuid) ON CONFLICT DO NOTHING`,
      [VENUE, opt, ING_ID[ing], quantity, unit, base(unit), replaces ? ING_ID[replaces] : null]);
  }
  await db.query(`SELECT public.inv_recompute_for_ingredients($1::text::uuid[])`, [`{${Object.values(ING_ID).join(',')}}`]);

  await seedDeliveries(db, now);
  await seedCount(db, now);
}

/** The three deliveries, through the real functions as the manager, then dated back to the day on the document. */
async function seedDeliveries(db: SqlDb, now: Date): Promise<void> {
  const today = businessDay(now);
  for (const d of DELIVERIES) {
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM public.goods_receipts WHERE venue_id = $1::text::uuid AND document_number = $2`, [VENUE, d.number]);
    if (rows[0].n) continue;
    const day = addDays(today, -d.daysAgo);
    const unitOf = new Map(INGREDIENTS.map((i) => [i.key, i]));
    const lines = d.lines.map(([key, quantity]) => ({
      ingredient_id: ING_ID[key], quantity, unit: unitOf.get(key)!.unit, unit_cost_minor: d.price[key] ?? unitOf.get(key)!.cost, vat_rate_bp: 1700,
    }));
    const receiptId = await asManager(db, async () => {
      const saved = await db.query<{ r: { id: string } }>(
        `SELECT public.admin_save_goods_receipt($1::text::jsonb, $2) AS r`,
        [JSON.stringify({ supplier_id: SUPPLIER[d.supplier], document_number: d.number, document_date: day, lines }), `demo-seed-goods-${d.number}`]);
      const id2 = saved.rows[0].r.id;
      await db.query(`SELECT public.admin_post_goods_receipt($1::text::uuid, $2) AS r`, [id2, `demo-seed-goods-post-${d.number}`]);
      return id2;
    });
    await dateBack(db, 'goods_receipt', receiptId, atLocal(day, 9, 30));
  }
}

async function seedCount(db: SqlDb, now: Date): Promise<void> {
  const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.stock_counts WHERE venue_id = $1::text::uuid AND name = $2`, [VENUE, COUNT_NAME]);
  if (rows[0].n) return;
  // Only once the three deliveries are in: a count of an empty shelf would be a different story.
  const { rows: docs } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.goods_receipts WHERE venue_id = $1::text::uuid AND status <> 'draft'`, [VENUE]);
  if (docs[0].n < DELIVERIES.length) return;
  const day = addDays(businessDay(now), -2);
  const keyOf = new Map(Object.entries(ING_ID).map(([k, v]) => [v, k]));
  const countId = await asManager(db, async () => {
    const started = await db.query<{ r: { id: string; lines: { ingredient_id: string; expected: number; unit: Unit }[] } }>(
      `SELECT public.admin_start_stock_count($1::text::uuid, $2, $3) AS r`, [PLACE.bar, COUNT_NAME, 'demo-seed-count-start']);
    const count = started.rows[0].r;
    const counted = count.lines.map((l) => {
      const delta = COUNT_DELTAS[keyOf.get(l.ingredient_id) ?? ''] ?? 0;
      return { ingredient_id: l.ingredient_id, counted: Math.max(0, Math.round((Number(l.expected) + delta) * 1000) / 1000), unit: l.unit };
    });
    await db.query(`SELECT public.admin_save_count_lines($1::text::uuid, $2::text::jsonb, $3) AS r`, [count.id, JSON.stringify(counted), 'demo-seed-count-lines']);
    await db.query(`SELECT public.admin_post_stock_count($1::text::uuid, 'skip', $2) AS r`, [count.id, 'demo-seed-count-post']);
    return count.id;
  });
  await dateBack(db, 'stock_count', countId, atLocal(day, 18, 40), day);
}

/** The document and everything it wrote (stock card rows, audit) happened on that day, not today. */
async function dateBack(db: SqlDb, kind: 'goods_receipt' | 'stock_count', docId: string, at: Date, day?: string): Promise<void> {
  const when = iso(at);
  await asRestore(db, async () => {
    if (kind === 'goods_receipt') {
      await db.query(`UPDATE public.goods_receipts SET created_at = $2::text::timestamptz, posted_at = $2::text::timestamptz + interval '4 minutes' WHERE id = $1::text::uuid`, [docId, when]);
    } else {
      await db.query(`UPDATE public.stock_counts SET started_at = $2::text::timestamptz - interval '25 minutes', posted_at = $2::text::timestamptz, business_day = $3::text::date WHERE id = $1::text::uuid`, [docId, when, day]);
    }
    await db.query(`UPDATE public.stock_movements SET created_at = $2::text::timestamptz WHERE ref_type = $3 AND ref_id = $1::text::uuid`, [docId, when, kind]);
    await db.query(`UPDATE public.audit_log SET created_at = $2::text::timestamptz WHERE entity_id = $1::text::uuid AND action LIKE ANY (ARRAY['goods_in.%', 'stock_count.%'])`, [docId, when]);
  });
}
