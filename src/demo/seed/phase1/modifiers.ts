/**
 * Demo seed for phase-1 workstream A, menu modifiers and options (docs/architecture/phase1.md 3A).
 *
 * Casa Demo's option groups, text only: milk and size for the coffees, extras for coffee and
 * for burgers, and a "leave out" group whose options the kitchen ticket emphasises.
 *
 * Called on the first seed and on every keepAlive, so it is idempotent: fixed ids and
 * ON CONFLICT DO NOTHING. A group the owner edited in the demo's admin stays as edited.
 */
import type { SqlDb } from '../../backend/types';
import { RESTAURANT } from '../../brand';
import { ITEM } from '../menu';

const VENUE = RESTAURANT.dbId;

/** Fixed ids: a5a0…-<group 2 digits><option 2 digits>. Option 00 is the group itself. */
const id = (group: number, option = 0) =>
  `a5a00000-0000-4000-8000-${String(group).padStart(2, '0')}${String(option).padStart(2, '0')}00000000`;

type Names = [en: string, bs: string, ar: string];

interface SeedOption {
  names: Names;
  /** In KM; negative takes something off the price. */
  delta?: number;
  isDefault?: boolean;
  maxQuantity?: number;
  kitchenLabel?: string;
  removal?: boolean;
}

interface SeedGroup {
  n: number;
  names: Names;
  min: number;
  max: number;
  options: SeedOption[];
  items: string[];
}

const COFFEES_WITH_MILK = [ITEM.cappuccino, ITEM.flatWhite, ITEM.latte, ITEM.icedLatte, ITEM.matcha, ITEM.hotChocolate];
const BURGERS = [ITEM.casaBurger, ITEM.chickenBurger, ITEM.smashBurger];

export const DEMO_MODIFIER_GROUPS: SeedGroup[] = [
  {
    n: 1, names: ['Size', 'Veličina', 'الحجم'], min: 1, max: 1,
    options: [
      { names: ['Regular', 'Obična', 'عادي'], isDefault: true },
      { names: ['Large', 'Velika', 'كبير'], delta: 1, kitchenLabel: 'LARGE' },
    ],
    items: [ITEM.cappuccino, ITEM.latte, ITEM.icedLatte, ITEM.hotChocolate, ITEM.lemonMint, ITEM.strawberryLemonade, ITEM.peachIcedTea],
  },
  {
    n: 2, names: ['Milk', 'Mlijeko', 'الحليب'], min: 1, max: 1,
    options: [
      { names: ['Cow milk', 'Kravlje mlijeko', 'حليب بقري'], isDefault: true },
      { names: ['Oat milk', 'Zobeno mlijeko', 'حليب الشوفان'], delta: 0.5, kitchenLabel: 'OAT' },
      { names: ['Almond milk', 'Bademovo mlijeko', 'حليب اللوز'], delta: 0.5, kitchenLabel: 'ALMOND' },
      { names: ['Lactose-free milk', 'Mlijeko bez laktoze', 'حليب خالٍ من اللاكتوز'], delta: 0.5, kitchenLabel: 'LACTOSE-FREE' },
    ],
    items: COFFEES_WITH_MILK,
  },
  {
    n: 3, names: ['Coffee extras', 'Dodaci za kafu', 'إضافات القهوة'], min: 0, max: 3,
    options: [
      { names: ['Extra shot', 'Dodatni espresso', 'جرعة إسبريسو إضافية'], delta: 1, maxQuantity: 2, kitchenLabel: 'EXTRA SHOT' },
      { names: ['Vanilla syrup', 'Sirup od vanilije', 'شراب الفانيليا'], delta: 0.5 },
      { names: ['Caramel syrup', 'Sirup od karamele', 'شراب الكراميل'], delta: 0.5 },
      { names: ['Decaf', 'Bez kofeina', 'منزوع الكافيين'], kitchenLabel: 'DECAF' },
    ],
    items: [ITEM.espresso, ITEM.cappuccino, ITEM.flatWhite, ITEM.latte, ITEM.icedLatte],
  },
  {
    n: 4, names: ['Burger extras', 'Dodaci za burger', 'إضافات البرغر'], min: 0, max: 3,
    options: [
      { names: ['Extra cheese', 'Dodatni sir', 'جبن إضافي'], delta: 1.5 },
      { names: ['Fried egg', 'Pečeno jaje', 'بيضة مقلية'], delta: 1.5 },
      { names: ['Jalapeños', 'Jalapeño papričice', 'هالابينو'], delta: 1 },
      { names: ['Extra patty', 'Dodatna pljeskavica', 'قطعة لحم إضافية'], delta: 4, kitchenLabel: 'EXTRA PATTY' },
    ],
    items: BURGERS,
  },
  {
    n: 5, names: ['Leave out', 'Bez', 'بدون'], min: 0, max: 4,
    options: [
      { names: ['No onion', 'Bez luka', 'بدون بصل'], kitchenLabel: 'NO ONION', removal: true },
      { names: ['No tomato', 'Bez paradajza', 'بدون طماطم'], kitchenLabel: 'NO TOMATO', removal: true },
      { names: ['No sauce', 'Bez sosa', 'بدون صلصة'], kitchenLabel: 'NO SAUCE', removal: true },
      { names: ['No cheese', 'Bez sira', 'بدون جبن'], kitchenLabel: 'NO CHEESE', removal: true },
    ],
    items: BURGERS,
  },
];

/** Ids the tests and the screenshot scripts use. */
export const DEMO_MODIFIER_IDS = {
  size: id(1), sizeRegular: id(1, 1), sizeLarge: id(1, 2),
  milk: id(2), milkCow: id(2, 1), milkOat: id(2, 2),
  coffeeExtras: id(3), extraShot: id(3, 1), vanilla: id(3, 2),
  burgerExtras: id(4), extraCheese: id(4, 1),
  leaveOut: id(5), noOnion: id(5, 1), noTomato: id(5, 2),
} as const;

export async function seedModifiers(db: SqlDb, _now: Date): Promise<void> {
  // A database without workstream A's migration has nothing to seed into.
  const { rows } = await db.query<{ ok: boolean }>(`SELECT to_regclass('public.modifier_groups') IS NOT NULL AS ok`);
  if (!rows[0]?.ok) return;

  for (const g of DEMO_MODIFIER_GROUPS) {
    await db.query(
      `INSERT INTO public.modifier_groups (id, venue_id, name, name_bs, name_ar, min_select, max_select, sort_order)
       VALUES ($1::text::uuid, $2::text::uuid, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING`,
      [id(g.n), VENUE, g.names[0], g.names[1], g.names[2], g.min, g.max, g.n],
    );
    for (const [i, o] of g.options.entries()) {
      await db.query(
        `INSERT INTO public.modifier_options (id, group_id, venue_id, name, name_bs, name_ar, price_delta_minor, is_default,
                                              max_quantity, kitchen_label, is_removal, sort_order)
         VALUES ($1::text::uuid, $2::text::uuid, $3::text::uuid, $4, $5, $6, $7, $8, $9, $10, $11, $12) ON CONFLICT (id) DO NOTHING`,
        [id(g.n, i + 1), id(g.n), VENUE, o.names[0], o.names[1], o.names[2], Math.round((o.delta ?? 0) * 100), o.isDefault ?? false,
          o.maxQuantity ?? 1, o.kitchenLabel ?? null, o.removal ?? false, i + 1],
      );
    }
    for (const item of g.items) {
      await db.query(
        `INSERT INTO public.menu_item_modifier_groups (menu_item_id, group_id, venue_id, sort_order)
         SELECT $1::text::uuid, $2::text::uuid, $3::text::uuid, $4
          WHERE EXISTS (SELECT 1 FROM public.menu_items WHERE id = $1::text::uuid)
         ON CONFLICT DO NOTHING`,
        [item, id(g.n), VENUE, g.n],
      );
    }
  }
}

/**
 * The options a dish cannot be ordered without: one option of each REQUIRED group (min_select > 0),
 * the group's default first, as the guest's sheet opens with them. The live floor orders without a
 * guest choosing anything (src/demo/seed/live.ts), so it sends these; a dish with no required group
 * gets none.
 */
export async function requiredModifiers(db: SqlDb, itemId: string): Promise<{ option_id: string; quantity: number }[]> {
  const { rows } = await db.query<{ option_id: string }>(
    `SELECT o.id::text AS option_id
       FROM public.menu_item_modifier_groups l
       JOIN public.modifier_groups g ON g.id = l.group_id AND g.is_active AND g.min_select > 0
       JOIN LATERAL (
         SELECT id FROM public.modifier_options
          WHERE group_id = g.id AND is_available
          ORDER BY is_default DESC, sort_order, id
          LIMIT g.min_select
       ) o ON true
      WHERE l.menu_item_id = $1::text::uuid
      ORDER BY l.sort_order, g.sort_order, o.id`,
    [itemId],
  );
  return rows.map((r) => ({ option_id: r.option_id, quantity: 1 }));
}
