/**
 * The menu import's shapes: what a source gives (ImportRow), and what the review and the commit work with.
 * Pure types and small helpers: no React, no network.
 */

export const STATIONS = ['kitchen', 'bar'] as const;
export type Station = (typeof STATIONS)[number];

/** The allergens and diet tags the app knows (restaurants/types-data.ts, the server's lists). */
export const ALLERGENS = ['gluten', 'dairy', 'eggs', 'fish', 'shellfish', 'nuts', 'peanuts', 'soy', 'sesame', 'celery', 'mustard', 'sulphites'] as const;
export const DIETARY_TAGS = ['vegetarian', 'vegan', 'spicy', 'gluten_free', 'dairy_free', 'contains_nuts'] as const;
export const MEAL_ROLES = ['starter', 'main', 'side', 'dessert', 'hot_drink', 'cold_drink'] as const;
export type Allergen = (typeof ALLERGENS)[number];
export type DietaryTag = (typeof DIETARY_TAGS)[number];
export type MealRole = (typeof MEAL_ROLES)[number];

/** Where a menu came from. */
export type SourceKind = 'xlsx' | 'csv' | 'pdf' | 'photo' | 'text';

/** Where in the source a dish was, for the sentence "row 14 of Pića". */
export interface SourcePlace {
  sheet?: string;
  row?: number;
  line?: number;
  page?: number;
}

/**
 * One dish as read from a source, before the owner has looked at it.
 * `allergens` and `dietary_tags` hold only what the source itself said in so many words (a column
 * "Alergeni: gluten, mlijeko"); everything the importer merely guesses from the dish's name is in the
 * `suggested*` lists, which are never saved until the owner ticks them in the review.
 */
export interface ImportRow {
  id: string;
  /** The course ("Food", "Drinks"). */
  category: string;
  /** The section inside it ("Pizza", "Coffee"). */
  section: string;
  name: string;
  /** Minor units; null when the source gave none or none that could be read. */
  price_minor: number | null;
  /** What the price text said when it could not be read ("8.500"), to show beside the field. */
  price_text?: string;
  description: string;
  station: Station;
  /** The station was guessed from the section, not given by the source. */
  station_guessed: boolean;
  meal_role: MealRole | null;
  allergens: Allergen[];
  dietary_tags: DietaryTag[];
  suggested_allergens: Allergen[];
  suggested_diet: DietaryTag[];
  /** 0 to 1: how sure the reader is that this row is a dish with this name and price. */
  confidence: number;
  /** Why it is not surer, in a sentence. */
  note?: string;
  source?: SourcePlace;
  /** In the commit (the owner can drop a row). */
  include: boolean;
  /** When the dish is already on the menu: leave it, or take the new price. */
  on_duplicate: 'skip' | 'update';
}

/** What reading a source gives. */
export interface ParsedMenu {
  kind: SourceKind;
  rows: ImportRow[];
  /** Sentences about what was found and what was left out ("Sheet 'Stock' has no prices: skipped"). */
  notes: string[];
  /** A currency found in the prices ("KM", "EUR"), if all agreed. */
  currency?: string;
  /** The source's language, by its letters and words: 'bs' (Bosnian, Croatian, Serbian) or 'en'. */
  language: 'bs' | 'en';
}

let counter = 0;
/** A local id for a row (never sent to the server). */
export const rowId = (): string => `r${Date.now().toString(36)}${(counter += 1).toString(36)}`;

/** A row with everything defaulted, to be filled by a reader. */
export function blankRow(over: Partial<ImportRow> = {}): ImportRow {
  return {
    id: rowId(), category: '', section: '', name: '', price_minor: null, description: '', station: 'kitchen', station_guessed: true,
    meal_role: null, allergens: [], dietary_tags: [], suggested_allergens: [], suggested_diet: [], confidence: 1, include: true,
    on_duplicate: 'skip', ...over,
  };
}

/** The name as it is compared: lower case, spaces collapsed, accents folded (as the server's onboarding_norm, plus accents). */
export const normName = (name: string): string =>
  name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

/** The server's own comparison (lower case, spaces collapsed; no accent folding), for matching what is on the menu. */
export const serverNorm = (name: string): string => name.toLowerCase().replace(/\s+/g, ' ').trim();
