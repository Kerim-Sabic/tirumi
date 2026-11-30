/**
 * One dish as a reader found it, to the row the review shows: the price read with the money rules, the
 * station and kind guessed from the section, allergens and diet tags SUGGESTED from the dish's words
 * (never pre-ticked), and a confidence with the reason when it is not sure. Shared by the table, text
 * and photo readers so the same dish gets the same row from any of them. Pure.
 */
import { parseMoney, PRICE_MAX_MINOR } from './money';
import { blankRow, type Allergen, type DietaryTag, type ImportRow, type SourcePlace, type Station } from './model';
import { guessCategory, guessMealRole, guessStation, suggestAllergens, suggestDiet } from './guess';
import { priceCeilingText } from '@/lib/price-ceiling';

export interface RowInput {
  category?: string;
  section?: string;
  name: string;
  description?: string;
  /** What the source gave: text as printed, a number, or nothing. */
  price?: string | number | null;
  source?: SourcePlace;
  /** The most the reader trusts this row (a photo is read less surely than a spreadsheet). */
  ceiling?: number;
  /** A sentence from the reader (the model's own doubt, for instance). */
  readerNote?: string;
  /** What the source said in so many words. */
  allergens?: Allergen[];
  dietary_tags?: DietaryTag[];
  station?: Station | null;
}

/** "Food" and "Drinks" in the menu's own language. */
export const COURSE_NAMES = { bs: { Food: 'Hrana', Drinks: 'Piće' }, en: { Food: 'Food', Drinks: 'Drinks' } } as const;

export function buildRow(input: RowInput): ImportRow {
  const name = input.name.replace(/\s+/g, ' ').trim();
  const description = (input.description ?? '').replace(/\s+/g, ' ').trim();
  let category = (input.category ?? '').trim();
  let section = (input.section ?? '').trim();
  const issues: string[] = [];
  let confidence = input.ceiling ?? 1;

  if (!category && !section) {
    category = guessCategory(name);
    section = category;
    confidence = Math.min(confidence, 0.7);
    issues.push('No category in the source: guessed.');
  } else if (!category) category = guessCategory(section);
  else if (!section) section = category;

  const money = parseMoney(input.price ?? null);
  const priceText = typeof input.price === 'string' ? input.price.trim() : '';
  if (!money.ok) {
    confidence = Math.min(confidence, 0.35);
    issues.push(money.reason === 'empty' ? 'No price.' : money.reason === 'unclear' ? `The price "${priceText}" could be 8.50 or 8,500: check it.` : `The price "${priceText}" could not be read.`);
  } else if ((money.minor ?? 0) > PRICE_MAX_MINOR) {
    confidence = Math.min(confidence, 0.4);
    issues.push(`This price is over ${priceCeilingText()}: check it.`);
  } else if (money.minor === 0) {
    confidence = Math.min(confidence, 0.6);
    issues.push('The price is 0.');
  }
  if (name.length > 120) { confidence = Math.min(confidence, 0.5); issues.push('The name is very long.'); }
  if (input.readerNote) issues.push(input.readerNote);

  const row = blankRow({
    category, section, name, description, price_minor: money.ok ? money.minor : null,
    ...(money.ok || !priceText ? {} : { price_text: priceText }), source: input.source,
  });
  row.allergens = input.allergens ?? [];
  row.dietary_tags = input.dietary_tags ?? [];
  row.suggested_allergens = suggestAllergens(name, description).filter((a) => !row.allergens.includes(a));
  row.suggested_diet = suggestDiet(name, description, [...row.allergens, ...row.suggested_allergens]).filter((d) => !row.dietary_tags.includes(d));
  if (input.station) { row.station = input.station; row.station_guessed = false; }
  else { row.station = guessStation(section || category, name); row.station_guessed = true; }
  row.meal_role = guessMealRole(section || category, name);
  row.confidence = Math.round(confidence * 100) / 100;
  if (issues.length) row.note = issues.join(' ');
  return row;
}

/** Writes "Food"/"Drinks" in the menu's language on rows whose category was guessed. */
export function localiseCourses(rows: ImportRow[], language: 'bs' | 'en'): void {
  const names = COURSE_NAMES[language];
  for (const r of rows) {
    if (r.category === 'Food' || r.category === 'Drinks') r.category = names[r.category];
    if (r.section === 'Food' || r.section === 'Drinks') r.section = names[r.section];
  }
}
