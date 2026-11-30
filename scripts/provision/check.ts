/**
 * Checks a pack's setup before any SQL is made from it, and says in a
 * sentence what is wrong: a venue the pack does not have, a table number used
 * twice, an opening time that is not a time, a dish without a price.
 *
 * Pure: no files, no database. It runs in Node and in the browser.
 */
import type { RestaurantPack } from '../../restaurants/types';
import type { PackSetup } from '../../restaurants/types-data';
import { checkDayparts } from './dayparts.mjs';
import { checkMenu } from './menu';
import { nameId } from './ids';
import { checkModifierGroups } from './modifiers.mjs';

/**
 * The row the schema gives the first restaurant of every database, and what
 * the database answers when a request names no restaurant (default_venue() in
 * supabase/migrations/20261201000000_baseline.sql).
 */
export const FIRST_VENUE_ID = 'a5000000-0000-4000-8000-000000000001';

/** The database's own rule for a venue's slug (venues_slug_check). */
const DB_SLUG = /^[a-z0-9-]{2,40}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ORIGIN = /^https?:\/\/[^/\s]+$/;
/** What the functions take for a waiter's made-up sign-in address (supabase/functions/_shared/restaurant.ts). */
export const STAFF_DOMAIN = /^waiter\.[a-z0-9-]+(\.[a-z0-9-]+)*\.local$/;

export function checkSetup(pack: RestaurantPack, setup: PackSetup): string[] {
  const errors: string[] = [];
  const where = `restaurants/${pack.id}/setup.ts`;
  const slugs = Object.keys(pack.venues);

  const first = pack.venues[pack.defaultVenue];
  if (first && first.dbId !== FIRST_VENUE_ID) {
    errors.push(`restaurants/${pack.id}/pack.ts: the default venue "${pack.defaultVenue}" must have dbId ${FIRST_VENUE_ID}. The database gives that row to a request that names no restaurant.`);
  }
  for (const slug of slugs) {
    if (!DB_SLUG.test(slug)) errors.push(`restaurants/${pack.id}/pack.ts: the venue slug "${slug}" must be 2 to 40 lowercase letters, digits and hyphens for the database to take it.`);
  }

  for (const slug of Object.keys(setup.venues ?? {})) {
    if (!pack.venues[slug]) errors.push(`${where}: it sets up "${slug}", which is not a venue of this pack (${slugs.join(', ')}).`);
  }

  for (const slug of slugs) {
    const venue = setup.venues?.[slug];
    if (!venue) continue;
    const say = (sentence: string) => errors.push(`${where}, ${slug}: ${sentence}`);

    if (venue.mode !== undefined && venue.mode !== 'ordering' && venue.mode !== 'menu-only') say(`mode "${String(venue.mode)}" must be "ordering" or "menu-only".`);
    if (venue.printHeader !== undefined && !venue.printHeader.trim()) say('printHeader is empty. Leave it out and the tickets carry the venue\'s name.');

    if (venue.orderingHours) {
      const { open, close } = venue.orderingHours;
      if (!TIME.test(open) || !TIME.test(close)) say(`orderingHours must be two times like "09:00" and "23:00", not "${open}" and "${close}".`);
      else if (open === close) say('orderingHours opens and closes at the same time. Leave it out to take orders whenever the doors are open.');
    }

    const res = venue.reservations;
    if (res) {
      if (!TIME.test(res.open) || !TIME.test(res.close)) say(`reservations.open and .close must be times like "11:00" and "21:00", not "${res.open}" and "${res.close}".`);
      else if (res.open >= res.close) say(`reservations.open (${res.open}) must be earlier than reservations.close (${res.close}).`);
      const whole = (value: number | undefined, name: string, min: number, max: number) => {
        if (value !== undefined && (!Number.isInteger(value) || value < min || value > max)) say(`reservations.${name} must be a whole number from ${min} to ${max}, not ${value}.`);
      };
      whole(res.maxParty, 'maxParty', 1, 50);
      whole(res.daysAhead, 'daysAhead', 1, 365);
      whole(res.leadMinutes, 'leadMinutes', 0, 1440);
    }

    if (venue.floor) {
      const names = new Set<string>();
      const numbers = new Map<number, string>();
      venue.floor.forEach((section, i) => {
        const name = (section.name ?? '').trim();
        if (!name) say(`floor section ${i + 1} has no name.`);
        else if (names.has(name.toLowerCase())) say(`the floor has two sections called "${name}".`);
        names.add(name.toLowerCase());
        if (section.color !== undefined && !/^#[0-9a-fA-F]{6}$/.test(section.color)) say(`the colour of "${name}" must be like "#5E7F5A", not "${section.color}".`);
        if (!Array.isArray(section.tables) || section.tables.length === 0) { say(`"${name}" has no tables.`); return; }
        for (const number of section.tables) {
          if (!Number.isInteger(number) || number < 1 || number > 9999) say(`table "${String(number)}" in "${name}" must be a whole number from 1 to 9999.`);
          else if (numbers.has(number)) say(`table ${number} is in "${numbers.get(number)}" and in "${name}". A table number is used once.`);
          else numbers.set(number, name);
        }
      });
    }

    if (venue.menu) {
      for (const problem of checkMenu(venue.menu)) errors.push(`${slug}'s menu: ${problem}`);
      for (const problem of checkModifierGroups(venue.menu, { packId: pack.id, slug, nameId })) errors.push(`${slug}'s menu: ${problem}`);
      for (const problem of checkDayparts(venue.menu)) errors.push(`${slug}'s menu: ${problem}`);
    }
  }

  const fn = setup.functions;
  if (fn?.staffEmailDomain !== undefined && !STAFF_DOMAIN.test(fn.staffEmailDomain)) {
    errors.push(`${where}: functions.staffEmailDomain "${fn.staffEmailDomain}" must look like "waiter.<name>.local" (lowercase), the form the sign-in functions take for a waiter.`);
  }
  for (const origin of fn?.extraOrigins ?? []) {
    if (!ORIGIN.test(origin)) errors.push(`${where}: functions.extraOrigins has "${origin}", which is not an address like https://example.com (no path, no trailing slash).`);
  }
  return errors;
}
