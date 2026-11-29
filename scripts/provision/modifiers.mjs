/**
 * A pack's option groups ("Milk", "Size", "Leave out") as provisioning SQL: phase 1,
 * workstream A (docs/architecture/phase1.md 3A). The format is MenuFile.modifierGroups in
 * restaurants/types-data.ts (ModifierGroupEntry); scripts/provision/sql.ts puts what this
 * makes into its one statement, after each venue's menu, and check.ts asks it what is wrong.
 *
 *   modifierGroups: [{
 *     id: 'milk',                      // the pack's own name for it (or a lowercase UUID: the row's id)
 *     name: 'Milk', name_bs: 'Mlijeko', min_select: 1, max_select: 1,
 *     options: [{ name: 'Cow milk', is_default: true }, { name: 'Oat milk', price_delta: 0.5, kitchen_label: 'OAT' }],
 *     items: ['Cappuccino', 'Latte'],  // the dishes it is on: their names, or their ids
 *   }]
 *
 * Ids come from names, the way the menu's do (ids.ts): the same pack always gives the same
 * rows, so setting a database up twice finds what it made the first time. Like the rest of
 * the provisioning it only adds: a group that is in the database already is the
 * restaurant's own by then (edited in Admin → Menu → Options) and is never touched; a new
 * group comes with its options and its dishes. When a venue's menu is loaded (a new
 * database, or --replace-menu), its dishes take their groups again.
 *
 * Pure: pack data in, SQL text out. No files, no database, no clock.
 */
/**
 * Who is asking: the pack, the venue, and the id maker of ids.ts. Passed in rather than
 * imported, because this file is plain JavaScript that Node loads as it is
 * (scripts/pack/load-ts.mjs imports .mjs files in place), and ids.ts is TypeScript.
 * @typedef {{ packId: string, slug: string, nameId: (...parts: (string | number)[]) => string }} Ids
 */

/** A lowercase UUID, as ids.ts's UUID. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The database's limits (supabase/migrations/20261203000100_a_modifiers.sql). */
const NAME_MAX = 60;
const LABEL_MAX = 40;
const OPTIONS_MAX = 40;
const DELTA_MAX_KM = 1000;
const QUANTITY_MAX = 10;

const blank = (value) => value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
const same = (value) => String(value).trim().toLocaleLowerCase();
const text = (value) => (blank(value) ? null : String(value).trim());
const q = (value) => `'${String(value).replace(/'/g, "''")}'`;
const json = (rows) => q(`[\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]`);
const isWhole = (value) => typeof value === 'number' && Number.isInteger(value);

/**
 * Every dish of a menu with the id provisioning gives it: its own `id`, or the one made from
 * the pack, the venue, its course, its section and its name (exactly as sql.ts does).
 * @param {import('../../restaurants/types-data').MenuFile} menu
 * @param {Ids} ids
 * @returns {{ id: string, name: string }[]}
 */
export function menuDishes(menu, { packId, slug, nameId }) {
  return (menu?.categories ?? []).flatMap((category) => {
    const categoryKey = same(category.name ?? '');
    return (category.sections ?? []).flatMap((section) => {
      const sectionKey = same(section.name ?? '');
      return (section.items ?? []).map((item) => ({
        id: item.id ?? nameId(packId, slug, 'dish', categoryKey, sectionKey, same(item.name ?? '')),
        name: String(item.name ?? '').trim(),
      }));
    });
  });
}

/** A group's row id: its own when the pack gives a UUID, otherwise made from its key. */
export const groupId = (key, { packId, slug, nameId }) => (UUID.test(String(key)) ? String(key) : nameId(packId, slug, 'modifier-group', same(key)));
/** An option's row id: its own, or made from its group's key and its name. */
export const optionId = (groupKey, option, { packId, slug, nameId }) => option.id ?? nameId(packId, slug, 'modifier-option', same(groupKey), same(option.name ?? ''));

/**
 * Everything wrong with a menu's option groups, each a sentence someone who does not
 * write code can act on. Empty: they can be loaded. `ids` makes the dish ids (a dish
 * named by id must be one of this menu's).
 * @param {import('../../restaurants/types-data').MenuFile} menu
 * @param {Ids} ids
 * @returns {string[]}
 */
export function checkModifierGroups(menu, ids) {
  const errors = [];
  const groups = menu?.modifierGroups;
  if (groups === undefined) return errors;
  if (!Array.isArray(groups)) return ['"modifierGroups" must be a list of groups.'];

  const dishes = menuDishes(menu, ids);
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const byName = new Map(dishes.map((d) => [same(d.name), d]));
  const seenGroups = new Set();
  const seenOptionIds = new Set();

  groups.forEach((group, g) => {
    const name = blank(group?.name) ? '' : String(group.name).trim();
    const what = name ? `Option group "${name}"` : `Option group ${g + 1}`;
    const say = (sentence) => errors.push(`${what}: ${sentence}`);

    if (blank(group?.id)) say('it has no "id". Give it a short one, like "milk": dishes and later runs find it by that.');
    else if (seenGroups.has(same(group.id))) say(`its id "${group.id}" is used by another group. Every group has its own.`);
    else seenGroups.add(same(group.id));

    if (!name) say('it has no name.');
    for (const key of ['name', 'name_bs', 'name_ar']) {
      if (typeof group?.[key] === 'string' && group[key].trim().length > NAME_MAX) say(`${key} is ${group[key].trim().length} characters long; the most is ${NAME_MAX}.`);
    }

    const min = group?.min_select ?? 0;
    const max = group?.max_select ?? 1;
    const options = Array.isArray(group?.options) ? group.options : null;
    if (!isWhole(min) || min < 0) say(`min_select "${String(min)}" must be a whole number, 0 or more (0 = guests may skip it).`);
    else if (!isWhole(max) || max < 1) say(`max_select "${String(max)}" must be a whole number, 1 or more.`);
    else if (min > max) say(`min_select (${min}) is more than max_select (${max}).`);
    else if (options && options.length > 0 && max > options.length) say(`max_select is ${max}, but the group has ${options.length} option${options.length === 1 ? '' : 's'}.`);

    if (!options || options.length === 0) say('it has no options. A group needs at least one.');
    else if (options.length > OPTIONS_MAX) say(`it has ${options.length} options; the most is ${OPTIONS_MAX}.`);

    const defaults = (options ?? []).filter((o) => o?.is_default === true).length;
    if (isWhole(max) && defaults > max) say(`${defaults} options are selected at the start (is_default), but guests may choose only ${max}.`);

    const seenNames = new Set();
    (options ?? []).forEach((option, o) => {
      const optionName = blank(option?.name) ? '' : String(option.name).trim();
      const where = optionName ? `option "${optionName}"` : `option ${o + 1}`;
      if (!optionName) say(`${where} has no name.`);
      else if (seenNames.has(same(optionName))) say(`${where} is in the group twice.`);
      seenNames.add(same(optionName));
      for (const key of ['name', 'name_bs', 'name_ar']) {
        if (typeof option?.[key] === 'string' && option[key].trim().length > NAME_MAX) say(`${where}: ${key} is longer than ${NAME_MAX} characters.`);
      }
      if (option?.id !== undefined) {
        if (typeof option.id !== 'string' || !UUID.test(option.id)) say(`${where}: its id "${String(option.id)}" is not a lowercase UUID. Leave "id" out and one is made for it.`);
        else if (seenOptionIds.has(option.id)) say(`${where}: its id is used by another option.`);
        else seenOptionIds.add(option.id);
      }
      const delta = option?.price_delta;
      if (delta !== undefined && delta !== null) {
        if (typeof delta !== 'number' || !Number.isFinite(delta)) say(`${where}: price_delta "${String(delta)}" is not a number. Write it like 0.50, or -0.50 to take money off.`);
        else if (Math.abs(delta) > DELTA_MAX_KM) say(`${where}: price_delta ${delta} must be between -${DELTA_MAX_KM} and ${DELTA_MAX_KM} KM.`);
        else if (Math.abs(Math.round(delta * 100) - delta * 100) > 1e-6) say(`${where}: price_delta ${delta} has more than two decimals.`);
      }
      const quantity = option?.max_quantity;
      if (quantity !== undefined && (!isWhole(quantity) || quantity < 1 || quantity > QUANTITY_MAX)) say(`${where}: max_quantity "${String(quantity)}" must be a whole number from 1 to ${QUANTITY_MAX}.`);
      if (typeof option?.kitchen_label === 'string' && option.kitchen_label.trim().length > LABEL_MAX) say(`${where}: kitchen_label is longer than ${LABEL_MAX} characters.`);
      if (option?.is_default !== undefined && typeof option.is_default !== 'boolean') say(`${where}: is_default must be true or false.`);
      if (option?.is_removal !== undefined && typeof option.is_removal !== 'boolean') say(`${where}: is_removal must be true or false.`);
    });

    if (group?.items !== undefined) {
      if (!Array.isArray(group.items)) say('"items" must be a list of dish names or ids.');
      else {
        const seenDishes = new Set();
        for (const ref of group.items) {
          const dish = typeof ref === 'string' ? (UUID.test(ref) ? byId.get(ref) : byName.get(same(ref))) : undefined;
          if (!dish) say(`"${String(ref)}" is not a dish on this menu. Name a dish as the menu writes it, or give its id.`);
          else if (seenDishes.has(dish.id)) say(`"${String(ref)}" is listed twice in its dishes.`);
          else seenDishes.add(dish.id);
        }
      }
    }
  });
  return errors;
}

/**
 * The rows a venue's option groups become: groups, options and the dish links, with their
 * ids. Call after checkModifierGroups found nothing.
 * @param {import('../../restaurants/types-data').MenuFile} menu
 * @param {Ids} ids
 */
export function modifierRows(menu, ids) {
  const dishes = menuDishes(menu, ids);
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const byName = new Map(dishes.map((d) => [same(d.name), d]));
  const groups = [];
  const options = [];
  const links = [];
  (menu?.modifierGroups ?? []).forEach((group, g) => {
    const id = groupId(group.id, ids);
    groups.push({
      id, name: String(group.name).trim(), name_bs: text(group.name_bs), name_ar: text(group.name_ar),
      min_select: group.min_select ?? 0, max_select: group.max_select ?? 1, sort_order: g + 1,
    });
    group.options.forEach((option, o) => {
      options.push({
        id: optionId(group.id, option, ids), group_id: id,
        name: String(option.name).trim(), name_bs: text(option.name_bs), name_ar: text(option.name_ar),
        price_delta_minor: Math.round((option.price_delta ?? 0) * 100),
        is_default: option.is_default ?? false, max_quantity: option.max_quantity ?? 1,
        kitchen_label: text(option.kitchen_label), is_removal: option.is_removal ?? false, sort_order: o + 1,
      });
    });
    const order = new Map();
    for (const ref of group.items ?? []) {
      const dish = UUID.test(ref) ? byId.get(ref) : byName.get(same(ref));
      if (dish && !order.has(dish.id)) order.set(dish.id, true);
    }
    for (const menuItemId of order.keys()) links.push({ menu_item_id: menuItemId, group_id: id, sort_order: g + 1 });
  });
  return { groups, options, links };
}

/**
 * PL/pgSQL for the inside of provisioning's one DO block (sql.ts): a venue's option groups.
 * Nothing when the menu has none. Expects sql.ts's _provision_venue (fill_menu says the
 * venue's menu was loaded by this run).
 * @param {Ids & { venue: { dbId: string, name: string }, menu: import('../../restaurants/types-data').MenuFile }} input
 * @returns {string[]}
 */
export function modifierSteps({ venue, menu, ...ids }) {
  if (!menu?.modifierGroups?.length) return [];
  const { groups, options, links } = modifierRows(menu, ids);
  const id = q(venue.dbId);
  const name = venue.name.replace(/\*\//g, '* /');
  return [`-- ${name}: its option groups (milk, size, leave out), with their options and dishes.
-- A group that is here already is the restaurant's own (Admin → Menu → Options) and is left as it is.
-- A dish takes its groups when the group is new, or when the venue's menu was loaded by this run.
DECLARE
  mod_new_groups uuid[];
  mod_menu_loaded boolean;
BEGIN
  IF to_regclass('public.modifier_groups') IS NULL THEN
    RAISE EXCEPTION 'The pack gives ${name.replace(/'/g, "''").replace(/%/g, '%%')} option groups, but this database has no modifier tables yet. Apply the migrations first, then run this again.';
  END IF;
  SELECT COALESCE(array_agg(x.id), '{}') INTO mod_new_groups
    FROM jsonb_to_recordset(${json(groups.map((g) => ({ id: g.id })))}::jsonb) AS x(id uuid)
   WHERE NOT EXISTS (SELECT 1 FROM public.modifier_groups m WHERE m.id = x.id);
  SELECT p.fill_menu INTO mod_menu_loaded FROM _provision_venue p WHERE p.id = ${id};

  INSERT INTO public.modifier_groups(id, venue_id, name, name_bs, name_ar, min_select, max_select, sort_order)
  SELECT x.id, ${id}, x.name, x.name_bs, x.name_ar, x.min_select, x.max_select, x.sort_order
    FROM jsonb_to_recordset(${json(groups)}::jsonb) AS x(id uuid, name text, name_bs text, name_ar text, min_select int, max_select int, sort_order int)
   WHERE x.id = ANY(mod_new_groups);

  INSERT INTO public.modifier_options(id, group_id, venue_id, name, name_bs, name_ar, price_delta_minor, is_default, max_quantity, kitchen_label, is_removal, sort_order)
  SELECT x.id, x.group_id, ${id}, x.name, x.name_bs, x.name_ar, x.price_delta_minor, x.is_default, x.max_quantity, x.kitchen_label, x.is_removal, x.sort_order
    FROM jsonb_to_recordset(${json(options)}::jsonb) AS x(
           id uuid, group_id uuid, name text, name_bs text, name_ar text, price_delta_minor bigint, is_default boolean,
           max_quantity smallint, kitchen_label text, is_removal boolean, sort_order int)
   WHERE x.group_id = ANY(mod_new_groups)
  ON CONFLICT (id) DO NOTHING;
${links.length ? `
  INSERT INTO public.menu_item_modifier_groups(menu_item_id, group_id, venue_id, sort_order)
  SELECT x.menu_item_id, x.group_id, ${id}, x.sort_order
    FROM jsonb_to_recordset(${json(links)}::jsonb) AS x(menu_item_id uuid, group_id uuid, sort_order int)
    JOIN public.menu_items d ON d.id = x.menu_item_id AND d.venue_id = ${id}
    JOIN public.modifier_groups m ON m.id = x.group_id AND m.venue_id = ${id}
   WHERE x.group_id = ANY(mod_new_groups) OR COALESCE(mod_menu_loaded, false)
  ON CONFLICT (menu_item_id, group_id) DO NOTHING;
` : ''}END;`];
}
