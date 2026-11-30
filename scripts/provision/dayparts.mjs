/**
 * A pack's dayparts (restaurants/types-data.ts DaypartEntry: "Breakfast"
 * 07:00-11:30 with its dishes) as provisioning SQL, and the check that says
 * in sentences what is wrong with them. Phase 1, workstream D.
 *
 * Plain JavaScript on purpose: scripts/pack/load-ts.mjs imports .mjs files
 * where they are, so this file imports nothing of the repository. What it
 * needs from the TypeScript side (the id maker, the SQL quoting) is passed in
 * by scripts/provision/sql.ts.
 *
 * A daypart entry: { id, name, name_bs?, name_ar?, days?: 1..7[] (left out:
 * every day; [] = no day, its dishes only through a daily menu),
 * starts: "HH:MM", ends: "HH:MM" (earlier than or equal to starts: past
 * midnight / all day), items?: dish ids or dish names of the same menu }.
 */

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const blank = (value) => value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
const same = (value) => String(value).trim().toLocaleLowerCase();

/** Every dish of a menu file: its own id (when the file gives one) and its name. */
function dishesOf(menu) {
  return (menu?.categories ?? []).flatMap((c) => (c?.sections ?? []).flatMap((s) => (s?.items ?? [])))
    .filter((item) => item && !blank(item.name))
    .map((item) => ({ id: typeof item.id === 'string' ? item.id : null, name: String(item.name).trim() }));
}

/**
 * Everything wrong with a menu's dayparts, each a sentence a person who does
 * not write code can act on. Empty: they can be loaded.
 * @param {{ categories?: unknown[], dayparts?: unknown[] }} menu
 * @returns {string[]}
 */
export function checkDayparts(menu) {
  const dayparts = menu?.dayparts;
  if (dayparts === undefined) return [];
  if (!Array.isArray(dayparts)) return ['"dayparts" must be a list.'];
  const errors = [];
  const dishes = dishesOf(menu);
  const ids = new Set();
  const names = new Set();
  dayparts.forEach((dp, i) => {
    const what = !blank(dp?.name) ? `Daypart "${String(dp.name).trim()}"` : `Daypart ${i + 1}`;
    const say = (sentence) => errors.push(`${what}: ${sentence}`);
    if (blank(dp?.id)) say('it has no "id". Give it a short one that never changes, like "breakfast".');
    else if (ids.has(same(dp.id))) say(`its id "${dp.id}" is used by another daypart.`);
    else ids.add(same(dp.id));
    if (blank(dp?.name)) say('it has no name.');
    else if (String(dp.name).trim().length > 60) say('its name is longer than 60 characters.');
    else if (names.has(same(dp.name))) say('there is another daypart with this name.');
    else names.add(same(dp.name));
    for (const key of ['name_bs', 'name_ar']) {
      if (typeof dp?.[key] === 'string' && dp[key].trim().length > 60) say(`${key} is longer than 60 characters.`);
    }
    if (!TIME.test(String(dp?.starts ?? ''))) say(`"starts" must be a time like "07:00", not "${String(dp?.starts ?? '')}".`);
    if (!TIME.test(String(dp?.ends ?? ''))) say(`"ends" must be a time like "11:30", not "${String(dp?.ends ?? '')}".`);
    if (dp?.days !== undefined) {
      if (!Array.isArray(dp.days)) say('"days" must be a list of weekdays, 1 (Monday) to 7 (Sunday).');
      else {
        const bad = dp.days.filter((d) => !Number.isInteger(d) || d < 1 || d > 7);
        if (bad.length) say(`"days" has ${bad.map(String).join(', ')}: weekdays are 1 (Monday) to 7 (Sunday).`);
        else if (new Set(dp.days).size !== dp.days.length) say('"days" names a weekday twice.');
      }
    }
    if (dp?.items !== undefined && !Array.isArray(dp.items)) say('"items" must be a list of dish names or ids.');
    for (const ref of Array.isArray(dp?.items) ? dp.items : []) {
      const found = UUID.test(String(ref)) ? dishes.some((d) => d.id === ref) : dishes.some((d) => same(d.name) === same(ref));
      if (!found) say(`"${String(ref)}" is not a dish of this menu. Use the dish's name as the menu writes it, or its "id".`);
    }
  });
  return errors;
}

/**
 * The PL/pgSQL statements (for the inside of the provisioning DO block) that
 * load a venue's dayparts, link their dishes and switch the venue's
 * 'dayparts' feature on. Only where `filling` (a SQL boolean) holds: the run
 * that loads the venue's menu. Safe to run again (fixed ids, ON CONFLICT DO NOTHING).
 *
 * @param {{
 *   venueId: string, venueName: string,
 *   menu: { dayparts?: unknown[] },
 *   dishes: { id: string, name: string, fileId?: string | null }[],
 *   daypartId: (id: string) => string,
 *   q: (value: string) => string,
 *   json: (rows: unknown[]) => string,
 *   filling: string,
 * }} input  dishes: the ids the menu was loaded with (fileId: the id the file gave, if any).
 * @returns {string | null} null when the menu has no dayparts.
 */
export function daypartsSql({ venueId, venueName, menu, dishes, daypartId, q, json, filling }) {
  const dayparts = Array.isArray(menu?.dayparts) ? menu.dayparts : [];
  if (!dayparts.length) return null;
  const resolve = (ref) => (UUID.test(String(ref))
    ? dishes.find((d) => d.fileId === ref || d.id === ref)
    : dishes.find((d) => same(d.name) === same(ref)))?.id;
  const rows = dayparts.map((dp, i) => ({
    id: UUID.test(String(dp.id)) ? String(dp.id) : daypartId(String(dp.id).trim().toLowerCase()),
    name: String(dp.name).trim(),
    name_bs: blank(dp.name_bs) ? null : String(dp.name_bs).trim(),
    name_ar: blank(dp.name_ar) ? null : String(dp.name_ar).trim(),
    days_of_week: Array.isArray(dp.days) ? [...dp.days].sort((a, b) => a - b) : null,
    starts_at: dp.starts,
    ends_at: dp.ends,
    priority: dayparts.length - i,
  }));
  const links = dayparts.flatMap((dp, i) => (Array.isArray(dp.items) ? dp.items : [])
    .map((ref) => resolve(ref)).filter(Boolean)
    .map((itemId) => ({ menu_item_id: itemId, daypart_id: rows[i].id })));
  const venue = q(venueId);
  return `-- ${venueName}: its dayparts (the times of day its menu changes), their dishes, and the feature that applies them.
IF to_regclass('public.menu_dayparts') IS NOT NULL AND ${filling} THEN
  INSERT INTO public.menu_dayparts(id, venue_id, name, name_bs, name_ar, days_of_week, starts_at, ends_at, priority)
  SELECT x.id, ${venue}, x.name, x.name_bs, x.name_ar, x.days_of_week, x.starts_at, x.ends_at, x.priority
    FROM jsonb_to_recordset(${json(rows)}::jsonb) AS x(id uuid, name text, name_bs text, name_ar text, days_of_week smallint[], starts_at time, ends_at time, priority int)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.menu_item_dayparts(menu_item_id, daypart_id, venue_id)
  SELECT x.menu_item_id, x.daypart_id, ${venue}
    FROM jsonb_to_recordset(${json(links)}::jsonb) AS x(menu_item_id uuid, daypart_id uuid)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.venue_features(venue_id, feature, enabled) VALUES (${venue}, 'dayparts', true)
  ON CONFLICT (venue_id, feature) DO NOTHING;
END IF;`;
}
