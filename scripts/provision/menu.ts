/**
 * A venue's menu as a file a person fills in: reading it from a spreadsheet
 * (CSV) and checking it, with a sentence for everything that is wrong.
 *
 * The pack keeps the menu as JSON (restaurants/<id>/menu/<venue>.json, the
 * shape in restaurants/types-data.ts). Someone who does not write code fills
 * in the spreadsheet template beside this file instead; `menu-import` turns
 * it into that JSON. Either way the same check runs, before anything reaches
 * a database.
 *
 * Pure: no files, no database. It runs in Node and in the browser.
 */
import {
  ALLERGENS, DIETARY_TAGS, MEAL_ROLES, STATIONS,
  type MenuCategoryEntry, type MenuFile, type MenuItemEntry, type MenuSectionEntry,
} from '../../restaurants/types-data';
import { UUID } from './ids';

/** Where each dish of a menu read from a spreadsheet was: its row, for the sentences. */
export type RowOf = (entry: object) => number | undefined;

export interface MenuCount {
  categories: number;
  sections: number;
  items: number;
  /** Dishes with no Bosnian, no Arabic name yet (the translator fills them in). */
  withoutBosnian: number;
  withoutArabic: number;
  withoutPhoto: number;
  withoutCost: number;
}

/** What people write for an allergen, and what the app calls it. */
const ALLERGEN_HINTS: Record<string, string> = {
  egg: 'eggs', milk: 'dairy', lactose: 'dairy', nut: 'nuts', 'tree nuts': 'nuts', peanut: 'peanuts', soya: 'soy',
  sulfites: 'sulphites', sulphite: 'sulphites', sulfite: 'sulphites', wheat: 'gluten', crustaceans: 'shellfish',
  molluscs: 'shellfish', seafood: 'shellfish',
};

const blank = (value: unknown) => value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
const same = (value: string) => value.trim().toLocaleLowerCase();
const list = (values: readonly string[]) => values.join(', ');
/** The longest a featured dish's note may be (menu_items_featured_note_length). */
const FEATURED_NOTE_MAX = 80;

/**
 * Everything wrong with a menu, each as a sentence someone who does not write
 * code can act on. An empty list means it can be loaded.
 */
export function checkMenu(menu: MenuFile, rowOf: RowOf = () => undefined): string[] {
  const errors: string[] = [];
  if (!menu || !Array.isArray(menu.categories)) return ['The menu has no "categories" list.'];
  if (menu.categories.length === 0) return ['The menu is empty: it needs at least one course with one dish.'];

  const seenIds = new Map<string, string>();
  const seenDishes = new Map<string, string>();
  const seenRanks = new Map<number, string>();
  const seenCategories = new Set<string>();

  const takeId = (id: unknown, what: string) => {
    if (id === undefined) return;
    if (typeof id !== 'string' || !UUID.test(id)) { errors.push(`${what}: its id "${String(id)}" is not a lowercase UUID. Leave "id" out and one is made for it.`); return; }
    const first = seenIds.get(id);
    if (first) errors.push(`${what}: has the same id as ${first} (${id}). Every id is used once.`);
    else seenIds.set(id, what);
  };

  menu.categories.forEach((category: MenuCategoryEntry, c) => {
    const categoryName = blank(category?.name) ? '' : category.name.trim();
    const categoryWhat = categoryName ? `Course "${categoryName}"` : `Course ${c + 1}`;
    if (!categoryName) errors.push(`${categoryWhat}: it has no name.`);
    else if (seenCategories.has(same(categoryName))) errors.push(`${categoryWhat}: is on the menu twice. Put its sections under one course.`);
    seenCategories.add(same(categoryName));
    takeId(category?.id, categoryWhat);
    if (!Array.isArray(category?.sections) || category.sections.length === 0) { errors.push(`${categoryWhat}: it has no sections. A course needs at least one section with one dish.`); return; }

    const seenSections = new Set<string>();
    category.sections.forEach((section: MenuSectionEntry, s) => {
      const sectionName = blank(section?.name) ? '' : section.name.trim();
      const sectionWhat = sectionName ? `Section "${sectionName}" in "${categoryName}"` : `Section ${s + 1} in "${categoryName}"`;
      if (!sectionName) errors.push(`${sectionWhat}: it has no name.`);
      else if (seenSections.has(same(sectionName))) errors.push(`${sectionWhat}: is there twice. Put its dishes under one section.`);
      seenSections.add(same(sectionName));
      takeId(section?.id, sectionWhat);
      if (!Array.isArray(section?.items) || section.items.length === 0) { errors.push(`${sectionWhat}: it has no dishes.`); return; }

      section.items.forEach((item: MenuItemEntry, i) => {
        const row = rowOf(item);
        const name = blank(item?.name) ? '' : String(item.name).trim();
        const what = row !== undefined
          ? `Row ${row}${name ? ` (${name})` : ''}`
          : name ? `"${name}" (${categoryName} › ${sectionName})` : `Dish ${i + 1} in ${categoryName} › ${sectionName}`;
        const say = (sentence: string) => errors.push(`${what}: ${sentence}`);

        if (!name) say('the dish has no name.');
        else {
          const first = seenDishes.get(same(name));
          if (first) say(`this name is on the menu twice (first: ${first}). Two dishes cannot share a name: the kitchen ticket and the guest's search could not tell them apart.`);
          else seenDishes.set(same(name), what);
        }
        takeId(item?.id, what);

        if (blank(item?.price)) say('the price is missing.');
        else if (typeof item.price !== 'number' || !Number.isFinite(item.price)) say(`the price "${String(item.price)}" is not a number. Write it like 12.50, without the currency.`);
        else if (item.price < 0) say(`the price ${item.price} is below zero.`);
        else if (item.price >= 100000) say(`the price ${item.price} is too large to be a price in KM.`);

        if (!blank(item?.cost)) {
          if (typeof item.cost !== 'number' || !Number.isFinite(item.cost)) say(`the cost "${String(item.cost)}" is not a number. Write it like 4.20, or leave it empty.`);
          else if (item.cost < 0) say(`the cost ${item.cost} is below zero.`);
        }

        if (!blank(item?.station) && !(STATIONS as readonly string[]).includes(String(item.station))) {
          say(`"${String(item.station)}" is not a station. Use ${list(STATIONS)} (where the dish is made; its ticket prints there).`);
        }
        if (!blank(item?.meal_role)) {
          const role = String(item.meal_role);
          if (role === 'alcohol') say('the kind "alcohol" cannot be used: the database refuses alcoholic drinks on the menu (docs/new-restaurant-database.md, "What is fixed").');
          else if (!(MEAL_ROLES as readonly string[]).includes(role)) say(`"${role}" is not a kind of dish. Use ${list(MEAL_ROLES)}, or leave it empty.`);
        }

        const tags = (value: unknown, label: string, known: readonly string[], hints: Record<string, string> = {}) => {
          if (blank(value)) return;
          if (!Array.isArray(value)) { say(`${label} must be a list, like ["${known[0]}", "${known[1]}"].`); return; }
          const seen = new Set<string>();
          for (const tag of value) {
            const word = String(tag);
            if (!known.includes(word)) {
              const hint = hints[same(word)] ?? known.find((k) => k === same(word).replace(/[\s-]+/g, '_'));
              say(`"${word}" is not ${label === 'allergens' ? 'an allergen' : 'a dietary tag'} the app knows${hint ? ` (did you mean "${hint}"?)` : ''}. Use: ${list(known)}.`);
            } else if (seen.has(word)) say(`"${word}" is listed twice in ${label}.`);
            seen.add(word);
          }
        };
        tags(item?.allergens, 'allergens', ALLERGENS, ALLERGEN_HINTS);
        tags(item?.dietary_tags, 'dietary_tags', DIETARY_TAGS);

        if (!blank(item?.prep_minutes) && (typeof item.prep_minutes !== 'number' || !Number.isInteger(item.prep_minutes) || item.prep_minutes < 0 || item.prep_minutes > 240)) {
          say(`the preparation time "${String(item.prep_minutes)}" must be whole minutes from 0 to 240.`);
        }
        if (!blank(item?.image) && !/^(\/[^/]|https?:\/\/)/.test(String(item.image))) {
          say(`the photo "${String(item.image)}" must be a path on the site that starts with "/" or a full https:// address.`);
        }
        if (!blank(item?.available) && typeof item.available !== 'boolean') say(`"available" must be true or false, not "${String(item.available)}".`);

        if (!blank(item?.featured_rank)) {
          const rank = item.featured_rank as number;
          if (![1, 2, 3].includes(rank)) say(`the featured place "${String(rank)}" must be 1, 2 or 3.`);
          else if (seenRanks.has(rank)) say(`featured place ${rank} is already taken by ${seenRanks.get(rank)}. Each place has one dish.`);
          else seenRanks.set(rank, what);
        }
        for (const key of ['featured_note', 'featured_note_bs', 'featured_note_ar'] as const) {
          const note = item?.[key];
          if (typeof note === 'string' && note.length > FEATURED_NOTE_MAX) say(`${key} is ${note.length} characters long; the most is ${FEATURED_NOTE_MAX}.`);
        }
      });
    });
  });
  return errors;
}

export function countMenu(menu: MenuFile): MenuCount {
  const items = menu.categories.flatMap((c) => c.sections.flatMap((s) => s.items));
  return {
    categories: menu.categories.length,
    sections: menu.categories.reduce((n, c) => n + c.sections.length, 0),
    items: items.length,
    withoutBosnian: items.filter((i) => blank(i.name_bs)).length,
    withoutArabic: items.filter((i) => blank(i.name_ar)).length,
    withoutPhoto: items.filter((i) => blank(i.image)).length,
    withoutCost: items.filter((i) => blank(i.cost)).length,
  };
}

/** The spreadsheet's columns, in the template's order. Only `category`, `section`, `name` and `price` must be filled. */
export const CSV_COLUMNS = [
  'category', 'category_bs', 'category_ar', 'section', 'section_bs', 'section_ar',
  'name', 'name_bs', 'name_ar', 'description', 'description_bs', 'description_ar',
  'price', 'cost', 'station', 'meal_role', 'allergens', 'dietary_tags', 'image', 'prep_minutes', 'portion_note',
] as const;

/** Splits delimited text into rows of cells: quoted cells may hold the delimiter, line breaks and "" for a quote. */
function cells(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** "12,50", "12.50 KM", " 12 " as a number; what was typed when it is not one (the check then quotes it); undefined when empty. */
function amount(text: string): number | string | undefined {
  const cleaned = text.trim().replace(/\s*(km|bam)\s*$/i, '').trim();
  if (!cleaned) return undefined;
  const dotted = /^\d{1,3}(\.\d{3})*,\d+$/.test(cleaned) ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned.replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(dotted) ? Number(dotted) : text.trim();
}

const words = (text: string) => text.split(/[,;|]/).map((w) => w.trim().toLowerCase().replace(/[\s-]+/g, '_')).filter(Boolean);

export interface ReadMenu {
  menu: MenuFile;
  /** The spreadsheet row each dish came from (the header is row 1). */
  rowOf: RowOf;
  /** What stopped the file from being read at all; when there are any, `menu` is empty. */
  problems: string[];
}

/**
 * A menu from the spreadsheet template, saved as CSV: one row per dish, the
 * course and section repeated on each row or left empty to mean "the same as
 * the row above". Commas, semicolons or tabs between cells (a spreadsheet
 * set to Bosnian saves semicolons, and prices as 12,50): all are read.
 */
export function readMenuCsv(text: string): ReadMenu {
  const rows = new WeakMap<object, number>();
  const result: ReadMenu = { menu: { categories: [] }, rowOf: (entry) => rows.get(entry), problems: [] };
  // A spreadsheet's CSV often starts with a byte-order mark.
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const firstLine = body.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = [';', '\t', ','].map((d) => ({ d, n: firstLine.split(d).length })).sort((a, b) => b.n - a.n)[0].d;
  const table = cells(body, delimiter).filter((row) => row.some((cell) => cell.trim() !== ''));
  if (table.length === 0) { result.problems.push('The file is empty.'); return result; }

  const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  for (const needed of ['category', 'section', 'name', 'price']) {
    if (!header.includes(needed)) result.problems.push(`The first row must name the columns, and "${needed}" is not among them. Start from the template (scripts/provision/templates/menu.template.csv).`);
  }
  const unknown = header.filter((h) => h && !(CSV_COLUMNS as readonly string[]).includes(h));
  if (unknown.length) result.problems.push(`The first row has columns the template does not: ${unknown.join(', ')}. The columns are: ${CSV_COLUMNS.join(', ')}.`);
  if (result.problems.length) return result;

  let category: MenuCategoryEntry | null = null;
  let section: MenuSectionEntry | null = null;
  table.slice(1).forEach((row, index) => {
    const line = index + 2;
    const cell = (column: string) => (row[header.indexOf(column)] ?? '').trim();
    const text3 = (column: string) => cell(column) || null;

    const categoryName = cell('category');
    if (categoryName && (!category || same(category.name) !== same(categoryName))) {
      category = result.menu.categories.find((c) => same(c.name) === same(categoryName)) ?? null;
      if (!category) {
        category = { name: categoryName, name_bs: text3('category_bs'), name_ar: text3('category_ar'), sections: [] };
        result.menu.categories.push(category);
      }
      section = null;
    }
    const sectionName = cell('section');
    if (category && sectionName && (!section || same(section.name) !== same(sectionName))) {
      section = category.sections.find((s) => same(s.name) === same(sectionName)) ?? null;
      if (!section) {
        section = { name: sectionName, name_bs: text3('section_bs'), name_ar: text3('section_ar'), items: [] };
        category.sections.push(section);
      }
    }
    if (!category) { result.problems.push(`Row ${line}: no course yet. The first dish must name its "category".`); return; }
    if (!section) { result.problems.push(`Row ${line}: no section yet. The first dish of a course must name its "section".`); return; }

    const prep = cell('prep_minutes');
    const item: MenuItemEntry = {
      name: cell('name'),
      name_bs: text3('name_bs'), name_ar: text3('name_ar'),
      description: text3('description'), description_bs: text3('description_bs'), description_ar: text3('description_ar'),
      price: amount(cell('price')) as number,
      cost: (amount(cell('cost')) ?? null) as number | null,
      station: cell('station').toLowerCase() || null,
      meal_role: cell('meal_role').toLowerCase().replace(/[\s-]+/g, '_') || null,
      allergens: words(cell('allergens')),
      dietary_tags: words(cell('dietary_tags')),
      image: text3('image'),
      prep_minutes: prep === '' ? null : /^\d+$/.test(prep) ? Number(prep) : (prep as unknown as number),
      portion_note: text3('portion_note'),
    };
    rows.set(item, line);
    section.items.push(item);
  });
  if (result.problems.length) result.menu = { categories: [] };
  return result;
}
