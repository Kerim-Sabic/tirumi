/**
 * Makes a new database one restaurant's: the SQL that turns the schema as the
 * migrations leave it into the pack that is given, ready for its first order.
 *
 * The migrations in supabase/migrations are the schema's only source.
 * Applied to an empty project they leave two placeholder venue rows with their
 * settings, and two functions that call no project
 * yet. This is the step after them. On a database nobody has used yet it
 * takes those rows over and writes the pack's venues, settings, floor and menu
 * instead.
 *
 * It is safe to run again, and safe to run by mistake:
 *
 *   - Run twice, it changes nothing the second time.
 *   - On a database that is this pack's already, it only adds what is
 *     missing (a venue the pack gained, a floor or a menu where there is
 *     none). Settings, a floor and a menu that exist are the restaurant's
 *     own by then (edited in the admin) and are never touched.
 *   - On a database that is someone else's and has been used (orders, staff,
 *     tables), it stops before changing anything and says why.
 *
 * The script is one statement, so it happens whole or not at all.
 *
 * A pure function: pack data in, SQL out. No files, no database, no clock,
 * no randomness (the database draws the QR tokens), so the same pack always
 * gives the same SQL, in Node and in the browser alike.
 */
import type { RestaurantPack } from '../../restaurants/types';
import type { PackSetup, VenueSetup } from '../../restaurants/types-data';
import { checkSetup } from './check';
import { daypartsSql } from './dayparts.mjs';
import { nameId } from './ids';
import { modifierSteps } from './modifiers.mjs';

export interface ProvisionInput {
  pack: RestaurantPack;
  setup: PackSetup;
  /**
   * Where this project's functions answer: "https://<ref>.supabase.co". The
   * database calls two of them itself (lock-screen alerts, WhatsApp
   * messages). Null: it calls nobody, and those two features stay off.
   */
  projectUrl: string | null;
  /**
   * Venue slugs whose menu is taken out and loaded again from the pack, for
   * correcting a menu file before opening. Refused once the venue has taken
   * an order.
   */
  replaceMenu?: string[];
}

export interface Provisioning {
  /**
   * The script: one statement (a single DO block). Every tool takes it as it
   * is: `supabase db query --file` (which runs a file as one statement), the
   * dashboard's SQL editor, psql, and the in-browser database of the offline
   * demo.
   */
  sql: string;
  /** What the script carries, for a line on the screen. */
  summary: { venue: string; name: string; sections: number; tables: number; categories: number; dishes: number }[];
}

/** Thrown when the pack cannot be turned into SQL; `problems` has a sentence for each reason. */
export class SetupError extends Error {
  problems: string[];
  constructor(problems: string[]) {
    super(`This pack cannot be set up yet:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'SetupError';
    this.problems = problems;
  }
}

const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
const orNull = (value: string | null | undefined) => (value === null || value === undefined || value.trim() === '' ? 'NULL' : q(value.trim()));
const json = (rows: unknown[]) => q(`[\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]`);
const text = (value: string | null | undefined) => (value === null || value === undefined || value.trim() === '' ? null : value.trim());
/** Moves code to the right. The only text that runs over several lines is JSON and SQL, where spaces at a line's start mean nothing. */
const indent = (code: string, by: number) => code.split('\n').map((line) => (line ? ' '.repeat(by) + line : line)).join('\n');

/** Colours for the floor plan's sections when the pack names none. */
const SECTION_COLOURS = ['#B0641F', '#5E7F5A', '#3F7C85', '#8A5A83', '#A14A3B', '#4F6D8F'];

/** Tables that say a database is in use: with any row in one of these it is somebody's restaurant. */
const SIGNS_OF_LIFE: [string, string][] = [
  ['orders', 'orders'], ['table_sessions', 'guests at tables'], ['tables', 'tables'],
  ['user_roles', 'staff accounts'], ['waiters', 'waiters'], ['reservations', 'reservations'],
];

/** What holds a venue's menu, children first. */
const MENU_TABLES = [
  'menu_item_modifier_groups', 'modifier_options', 'modifier_groups',
  'menu_dayparts', 'daily_menus',
  'menu_item_recommendations', 'menu_combo_options', 'menu_combo_slots', 'suggestion_priors',
  'menu_item_availability_log', 'menu_items', 'subcategories', 'categories',
];

function settingsFor(pack: RestaurantPack, slug: string, setup: VenueSetup): string {
  const venue = pack.venues[slug];
  const set: string[] = [
    `print_header = ${q((setup.printHeader ?? venue.name).trim())}`,
    `menu_only = ${setup.mode === 'menu-only'}`,
    'ordering_enabled = true',
    `pay_at_table_enabled = ${setup.payAtTable ?? true}`,
    `service_open = ${setup.orderingHours ? `${q(setup.orderingHours.open)}::time` : 'NULL'}`,
    `service_close = ${setup.orderingHours ? `${q(setup.orderingHours.close)}::time` : 'NULL'}`,
  ];
  if (setup.printFooter !== undefined) set.push(`print_footer = ${q(setup.printFooter.trim())}`);
  const res = setup.reservations;
  if (res) {
    set.push(
      'reservations_enabled = true',
      `reservations_open = ${q(res.open)}::time`,
      `reservations_close = ${q(res.close)}::time`,
      `reservations_max_party = ${res.maxParty ?? 10}`,
      `reservations_days_ahead = ${res.daysAhead ?? 30}`,
      `reservations_lead_minutes = ${res.leadMinutes ?? 60}`,
      `reservations_phone = ${orNull(res.phone === undefined ? venue.phone : res.phone)}`,
      `reservations_note = ${orNull(res.note)}`,
    );
  } else {
    set.push('reservations_enabled = false');
  }
  return `-- ${venue.name}: how it starts. Only for a venue this run sets up; one that is here already keeps its own settings.
UPDATE public.restaurant_settings s
   SET ${set.join(',\n       ')}
  FROM _provision_venue p
 WHERE s.venue_id = p.id AND p.id = ${q(venue.dbId)} AND p.state <> 'kept';`;
}

/**
 * The SQL that makes a database this pack's. Throws SetupError, with a
 * sentence for each reason, when the pack or its setup is not right.
 */
export function provisioningSql(input: ProvisionInput): Provisioning {
  const { pack, setup } = input;
  const problems = checkSetup(pack, setup);
  const projectUrl = input.projectUrl === null ? null : input.projectUrl.trim().replace(/\/+$/, '');
  if (projectUrl !== null && !/^https?:\/\/[^/\s]+$/.test(projectUrl)) {
    problems.push(`The project address "${input.projectUrl}" must be like https://abcdefghijklmnop.supabase.co (no path).`);
  }
  for (const slug of input.replaceMenu ?? []) {
    if (!pack.venues[slug]) problems.push(`--replace-menu names "${slug}", which is not a venue of this pack (${Object.keys(pack.venues).join(', ')}).`);
    else if (!setup.venues?.[slug]?.menu) problems.push(`--replace-menu names "${slug}", but the pack has no menu for it to load.`);
  }
  if (problems.length) throw new SetupError(problems);

  const slugs = Object.keys(pack.venues);
  /*
   * The steps, in order. Each is PL/pgSQL for the inside of the one DO block:
   * plain statements, or a block of its own (DECLARE … BEGIN … END;) whose
   * variables are named so that none can be taken for a column or a table.
   */
  const steps: string[] = [];
  const summary: Provisioning['summary'] = [];

  // ---- 1. Is this a database to set up?
  steps.push(`-- The schema must be here first: the migrations make it (docs/new-restaurant-database.md).
IF to_regclass('public.venues') IS NULL OR to_regclass('public.restaurant_settings') IS NULL OR to_regclass('public.menu_items') IS NULL THEN
  RAISE EXCEPTION 'The schema is not here yet. Apply the migrations first, then run this again.';
END IF;`);

  steps.push(`-- The pack's venues, and where each stands in this database:
--   new    not here yet
--   kept   here already under its own name: only what is missing is added
--   taken  the row is here under another name (the schema ships it so): it becomes this venue
DROP TABLE IF EXISTS pg_temp._provision_venue;
CREATE TEMP TABLE _provision_venue (
  id uuid PRIMARY KEY, slug text NOT NULL, name text NOT NULL, is_live boolean NOT NULL, state text NOT NULL,
  fill_floor boolean NOT NULL DEFAULT false, fill_menu boolean NOT NULL DEFAULT false
) ON COMMIT DROP;
INSERT INTO _provision_venue(id, slug, name, is_live, state)
SELECT p.id, p.slug, p.name, p.is_live,
       CASE WHEN v.id IS NULL THEN 'new' WHEN v.slug = p.slug THEN 'kept' ELSE 'taken' END
  FROM (VALUES
${slugs.map((slug) => `    (${q(pack.venues[slug].dbId)}::uuid, ${q(slug)}, ${q(pack.venues[slug].name)}, ${pack.venues[slug].live})`).join(',\n')}
  ) AS p(id, slug, name, is_live)
  LEFT JOIN public.venues v ON v.id = p.id;`);

  steps.push(`-- A database with anything in it that is not this pack's is only taken over while nobody has used it.
DECLARE
  others_here text;
  signs_of_use text;
BEGIN
  SELECT string_agg(format('%s (%s)', v.name, v.slug), ', ' ORDER BY v.slug) INTO others_here
    FROM public.venues v
   WHERE NOT EXISTS (SELECT 1 FROM _provision_venue p WHERE p.id = v.id AND p.state = 'kept');
  IF others_here IS NOT NULL THEN
    SELECT string_agg(found.what, ', ') INTO signs_of_use FROM (
${SIGNS_OF_LIFE.map(([table, what]) => `      SELECT ${q(what)} AS what WHERE EXISTS (SELECT 1 FROM public.${table})`).join('\n      UNION ALL\n')}
    ) AS found;
    IF signs_of_use IS NOT NULL THEN
      RAISE EXCEPTION 'This database is already a restaurant''s: it has % and is in use (it has %). Setting up "${pack.id}" is for a new, empty project. Nothing was changed.', others_here, signs_of_use;
    END IF;
  END IF;
END;`);

  // ---- 2. What the schema ships as placeholders goes
  steps.push(`-- What the migrations left of another restaurant goes: everything of a venue
-- this pack does not have, and everything of a row it takes over except its
-- settings row (which starts again from the columns' defaults, keeping its
-- own freshly drawn room code). Reached only on an unused database (the
-- check above). Nothing here runs for a venue that is this pack's already.
DECLARE
  leaving record;
  holding record;
  reset_columns text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.venues x LEFT JOIN _provision_venue p ON p.id = x.id WHERE p.id IS NULL OR p.state = 'taken') THEN
    -- A settings row made from here on carries no restaurant's name until it is given its own.
    ALTER TABLE public.restaurant_settings ALTER COLUMN print_header SET DEFAULT '';

    FOR leaving IN SELECT x.id, (p.id IS NULL) AS for_good
                     FROM public.venues x LEFT JOIN _provision_venue p ON p.id = x.id
                    WHERE p.id IS NULL OR p.state = 'taken' LOOP
      -- Rows that others point at cannot go before those others: a few rounds empty them all.
      FOR turn IN 1..6 LOOP
        FOR holding IN SELECT c.table_name
                         FROM information_schema.columns c
                         JOIN information_schema.tables b ON b.table_schema = c.table_schema AND b.table_name = c.table_name AND b.table_type = 'BASE TABLE'
                        WHERE c.table_schema = 'public' AND c.column_name = 'venue_id'
                          AND (leaving.for_good OR c.table_name <> 'restaurant_settings') LOOP
          BEGIN
            EXECUTE format('DELETE FROM public.%I WHERE venue_id = $1', holding.table_name) USING leaving.id;
          EXCEPTION WHEN foreign_key_violation THEN
            NULL;
          END;
        END LOOP;
      END LOOP;
      IF leaving.for_good THEN
        DELETE FROM public.venues x WHERE x.id = leaving.id;
      END IF;
    END LOOP;

    SELECT string_agg(format('%I = DEFAULT', c.column_name), ', ') INTO reset_columns
      FROM information_schema.columns c
     WHERE c.table_schema = 'public' AND c.table_name = 'restaurant_settings'
       AND c.column_name NOT IN ('id', 'venue_id', 'venue_qr_token', 'venue_qr_rotated_at');
    EXECUTE format('UPDATE public.restaurant_settings SET %s WHERE venue_id IN (SELECT id FROM _provision_venue WHERE state = %L)', reset_columns, 'taken');
  END IF;
END;`);

  // ---- 3. The pack's venues and their settings rows
  steps.push(`-- The venues, as the pack names them.
INSERT INTO public.venues(id, slug, name, is_live)
SELECT p.id, p.slug, p.name, p.is_live FROM _provision_venue p
ON CONFLICT (id) DO UPDATE
   SET slug = EXCLUDED.slug, name = EXCLUDED.name, is_live = EXCLUDED.is_live
 WHERE (public.venues.slug, public.venues.name, public.venues.is_live) IS DISTINCT FROM (EXCLUDED.slug, EXCLUDED.name, EXCLUDED.is_live);`);

  steps.push(`-- A settings row for a venue that has none (the schema's defaults, a room code of its own).
INSERT INTO public.restaurant_settings(id, venue_id)
SELECT (SELECT COALESCE(max(s.id), 0) FROM public.restaurant_settings s) + row_number() OVER (ORDER BY p.slug), p.id
  FROM _provision_venue p
 WHERE NOT EXISTS (SELECT 1 FROM public.restaurant_settings s WHERE s.venue_id = p.id);`);

  for (const slug of slugs) steps.push(settingsFor(pack, slug, setup.venues?.[slug] ?? {}));

  // ---- 4. A menu to load again, while the venue has taken no order
  for (const slug of input.replaceMenu ?? []) {
    const venue = pack.venues[slug];
    steps.push(`-- ${venue.name}: its menu is taken out, to be loaded again below.
BEGIN
  IF EXISTS (SELECT 1 FROM public.order_items x WHERE x.venue_id = ${q(venue.dbId)}) THEN
    RAISE EXCEPTION '${venue.name.replace(/'/g, "''").replace(/%/g, '%%')} has taken orders: its menu is edited in Admin → Menu now, and is not replaced from the pack. Nothing was changed.';
  END IF;
  FOR turn IN 1..3 LOOP
${MENU_TABLES.map((table) => `    BEGIN
      IF to_regclass('public.${table}') IS NOT NULL THEN DELETE FROM public.${table} x WHERE x.venue_id = ${q(venue.dbId)}; END IF;
    EXCEPTION WHEN foreign_key_violation THEN NULL;
    END;`).join('\n')}
  END LOOP;
END;`);
  }

  // ---- 5. What is missing: a floor where there is none, a menu where there is none
  steps.push(`-- From here on rows are only added, and only where a venue has none of the kind.
UPDATE _provision_venue p
   SET fill_floor = NOT EXISTS (SELECT 1 FROM public.sections x WHERE x.venue_id = p.id)
                AND NOT EXISTS (SELECT 1 FROM public.tables x WHERE x.venue_id = p.id),
       fill_menu = NOT EXISTS (SELECT 1 FROM public.categories x WHERE x.venue_id = p.id);`);

  for (const slug of slugs) {
    const venue = pack.venues[slug];
    const venueSetup = setup.venues?.[slug] ?? {};
    const id = q(venue.dbId);
    const count = { venue: slug, name: venue.name, sections: 0, tables: 0, categories: 0, dishes: 0 };
    summary.push(count);

    const floor = venueSetup.floor ?? [];
    if (floor.length) {
      const sections = floor.map((section, i) => ({
        id: nameId(pack.id, slug, 'floor', section.name.trim().toLowerCase()),
        name: section.name.trim(),
        color: section.color ?? SECTION_COLOURS[i % SECTION_COLOURS.length],
        sort_order: i + 1,
      }));
      const tables = floor.flatMap((section, i) => section.tables.map((number) => ({
        id: nameId(pack.id, slug, 'table', number), table_number: number, section_id: sections[i].id,
      })));
      count.sections = sections.length;
      count.tables = tables.length;
      const filling = `(SELECT p.fill_floor FROM _provision_venue p WHERE p.id = ${id})`;
      steps.push(`-- ${venue.name}: the room.
INSERT INTO public.sections(id, name, color, sort_order, venue_id)
SELECT x.id, x.name, x.color, x.sort_order, ${id}
  FROM jsonb_to_recordset(${json(sections)}::jsonb) AS x(id uuid, name text, color text, sort_order int)
 WHERE ${filling};`);
      steps.push(`-- ${venue.name}: its tables. Each draws its own QR token as it is made; none is written here.
INSERT INTO public.tables(id, table_number, section_id, venue_id)
SELECT x.id, x.table_number, x.section_id, ${id}
  FROM jsonb_to_recordset(${json(tables)}::jsonb) AS x(id uuid, table_number int, section_id uuid)
 WHERE ${filling}
 ORDER BY x.table_number;`);
    }

    const menu = venueSetup.menu;
    if (menu?.categories.length) {
      const categories: Record<string, unknown>[] = [];
      const sections: Record<string, unknown>[] = [];
      const items: Record<string, unknown>[] = [];
      menu.categories.forEach((category, c) => {
        const categoryKey = category.name.trim().toLowerCase();
        const categoryId = category.id ?? nameId(pack.id, slug, 'category', categoryKey);
        categories.push({ id: categoryId, name: category.name.trim(), name_bs: text(category.name_bs), name_ar: text(category.name_ar), sort_order: c + 1 });
        category.sections.forEach((section) => {
          const sectionKey = section.name.trim().toLowerCase();
          const sectionId = section.id ?? nameId(pack.id, slug, 'section', categoryKey, sectionKey);
          sections.push({ id: sectionId, category_id: categoryId, name: section.name.trim(), name_bs: text(section.name_bs), name_ar: text(section.name_ar), sort_order: sections.length + 1 });
          section.items.forEach((item, i) => {
            const cost = item.cost ?? null;
            items.push({
              id: item.id ?? nameId(pack.id, slug, 'dish', categoryKey, sectionKey, item.name.trim().toLowerCase()),
              subcategory_id: sectionId,
              name: item.name.trim(), name_bs: text(item.name_bs), name_ar: text(item.name_ar),
              description: text(item.description), description_bs: text(item.description_bs), description_ar: text(item.description_ar),
              price: item.price, food_cost: cost,
              is_available: item.available ?? true,
              station: item.station ?? 'kitchen',
              meal_role: item.meal_role ?? null,
              allergens: item.allergens ?? [], dietary_tags: item.dietary_tags ?? [],
              prep_minutes: item.prep_minutes ?? null, portion_note: text(item.portion_note),
              sort_order: i + 1, image_url: text(item.image),
              featured_rank: item.featured_rank ?? null,
              featured_note: text(item.featured_note), featured_note_bs: text(item.featured_note_bs), featured_note_ar: text(item.featured_note_ar),
              // What the dish leaves after its cost, 0 to 100: breaks ties between suggestions. 0 until a cost is known.
              margin_score: cost !== null && item.price > 0 ? Math.max(0, Math.min(100, Math.round(100 * (1 - cost / item.price)))) : 0,
            });
          });
        });
      });
      count.categories = categories.length;
      count.dishes = items.length;
      const filling = `(SELECT p.fill_menu FROM _provision_venue p WHERE p.id = ${id})`;
      steps.push(`-- ${venue.name}: the menu's courses.
INSERT INTO public.categories(id, name, name_bs, name_ar, sort_order, venue_id)
SELECT x.id, x.name, x.name_bs, x.name_ar, x.sort_order, ${id}
  FROM jsonb_to_recordset(${json(categories)}::jsonb) AS x(id uuid, name text, name_bs text, name_ar text, sort_order int)
 WHERE ${filling};`);
      steps.push(`-- ${venue.name}: the sections under them.
INSERT INTO public.subcategories(id, category_id, name, name_bs, name_ar, sort_order, venue_id)
SELECT x.id, x.category_id, x.name, x.name_bs, x.name_ar, x.sort_order, ${id}
  FROM jsonb_to_recordset(${json(sections)}::jsonb) AS x(id uuid, category_id uuid, name text, name_bs text, name_ar text, sort_order int)
 WHERE ${filling};`);
      steps.push(`-- ${venue.name}: the dishes.
INSERT INTO public.menu_items(
  id, subcategory_id, name, name_bs, name_ar, description, description_bs, description_ar,
  price, food_cost, is_available, station, meal_role, allergens, dietary_tags, prep_minutes, portion_note,
  sort_order, image_url, featured_rank, featured_note, featured_note_bs, featured_note_ar, margin_score, venue_id)
SELECT x.id, x.subcategory_id, x.name, x.name_bs, x.name_ar, x.description, x.description_bs, x.description_ar,
       x.price, x.food_cost, x.is_available, x.station, x.meal_role, x.allergens, x.dietary_tags, x.prep_minutes, x.portion_note,
       x.sort_order, x.image_url, x.featured_rank, x.featured_note, x.featured_note_bs, x.featured_note_ar, x.margin_score, ${id}
  FROM jsonb_to_recordset(${json(items)}::jsonb) AS x(
         id uuid, subcategory_id uuid, name text, name_bs text, name_ar text, description text, description_bs text, description_ar text,
         price numeric, food_cost numeric, is_available boolean, station text, meal_role public.meal_role, allergens text[], dietary_tags text[],
         prep_minutes smallint, portion_note text, sort_order int, image_url text, featured_rank smallint,
         featured_note text, featured_note_bs text, featured_note_ar text, margin_score smallint)
 WHERE ${filling};`);
      const dayparts = daypartsSql({
        venueId: venue.dbId, venueName: venue.name, menu, q, json, filling,
        dishes: menu.categories.flatMap((c) => c.sections.flatMap((s) => s.items)).map((item, i) => ({ id: items[i].id as string, name: item.name.trim(), fileId: item.id ?? null })),
        daypartId: (key: string) => nameId(pack.id, slug, 'daypart', key),
      });
      if (dayparts) steps.push(dayparts);
    }
    // The menu's option groups (scripts/provision/modifiers.mjs), once its dishes are there.
    steps.push(...modifierSteps({ packId: pack.id, slug, nameId, venue, menu }));
  }

  // ---- 6. Whose functions the database calls
  const address = (fn: string) => (projectUrl === null ? 'NULL::text' : `${q(`${projectUrl}/functions/v1/${fn}`)}::text`);
  const aim = (name: string, fn: string, what: string) => `EXECUTE $ddl$
  CREATE OR REPLACE FUNCTION public.${name}()
  RETURNS text
  LANGUAGE sql
  IMMUTABLE
  AS $function$
    -- ${what}: this project's own function${projectUrl === null ? ' (no address was given: nobody is called)' : ''}.
    SELECT ${address(fn)};
  $function$
$ddl$;`;
  const both = `${aim('staff_push_url', 'notify-staff', 'Lock-screen alerts')}\n${aim('reservation_messages_url', 'reservation-messages', 'WhatsApp messages about a reservation')}`;
  if (projectUrl !== null) {
    steps.push(`-- The database calls two functions itself. The migrations aim them at no
-- project; here they are aimed at this one.
${both}`);
    steps.push(`-- Those calls are sent by pg_net. A new project offers it switched off; it is
-- switched on here where the server has it, and where it does not (a test
-- database) the calls are simply not made.
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net')
     AND EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_net') THEN
    CREATE EXTENSION IF NOT EXISTS pg_net;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_net could not be switched on here (%): lock-screen alerts and WhatsApp messages wait until it is', SQLERRM;
END;`);
  } else {
    steps.push(`-- No project address was given, so the two functions the database calls
-- itself are aimed at nobody, unless this database was the pack's own
-- already. Run this again with the project's address to switch lock-screen
-- alerts and WhatsApp messages on.
IF EXISTS (SELECT 1 FROM _provision_venue p WHERE p.state <> 'kept') THEN
${indent(both, 2)}
END IF;`);
  }

  const header = `-- Sets a database up as "${pack.id}": ${slugs.map((slug) => pack.venues[slug].name).join(', ')}.
-- Made by scripts/provision from restaurants/${pack.id}/ (pack.ts, setup.ts). Do not edit: change the pack and make it again.
-- Apply it after the migrations (docs/new-restaurant-database.md). It is one statement: it happens whole or
-- not at all. Running it again changes nothing.`;
  return { sql: `${header}\nDO $provision$\nBEGIN\n\n${steps.map((step) => indent(step, 2)).join('\n\n')}\n\nEND\n$provision$;\n`, summary };
}
