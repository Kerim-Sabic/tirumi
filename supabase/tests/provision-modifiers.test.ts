/**
 * @vitest-environment node
 *
 * A pack's option groups (MenuFile.modifierGroups) become rows when a database is set up
 * (scripts/provision/modifiers.mjs, called from sql.ts and check.ts): what is wrong with
 * them is said in sentences first, the ids never change, a guest can order with them and
 * the price comes out right, running the setup again changes nothing, the owner's own
 * edits survive it, and a menu loaded again takes its groups again.
 *
 * The groups live in a copy of the fixture pack's menu made here; the pack's own files
 * carry none.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fixtureFull from '../../restaurants/fixture/pack';
import fixtureSetupFull from '../../restaurants/fixture/setup';
import type { RestaurantPack } from '../../restaurants/types';
import type { MenuFile, ModifierGroupEntry, PackSetup } from '../../restaurants/types-data';
import { nameId } from '../../scripts/provision/ids';
import { checkModifierGroups, groupId, menuDishes, modifierRows, optionId } from '../../scripts/provision/modifiers.mjs';
import { provisioningSql, SetupError } from '../../scripts/provision/sql';
import { asGuest, everything, newProjectDatabase, provision, type Db } from './harness/provisioned';

const SLUG = 'zelena-basta';
const VENUE = fixtureFull.venues[SLUG];
const pack: RestaurantPack = { ...fixtureFull, defaultVenue: SLUG, sites: { [SLUG]: fixtureFull.sites[SLUG] }, venues: { [SLUG]: VENUE } };
const IDS = { packId: pack.id, slug: SLUG, nameId };

const GROUPS: ModifierGroupEntry[] = [
  {
    id: 'leave-out', name: 'Leave out', name_bs: 'Bez', min_select: 0, max_select: 2,
    options: [
      { name: 'No onion', name_bs: 'Bez luka', kitchen_label: 'NO ONION', is_removal: true },
      { name: 'No kajmak', price_delta: -0.5, is_removal: true },
    ],
    items: ['Ćevapi (10 pieces)', 'veal pljeskavica'],
  },
  {
    id: 'size', name: 'Size', min_select: 1, max_select: 1,
    options: [{ name: 'Small', is_default: true }, { name: 'Large', price_delta: 1.5, kitchen_label: 'LARGE' }],
    items: ['Lemonade'],
  },
];

/** The fixture pack's setup, its first venue only, with option groups on its menu. */
function setupWith(groups: ModifierGroupEntry[] | undefined): PackSetup {
  const venue = JSON.parse(JSON.stringify(fixtureSetupFull.venues[SLUG]));
  if (groups) venue.menu = { ...venue.menu, modifierGroups: JSON.parse(JSON.stringify(groups)) };
  return { ...fixtureSetupFull, venues: { [SLUG]: venue } };
}
const menuOf = (setup: PackSetup): MenuFile => setup.venues![SLUG].menu!;
const dishId = (category: string, section: string, name: string) => nameId(pack.id, SLUG, 'dish', category.toLowerCase(), section.toLowerCase(), name.toLowerCase());
const count = async (db: Db, sql: string) => Number((await db.query<{ n: string }>(`SELECT count(*) AS n FROM ${sql}`)).rows[0].n);

describe('checking a pack\'s option groups', () => {
  it('passes good groups, and a menu without any', () => {
    expect(checkModifierGroups(menuOf(setupWith(GROUPS)), IDS)).toEqual([]);
    expect(checkModifierGroups(menuOf(setupWith(undefined)), IDS)).toEqual([]);
  });

  it('says in sentences what is wrong with a group, an option or a dish it names', () => {
    const bad: ModifierGroupEntry[] = [
      { id: 'size', name: 'Size', min_select: 2, max_select: 1, options: [{ name: 'Small' }], items: ['Lemonade', 'lemonade', 'Rakija'] },
      { id: 'SIZE', name: '', options: [] },
      {
        id: 'milk', name: 'Milk', min_select: 0, max_select: 3,
        options: [
          { name: 'Oat', price_delta: 'half' as unknown as number, is_default: true },
          { name: 'oat', price_delta: 2000, max_quantity: 11, is_default: true },
          { name: 'Soy', id: 'not-a-uuid', price_delta: 0.555 },
        ],
      },
      { id: 'pick', name: 'Pick', max_select: 1, options: [{ name: 'A', is_default: true }, { name: 'B', is_default: true }] },
    ];
    expect(checkModifierGroups({ ...menuOf(setupWith(undefined)), modifierGroups: bad }, IDS)).toEqual([
      'Option group "Size": min_select (2) is more than max_select (1).',
      'Option group "Size": "lemonade" is listed twice in its dishes.',
      'Option group "Size": "Rakija" is not a dish on this menu. Name a dish as the menu writes it, or give its id.',
      'Option group 2: its id "SIZE" is used by another group. Every group has its own.',
      'Option group 2: it has no name.',
      'Option group 2: it has no options. A group needs at least one.',
      'Option group "Milk": option "Oat": price_delta "half" is not a number. Write it like 0.50, or -0.50 to take money off.',
      'Option group "Milk": option "oat" is in the group twice.',
      'Option group "Milk": option "oat": price_delta 2000 must be between -1000 and 1000 KM.',
      'Option group "Milk": option "oat": max_quantity "11" must be a whole number from 1 to 10.',
      'Option group "Milk": option "Soy": its id "not-a-uuid" is not a lowercase UUID. Leave "id" out and one is made for it.',
      'Option group "Milk": option "Soy": price_delta 0.555 has more than two decimals.',
      'Option group "Pick": 2 options are selected at the start (is_default), but guests may choose only 1.',
    ]);
  });

  it('stops the setup before any SQL is made, through the pack check', () => {
    const setup = setupWith([{ ...GROUPS[1], items: ['Rakija'] }]);
    expect(() => provisioningSql({ pack, setup, projectUrl: null })).toThrow(SetupError);
    try {
      provisioningSql({ pack, setup, projectUrl: null });
    } catch (error) {
      expect((error as SetupError).problems).toEqual([`${SLUG}'s menu: Option group "Size": "Rakija" is not a dish on this menu. Name a dish as the menu writes it, or give its id.`]);
    }
  });
});

describe('ids made from the pack', () => {
  it('names dishes exactly as the menu provisioning does, and never changes', () => {
    const dishes = menuDishes(menuOf(setupWith(undefined)), IDS);
    expect(dishes.find((d) => d.name === 'Lemonade')?.id).toBe(dishId('Drinks', 'Cold Drinks', 'Lemonade'));
    expect(groupId('size', IDS)).toBe(nameId(pack.id, SLUG, 'modifier-group', 'size'));
    expect(groupId('Size ', IDS)).toBe(groupId('size', IDS));
    expect(groupId('a5a00000-0000-4000-8000-010000000000', IDS)).toBe('a5a00000-0000-4000-8000-010000000000');
    expect(optionId('size', { name: 'Large' }, IDS)).toBe(nameId(pack.id, SLUG, 'modifier-option', 'size', 'large'));
    expect(groupId('size', { ...IDS, packId: 'other-pack' })).not.toBe(groupId('size', IDS));
  });

  it('turns KM into minor units and keeps the pack\'s order', () => {
    const { groups, options, links } = modifierRows(menuOf(setupWith(GROUPS)), IDS);
    expect(groups.map((g) => [g.name, g.min_select, g.max_select, g.sort_order])).toEqual([['Leave out', 0, 2, 1], ['Size', 1, 1, 2]]);
    expect(options.map((o) => [o.name, o.price_delta_minor, o.is_removal, o.sort_order])).toEqual([
      ['No onion', 0, true, 1], ['No kajmak', -50, true, 2], ['Small', 0, false, 1], ['Large', 150, false, 2],
    ]);
    expect(links).toEqual([
      { menu_item_id: dishId('Grill', 'From the Grill', 'Ćevapi (10 pieces)'), group_id: groupId('leave-out', IDS), sort_order: 1 },
      { menu_item_id: dishId('Grill', 'From the Grill', 'Veal Pljeskavica'), group_id: groupId('leave-out', IDS), sort_order: 1 },
      { menu_item_id: dishId('Drinks', 'Cold Drinks', 'Lemonade'), group_id: groupId('size', IDS), sort_order: 2 },
    ]);
  });
});

describe('a new database set up with option groups', () => {
  let db: Db;
  const setup = setupWith(GROUPS);

  beforeAll(async () => {
    db = await newProjectDatabase();
    await provision(db, pack, setup);
  }, 120_000);
  afterAll(async () => { await db?.close(); });

  it('has the groups, their options and their dishes, in the restaurant', async () => {
    expect((await db.query(`SELECT name, name_bs, min_select, max_select, is_active, venue_id FROM public.modifier_groups ORDER BY sort_order`)).rows).toEqual([
      { name: 'Leave out', name_bs: 'Bez', min_select: 0, max_select: 2, is_active: true, venue_id: VENUE.dbId },
      { name: 'Size', name_bs: null, min_select: 1, max_select: 1, is_active: true, venue_id: VENUE.dbId },
    ]);
    expect((await db.query(`SELECT o.name, o.price_delta_minor::int AS delta, o.is_default, o.kitchen_label, o.is_removal, o.venue_id
                              FROM public.modifier_options o JOIN public.modifier_groups g ON g.id = o.group_id ORDER BY g.sort_order, o.sort_order`)).rows).toEqual([
      { name: 'No onion', delta: 0, is_default: false, kitchen_label: 'NO ONION', is_removal: true, venue_id: VENUE.dbId },
      { name: 'No kajmak', delta: -50, is_default: false, kitchen_label: null, is_removal: true, venue_id: VENUE.dbId },
      { name: 'Small', delta: 0, is_default: true, kitchen_label: null, is_removal: false, venue_id: VENUE.dbId },
      { name: 'Large', delta: 150, is_default: false, kitchen_label: 'LARGE', is_removal: false, venue_id: VENUE.dbId },
    ]);
    expect((await db.query(`SELECT mi.name AS dish, g.name AS grp FROM public.menu_item_modifier_groups l
                              JOIN public.menu_items mi ON mi.id = l.menu_item_id JOIN public.modifier_groups g ON g.id = l.group_id ORDER BY g.sort_order, mi.sort_order`)).rows).toEqual([
      { dish: 'Ćevapi (10 pieces)', grp: 'Leave out' },
      { dish: 'Veal Pljeskavica', grp: 'Leave out' },
      { dish: 'Lemonade', grp: 'Size' },
    ]);
  });

  it('shows a guest the dish\'s options, and an order with one is priced with it', async () => {
    const lemonade = dishId('Drinks', 'Cold Drinks', 'Lemonade');
    const large = optionId('size', { name: 'Large' }, IDS);
    const offered = await asGuest(db, SLUG, async () =>
      (await db.query<{ m: { items: Record<string, string[]>; groups: { name: string; options: { name: string }[] }[] } }>(
        `SELECT public.guest_get_modifiers(ARRAY[$1]::uuid[]) AS m`, [lemonade])).rows[0].m);
    expect(offered.items[lemonade]).toEqual([groupId('size', IDS)]);
    expect(offered.groups.map((g) => [g.name, g.options.map((o) => o.name)])).toEqual([['Size', ['Small', 'Large']]]);

    const table = await db.query<{ qr_token: string }>(`SELECT qr_token FROM public.tables WHERE venue_id = $1 AND table_number = 1`, [VENUE.dbId]);
    const placed = await asGuest(db, SLUG, async () => {
      const started = await db.query<{ s: { session_id: string; session_token: string } }>(
        `SELECT public.guest_start_table_session(1, $1, 'client-mod', 'Amina') AS s`, [table.rows[0].qr_token]);
      const s = started.rows[0].s;
      return (await db.query<{ o: { order_id: string } }>(
        `SELECT public.guest_place_order($1, $2, 'Amina', 'cash', $3::jsonb, 0, '0d1e2f3a-4b5c-4d6e-8f70-819203a4b5c6') AS o`,
        [s.session_id, s.session_token, JSON.stringify([{ menu_item_id: lemonade, quantity: 2, modifiers: [{ option_id: large }] }])])).rows[0].o;
    });
    const line = await db.query<{ unit_price: number; names: string[] }>(
      `SELECT unit_price::float8 AS unit_price, ARRAY(SELECT m->>'name' FROM jsonb_array_elements(modifiers) m) AS names FROM public.order_items WHERE order_id = $1`, [placed.order_id]);
    expect(line.rows).toEqual([{ unit_price: 5.5, names: ['Large'] }]);
  });

  it('changes nothing when it is run again', async () => {
    const before = await everything(db);
    await provision(db, pack, setup);
    expect(await everything(db)).toEqual(before);
  });

  it('leaves the owner\'s own changes alone, and adds a group the pack gains later', async () => {
    const size = groupId('size', IDS);
    await db.exec(`
      UPDATE public.modifier_groups SET name = 'Glass size', is_active = false WHERE id = '${size}';
      DELETE FROM public.modifier_options WHERE name = 'Small';
      DELETE FROM public.menu_item_modifier_groups WHERE group_id = '${groupId('leave-out', IDS)}' AND menu_item_id = '${dishId('Grill', 'From the Grill', 'Veal Pljeskavica')}';
    `);
    const before = await everything(db);
    await provision(db, pack, setup);
    expect(await everything(db)).toEqual(before);

    const grown = setupWith([...GROUPS, { id: 'sauce', name: 'Sauce', options: [{ name: 'Garlic' }, { name: 'Ajvar', price_delta: 1 }], items: ['Fries'] }]);
    await provision(db, pack, grown);
    expect((await db.query(`SELECT name, is_active FROM public.modifier_groups ORDER BY sort_order`)).rows).toEqual([
      { name: 'Leave out', is_active: true }, { name: 'Glass size', is_active: false }, { name: 'Sauce', is_active: true },
    ]);
    expect(await count(db, `public.modifier_options WHERE group_id = '${groupId('sauce', IDS)}'`)).toBe(2);
    expect(await count(db, `public.menu_item_modifier_groups WHERE group_id = '${groupId('sauce', IDS)}' AND menu_item_id = '${dishId('Grill', 'Sides', 'Fries')}'`)).toBe(1);
    // The owner's removals are still removed.
    expect(await count(db, `public.modifier_options WHERE name = 'Small'`)).toBe(0);
    expect(await count(db, 'public.menu_item_modifier_groups')).toBe(3);
  });
});

describe('a menu corrected before opening', () => {
  it('takes its option groups again, as the pack now has them', async () => {
    const db = await newProjectDatabase();
    try {
      await provision(db, pack, setupWith(GROUPS));
      const corrected = setupWith([{ ...GROUPS[1], options: [{ name: 'Regular', is_default: true }, { name: 'Large', price_delta: 2 }], items: ['Lemonade', 'Mint Tea'] }]);
      await provision(db, pack, corrected, { replaceMenu: [SLUG] });
      expect((await db.query(`SELECT name FROM public.modifier_groups`)).rows).toEqual([{ name: 'Size' }]);
      expect((await db.query(`SELECT name, price_delta_minor::int AS delta FROM public.modifier_options ORDER BY sort_order`)).rows)
        .toEqual([{ name: 'Regular', delta: 0 }, { name: 'Large', delta: 200 }]);
      expect((await db.query(`SELECT mi.name FROM public.menu_item_modifier_groups l JOIN public.menu_items mi ON mi.id = l.menu_item_id ORDER BY mi.name`)).rows)
        .toEqual([{ name: 'Lemonade' }, { name: 'Mint Tea' }]);
    } finally {
      await db.close();
    }
  }, 120_000);

  it('a database without the modifier tables refuses a pack that has groups, in a sentence', () => {
    const sql = provisioningSql({ pack, setup: setupWith(GROUPS), projectUrl: null }).sql;
    expect(sql).toContain('this database has no modifier tables yet. Apply the migrations first');
    expect(provisioningSql({ pack, setup: setupWith(undefined), projectUrl: null }).sql).not.toContain('modifier_groups(');
  });
});
