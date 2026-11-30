/**
 * The review's logic, apart from the screen: what is wrong with a row, the bulk actions, and the
 * payload that is sent to admin_import_menu.
 *
 * The rule the whole feature rests on: an allergen or a diet tag is saved only if the owner ticked
 * it. `suggested_*` are what the app thinks from a dish's words; they are shown, never sent. A tick
 * moves a tag from `suggested_*` into `allergens` / `dietary_tags`; toPayload sends only those.
 * Pure: no React, no network.
 */
import {
  normName, serverNorm, type Allergen, type DietaryTag, type ImportRow, type MealRole, type Station,
} from './model';
import { PRICE_MAX_MINOR, minorToText } from './money';
import { COURSE_NAMES } from './build';
import { priceCeilingText } from '@/lib/price-ceiling';

export interface ExistingDish { name: string; price_minor: number | null }
export interface ExistingCategory { name: string; name_bs?: string | null; sections: { name: string; name_bs?: string | null }[] }
export interface ExistingMenu { dishes: ExistingDish[]; categories: ExistingCategory[] }
export const EMPTY_MENU: ExistingMenu = { dishes: [], categories: [] };

export type FlagLevel = 'error' | 'warn' | 'info';
export interface Flag { code: string; level: FlagLevel; text: string }

const fmt = (minor: number | null) => minorToText(minor);

/** What is wrong, or worth a look, on each included row. Rows the owner left out have none. */
export function reviewFlags(rows: readonly ImportRow[], existing: ExistingMenu = EMPTY_MENU): Map<string, Flag[]> {
  const out = new Map<string, Flag[]>();
  const add = (id: string, flag: Flag) => out.set(id, [...(out.get(id) ?? []), flag]);

  const known = new Map<string, ExistingDish>();
  for (const d of existing.dishes) if (!known.has(serverNorm(d.name))) known.set(serverNorm(d.name), d);

  // The middle price of the file, to find the one that is far above it.
  const prices = rows.filter((r) => r.include && r.price_minor !== null && r.price_minor > 0).map((r) => r.price_minor as number).sort((a, b) => a - b);
  const median = prices.length ? prices[Math.floor(prices.length / 2)] : null;

  const firstSeen = new Map<string, number>();
  rows.forEach((row, index) => {
    if (!row.include) return;
    const name = row.name.trim();
    if (!name) add(row.id, { code: 'no_name', level: 'error', text: 'Needs a name.' });
    else if (name.length > 120) add(row.id, { code: 'name_long', level: 'error', text: 'The name is over 120 characters.' });
    if (!row.category.trim()) add(row.id, { code: 'no_category', level: 'error', text: 'Needs a category.' });
    else if (row.category.trim().length > 60) add(row.id, { code: 'category_long', level: 'error', text: 'The category is over 60 characters.' });
    if (!row.section.trim()) add(row.id, { code: 'no_section', level: 'error', text: 'Needs a section.' });
    else if (row.section.trim().length > 60) add(row.id, { code: 'section_long', level: 'error', text: 'The section is over 60 characters.' });
    if (row.description.length > 500) add(row.id, { code: 'description_long', level: 'error', text: 'The description is over 500 characters.' });

    if (row.price_minor === null) add(row.id, { code: 'no_price', level: 'error', text: row.price_text ? `Needs a price: “${row.price_text}” could not be read.` : 'Needs a price.' });
    else if (row.price_minor > PRICE_MAX_MINOR) add(row.id, { code: 'price_high', level: 'error', text: `Over ${priceCeilingText()}: the menu does not take a price this high. Check for an extra digit.` });
    else if (row.price_minor === 0) add(row.id, { code: 'price_zero', level: 'warn', text: 'The price is 0: the dish would be free.' });
    else if (row.price_minor < 30) add(row.id, { code: 'price_low', level: 'warn', text: `Only ${fmt(row.price_minor)}: check it.` });
    else if (median !== null && prices.length >= 6 && row.price_minor > median * 12) add(row.id, { code: 'price_outlier', level: 'warn', text: `Much higher than the rest of the menu (${fmt(row.price_minor)}): check it.` });

    if (name) {
      const key = serverNorm(name);
      const earlier = firstSeen.get(key);
      if (earlier !== undefined) add(row.id, { code: 'dup_in_file', level: 'warn', text: `Same name as row ${earlier + 1}: only the first is added.` });
      else firstSeen.set(key, index);
      const there = known.get(key);
      if (there) {
        const differs = row.price_minor !== null && there.price_minor !== null && row.price_minor !== there.price_minor;
        if (row.on_duplicate === 'update' && differs) add(row.id, { code: 'dup_menu_update', level: 'info', text: `Already on your menu: the price changes from ${fmt(there.price_minor)} to ${fmt(row.price_minor)}.` });
        else if (differs) add(row.id, { code: 'dup_menu_differs', level: 'warn', text: `Already on your menu at ${fmt(there.price_minor)}: kept as it is.` });
        else add(row.id, { code: 'dup_menu', level: 'info', text: 'Already on your menu: kept as it is.' });
      }
    }
    if (row.confidence < 0.6 && row.note && !(out.get(row.id) ?? []).length) add(row.id, { code: 'low_confidence', level: 'warn', text: row.note });
    else if (row.confidence < 0.6 && !(out.get(row.id) ?? []).length) add(row.id, { code: 'low_confidence', level: 'warn', text: 'Not sure this was read right: check it.' });
  });
  return out;
}

export interface ReviewSummary {
  total: number;
  included: number;
  errors: number;
  warnings: number;
  alreadyOnMenu: number;
  /** Rows with an error that stop the import until fixed or left out. */
  blocking: string[];
  categories: number;
  sections: number;
}

export function summarize(rows: readonly ImportRow[], flags: Map<string, Flag[]>): ReviewSummary {
  const included = rows.filter((r) => r.include);
  const has = (r: ImportRow, level: FlagLevel) => (flags.get(r.id) ?? []).some((f) => f.level === level);
  const blocking = included.filter((r) => has(r, 'error')).map((r) => r.id);
  return {
    total: rows.length, included: included.length, errors: blocking.length,
    warnings: included.filter((r) => !has(r, 'error') && has(r, 'warn')).length,
    alreadyOnMenu: included.filter((r) => (flags.get(r.id) ?? []).some((f) => f.code.startsWith('dup_menu'))).length,
    blocking,
    categories: new Set(included.map((r) => normName(r.category))).size,
    sections: new Set(included.map((r) => `${normName(r.category)}/${normName(r.section)}`)).size,
  };
}

// ------------------------------------------------------------------ bulk actions (return new rows)

const touch = (rows: readonly ImportRow[], ids: ReadonlySet<string>, change: (r: ImportRow) => Partial<ImportRow>): ImportRow[] =>
  rows.map((r) => (ids.has(r.id) ? { ...r, ...change(r) } : r));

export const setStation = (rows: readonly ImportRow[], ids: ReadonlySet<string>, station: Station): ImportRow[] =>
  touch(rows, ids, () => ({ station, station_guessed: false }));

export function moveTo(rows: readonly ImportRow[], ids: ReadonlySet<string>, category: string, section?: string): ImportRow[] {
  return touch(rows, ids, (r) => ({ category: category.trim(), section: (section ?? r.section ?? '').trim() || category.trim() }));
}

/** Leave rows out of the import (or bring them back). */
export const dropRows = (rows: readonly ImportRow[], ids: ReadonlySet<string>, drop = true): ImportRow[] =>
  touch(rows, ids, () => ({ include: !drop }));

export const setDuplicateMode = (rows: readonly ImportRow[], ids: ReadonlySet<string>, mode: 'skip' | 'update'): ImportRow[] =>
  touch(rows, ids, () => ({ on_duplicate: mode }));

export const editRow = (rows: readonly ImportRow[], id: string, change: Partial<ImportRow>): ImportRow[] =>
  rows.map((r) => (r.id === id ? { ...r, ...change } : r));

/**
 * The owner ticks or unticks an allergen. `suggested_allergens` stays as it is (what the app suggested):
 * a suggestion that is ticked shows as ticked, and as a suggestion again when it is unticked.
 */
export function toggleAllergen(row: ImportRow, allergen: Allergen): ImportRow {
  const on = row.allergens.includes(allergen);
  return { ...row, allergens: on ? row.allergens.filter((a) => a !== allergen) : [...row.allergens, allergen] };
}

export function toggleDiet(row: ImportRow, tag: DietaryTag): ImportRow {
  const on = row.dietary_tags.includes(tag);
  return { ...row, dietary_tags: on ? row.dietary_tags.filter((t) => t !== tag) : [...row.dietary_tags, tag] };
}

/** Ticks every suggested allergen and diet tag on the rows (the owner pressed "Accept all suggestions" after looking). */
export const acceptSuggestions = (rows: readonly ImportRow[], ids: ReadonlySet<string>): ImportRow[] =>
  touch(rows, ids, (r) => ({
    allergens: [...new Set([...r.allergens, ...r.suggested_allergens])],
    dietary_tags: [...new Set([...r.dietary_tags, ...r.suggested_diet])],
  }));

export const setMealRole = (rows: readonly ImportRow[], id: string, role: MealRole | null): ImportRow[] => editRow(rows, id, { meal_role: role });

/** Rewrites the guessed "Food" / "Drinks" (or "Hrana" / "Piće") when the owner changes the menu's language. */
export function relanguage(rows: readonly ImportRow[], to: 'bs' | 'en'): ImportRow[] {
  const all: Record<string, 'Food' | 'Drinks'> = { Food: 'Food', Drinks: 'Drinks', Hrana: 'Food', 'Piće': 'Drinks' };
  const swap = (v: string) => (all[v] ? COURSE_NAMES[to][all[v]] : v);
  return rows.map((r) => ({ ...r, category: swap(r.category), section: swap(r.section) }));
}

/**
 * A category or section that the menu already has under another name in another language is
 * written as the menu's own name, so the import joins it instead of making a second "Piće" beside "Drinks".
 */
export function alignToMenu(rows: readonly ImportRow[], menu: ExistingMenu): ImportRow[] {
  if (!menu.categories.length) return [...rows];
  const cats = new Map<string, ExistingCategory>();
  for (const c of menu.categories) { cats.set(normName(c.name), c); if (c.name_bs) cats.set(normName(c.name_bs), c); }
  return rows.map((r) => {
    const cat = cats.get(normName(r.category));
    if (!cat) return r;
    const sec = cat.sections.find((s) => normName(s.name) === normName(r.section) || (s.name_bs && normName(s.name_bs) === normName(r.section)));
    return { ...r, category: cat.name, section: sec ? sec.name : r.section };
  });
}

// ----------------------------------------------------------------------------------- the payload

export interface PayloadRow {
  category: string; category_bs?: string;
  section: string; section_bs?: string;
  name: string; name_bs?: string;
  description?: string; description_bs?: string;
  price_minor: number;
  station: Station;
  meal_role?: MealRole;
  allergens: Allergen[];
  dietary_tags: DietaryTag[];
  on_duplicate: 'skip' | 'update';
}

export interface ImportPayload {
  source: 'csv' | 'xlsx' | 'pdf' | 'photo' | 'text' | 'manual';
  source_name?: string;
  rows: PayloadRow[];
}

export interface PayloadResult {
  payload: ImportPayload;
  /** Rows left out because they have an error (they were not dropped by the owner). */
  blocked: number;
  /** Rows that were not sent because the owner left them out. */
  dropped: number;
}

/**
 * What is sent to admin_import_menu: the included rows without errors. Allergens and diet tags are
 * only what the owner ticked (`allergens`, `dietary_tags`), never the suggestions. When the menu is in
 * Bosnian the text goes into the Bosnian fields as well, so a Bosnian guest sees it as written.
 */
export function toPayload(
  rows: readonly ImportRow[],
  flags: Map<string, Flag[]>,
  options: { language: 'bs' | 'en'; source: ImportPayload['source']; sourceName?: string },
): PayloadResult {
  const sent: PayloadRow[] = [];
  let blocked = 0;
  let dropped = 0;
  for (const r of rows) {
    if (!r.include) { dropped += 1; continue; }
    if ((flags.get(r.id) ?? []).some((f) => f.level === 'error') || r.price_minor === null) { blocked += 1; continue; }
    const bs = options.language === 'bs';
    const description = r.description.trim();
    sent.push({
      category: r.category.trim(), section: r.section.trim(), name: r.name.trim(),
      ...(bs ? { category_bs: r.category.trim(), section_bs: r.section.trim(), name_bs: r.name.trim() } : {}),
      ...(description ? { description, ...(bs ? { description_bs: description } : {}) } : {}),
      price_minor: r.price_minor, station: r.station,
      ...(r.meal_role ? { meal_role: r.meal_role } : {}),
      allergens: [...new Set(r.allergens)], dietary_tags: [...new Set(r.dietary_tags)],
      on_duplicate: r.on_duplicate,
    });
  }
  return { payload: { source: options.source, ...(options.sourceName ? { source_name: options.sourceName.slice(0, 120) } : {}), rows: sent }, blocked, dropped };
}
