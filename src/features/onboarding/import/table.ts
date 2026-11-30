/**
 * A grid of cells (a spreadsheet's sheet, a CSV) to dishes. Header names are recognised in Bosnian,
 * Croatian, Serbian and English the way a till's article list or an owner's own sheet writes them
 * ("Šifra, Naziv artikla, MPC, PDV, Grupa"), prices read with the money rules (decimal commas, KM/EUR),
 * a heading row with nothing else on it starts a section, and a sheet's own name is a hint when the
 * sheet has no category column. What cannot be read is kept as a row with low confidence and a note,
 * never dropped silently. Pure.
 */
import { parseMoney } from './money';
import {
  blankRow, normName, ALLERGENS, DIETARY_TAGS, type Allergen, type DietaryTag, type ImportRow, type ParsedMenu, type SourceKind,
} from './model';
import { courseWord, guessCategory, guessLanguage } from './guess';
import { buildRow, localiseCourses } from './build';

type Field = 'name' | 'price' | 'category' | 'section' | 'description' | 'code' | 'vat' | 'unit' | 'station' | 'allergens' | 'diet' | 'active' | 'cost' | 'name_en' | 'price_alt';

/** Header words by field, accent-folded and lower case. A header matches when it equals one, or starts with one followed by a space. */
const HEADERS: Record<Field, string[]> = {
  name: ['naziv', 'naziv artikla', 'naziv artikla/usluge', 'naziv proizvoda', 'naziv jela', 'artikal', 'artikl', 'artikli', 'proizvod', 'jelo', 'stavka', 'ime', 'naziv stavke', 'name', 'item', 'item name', 'dish', 'product', 'article', 'title', 'menu item', 'opis artikla', 'naziv robe', 'roba'],
  price: ['cijena', 'cena', 'mpc', 'mp cijena', 'maloprodajna cijena', 'prodajna cijena', 'pc', 'cijena sa pdv', 'cijena sa pdv-om', 'cijena s pdv', 'cijena s pdv-om', 'cijena km', 'cijena (km)', 'cijena bam', 'cijena eur', 'cijena (eur)', 'cijena u km', 'cijena u eur', 'iznos', 'price', 'unit price', 'sale price', 'retail price', 'amount', 'cena sa pdv', 'cena din', 'cena rsd', 'mpc sa pdv', 'mpc sa pdv-om', 'jedinicna cijena', 'jed cijena', 'jed. cijena', 'cijena (kn)', 'cijena kn'],
  price_alt: ['vpc', 'vp cijena', 'veleprodajna cijena', 'cijena bez pdv', 'cijena bez pdv-a', 'cijena bez poreza', 'net price', 'nabavna cijena', 'nc', 'nabavna'],
  category: ['kategorija', 'grupa', 'grupa artikala', 'grupa artikla', 'vrsta', 'vrsta artikla', 'category', 'group', 'item group', 'odjel', 'odjeljenje', 'porodica', 'tip', 'meni', 'menu', 'main category', 'glavna grupa', 'glavna kategorija', 'kategorija artikla', 'tip artikla'],
  section: ['podgrupa', 'podkategorija', 'subcategory', 'subgroup', 'sekcija', 'section', 'podgrupa artikala', 'potkategorija', 'sub group', 'podvrsta'],
  description: ['opis', 'description', 'sastojci', 'sadrzaj', 'ingredients', 'detalji', 'details', 'opis jela', 'dodatni opis', 'napomena', 'note', 'notes'],
  code: ['sifra', 'sifra artikla', 'kod', 'code', 'plu', 'barkod', 'bar kod', 'bar-kod', 'ean', 'artikal id', 'id', 'sku', 'rb', 'r.b.', 'redni broj', 'br', 'br.', 'sifra proizvoda', 'item code'],
  vat: ['pdv', 'porez', 'tarifa', 'pdv grupa', 'poreska grupa', 'porezna grupa', 'porezna stopa', 'poreska stopa', 'stopa', 'stopa pdv', 'stopa pdv-a', 'vat', 'tax', 'vat rate', 'tax rate', 'tarifa pdv', 'pdv %', 'pdv (%)', 'oznaka poreza'],
  unit: ['jm', 'j.m.', 'j.m', 'jedinica mjere', 'jedinica mere', 'jedinica', 'mjera', 'mera', 'unit', 'uom', 'kolicina', 'volumen', 'volume', 'gramaza', 'tezina'],
  station: ['stanica', 'station', 'priprema', 'mjesto pripreme', 'mesto pripreme', 'printer', 'stampac', 'kuhinja/sank', 'sank/kuhinja'],
  allergens: ['alergeni', 'alergen', 'allergens', 'allergen', 'alergije'],
  diet: ['dijeta', 'diet', 'dietary', 'dijetalni', 'vegan/vegetarijansko', 'oznake', 'tags', 'labels'],
  active: ['aktivan', 'aktivna', 'aktivno', 'active', 'dostupan', 'dostupno', 'available', 'status', 'u upotrebi', 'prikazi', 'prikaz', 'enabled', 'vidljivo', 'visible', 'prodaje se'],
  cost: ['nabavna vrijednost', 'cost', 'food cost', 'cijena kostanja', 'kalkulativna cijena'],
  name_en: ['name en', 'english name', 'naziv en', 'naziv engleski', 'engleski naziv', 'name (en)', 'naziv (en)', 'en'],
};

const norm = (s: string): string => normName(s).replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();

function fieldOf(header: string): Field | null {
  const h = norm(header);
  if (!h) return null;
  // The longest match wins ("cijena bez pdv" is price_alt, not price).
  let best: { field: Field; len: number } | null = null;
  for (const field of Object.keys(HEADERS) as Field[]) {
    for (const word of HEADERS[field]) {
      const w = norm(word);
      if (h === w || h.startsWith(`${w} `) || h.endsWith(` ${w}`)) {
        if (!best || w.length > best.len) best = { field, len: w.length };
      }
    }
  }
  return best?.field ?? null;
}

interface Mapping {
  headerRow: number;
  cols: Partial<Record<Field, number>>;
  /** The header's own words, for notes. */
  headers: string[];
}

/** The header row: the one within the first rows that names the most known fields, including a name and a price. */
function findHeader(rows: string[][]): Mapping | null {
  let best: Mapping | null = null;
  let bestScore = 0;
  const limit = Math.min(rows.length, 20);
  for (let r = 0; r < limit; r += 1) {
    const cols: Partial<Record<Field, number>> = {};
    rows[r].forEach((cell, c) => {
      const f = fieldOf(cell);
      if (f && cols[f] === undefined) cols[f] = c;
    });
    const hasPrice = cols.price !== undefined || cols.price_alt !== undefined;
    if (cols.name === undefined || !hasPrice) continue;
    const score = Object.keys(cols).length;
    if (score > bestScore) { bestScore = score; best = { headerRow: r, cols, headers: rows[r] }; }
  }
  return best;
}

const FALSE_WORDS = new Set(['ne', 'no', 'n', 'false', '0', 'neaktivan', 'neaktivno', 'nije aktivan', 'inactive', 'disabled', 'skriven', 'hidden', 'ugasen', 'iskljucen', 'nema']);

const ALLERGEN_WORDS: Record<string, Allergen> = {
  gluten: 'gluten', glutena: 'gluten', gluten_free: 'gluten', psenica: 'gluten', 'žito': 'gluten',
  dairy: 'dairy', mlijeko: 'dairy', mleko: 'dairy', mlijecni: 'dairy', laktoza: 'dairy', lactose: 'dairy', milk: 'dairy',
  eggs: 'eggs', egg: 'eggs', jaja: 'eggs', jaje: 'eggs',
  fish: 'fish', riba: 'fish', ribe: 'fish',
  shellfish: 'shellfish', skoljke: 'shellfish', rakovi: 'shellfish', crustaceans: 'shellfish', mollusc: 'shellfish', molluscs: 'shellfish',
  nuts: 'nuts', orasasti: 'nuts', orasi: 'nuts', 'orašasti plodovi': 'nuts',
  peanuts: 'peanuts', kikiriki: 'peanuts', peanut: 'peanuts',
  soy: 'soy', soja: 'soy', soya: 'soy',
  sesame: 'sesame', susam: 'sesame',
  celery: 'celery', celer: 'celery', 'ceylon': 'celery',
  mustard: 'mustard', senf: 'mustard', slacica: 'mustard',
  sulphites: 'sulphites', sulfiti: 'sulphites', sulphite: 'sulphites', sulfites: 'sulphites',
};
const DIET_WORDS: Record<string, DietaryTag> = {
  vegetarian: 'vegetarian', vegetarijansko: 'vegetarian', vegetarijanski: 'vegetarian', vege: 'vegetarian', veg: 'vegetarian', posno: 'vegetarian',
  vegan: 'vegan', veganski: 'vegan', veganska: 'vegan', veganski_: 'vegan',
  spicy: 'spicy', ljuto: 'spicy', ljuta: 'spicy', ljuti: 'spicy', pikantno: 'spicy',
  gluten_free: 'gluten_free', 'bez glutena': 'gluten_free', glutenfree: 'gluten_free', 'gluten free': 'gluten_free',
  dairy_free: 'dairy_free', 'bez laktoze': 'dairy_free', 'bez mlijeka': 'dairy_free', 'dairy free': 'dairy_free',
  contains_nuts: 'contains_nuts',
};

const tokens = (s: string): string[] => s.split(/[,;/|]+/).map((t) => normName(t)).filter(Boolean);

/** Allergens a source column names in so many words. */
export function allergensFromText(text: string): Allergen[] {
  const out = new Set<Allergen>();
  for (const t of tokens(text)) {
    const a = ALLERGEN_WORDS[t] ?? ((ALLERGENS as readonly string[]).includes(t) ? (t as Allergen) : undefined);
    if (a) out.add(a);
  }
  return [...out];
}

export function dietFromText(text: string): DietaryTag[] {
  const out = new Set<DietaryTag>();
  const folded = normName(text);
  for (const [word, tag] of Object.entries(DIET_WORDS)) {
    if (folded === word || tokens(text).includes(word) || (word.includes(' ') && folded.includes(word))) out.add(tag);
  }
  for (const t of tokens(text)) if ((DIETARY_TAGS as readonly string[]).includes(t)) out.add(t as DietaryTag);
  return [...out];
}

const stationFromText = (s: string): 'kitchen' | 'bar' | null => {
  const t = normName(s);
  if (/\b(bar|sank|sank|pice|drink)/.test(t)) return 'bar';
  if (/\b(kuhinja|kitchen|hrana|food)/.test(t)) return 'kitchen';
  return null;
};

export interface TableOptions {
  kind: SourceKind;
  /** The sheet's name, as a hint for the course when the sheet has no category column. */
  sheetName?: string;
  /** A currency to assume when a price says none (from the venue's settings). */
  currency?: string;
}

interface Section { name: string; category: string }

/** Reads one grid. Returns null when it does not look like a menu at all. */
export function parseTable(grid: string[][], options: TableOptions): ParsedMenu | null {
  const rows = grid.map((r) => r.map((c) => (c ?? '').trim()));
  const mapping = findHeader(rows) ?? inferColumns(rows);
  if (!mapping) return null;
  const { cols, headerRow } = mapping;
  const notes: string[] = [];
  const out: ImportRow[] = [];
  const currencies = new Set<string>();
  const cell = (row: string[], f: Field): string => (cols[f] === undefined ? '' : (row[cols[f] as number] ?? ''));

  const priceField: Field = cols.price !== undefined ? 'price' : 'price_alt';
  if (priceField === 'price_alt') notes.push('Only a price without VAT was found (VPC / wholesale). Check the prices: guests are charged the price shown here.');
  const nameOnlyHeading = cols.category === undefined; // a heading row is only meaningful when the file has no category column
  const sheetHint = options.sheetName ? courseWord(options.sheetName) : null;
  let section: Section | null = null;
  let skippedBlank = 0;
  let inactive = 0;

  for (let r = headerRow + 1; r < rows.length; r += 1) {
    const row = rows[r];
    const name = cell(row, 'name');
    const priceText = cell(row, priceField);
    if (!name && !priceText) { skippedBlank += 1; continue; }
    // A line with a name and nothing else is a heading for what follows.
    const others = row.filter((c, i) => c && i !== cols.name && i !== cols.code);
    if (name && !priceText && others.length === 0 && nameOnlyHeading) {
      section = { name, category: courseWord(name) ?? guessCategory(name) };
      continue;
    }
    if (!name) { out.push(blankRow({ name: '', price_minor: null, confidence: 0.2, note: 'There is a price but no name.', source: { row: r + 1, sheet: options.sheetName } })); continue; }

    const money = parseMoney(priceText);
    if (money.currency) currencies.add(money.currency);
    const groupText = cell(row, 'category');
    const sectionText = cell(row, 'section');
    let category = '';
    let sec = '';
    if (groupText && sectionText) { category = groupText; sec = sectionText; }
    else if (groupText) {
      const cw = courseWord(groupText);
      if (cw) { category = cw; sec = sheetHint && options.sheetName && !courseWord(options.sheetName) ? options.sheetName : groupText; }
      else { category = sheetHint ?? guessCategory(groupText); sec = groupText; }
    } else if (sectionText) { sec = sectionText; category = sheetHint ?? guessCategory(sectionText); }
    else if (section) { sec = section.name; category = section.category; }
    else if (options.sheetName && !/^(sheet|list|tabela|table)\s*\d*$/i.test(options.sheetName.trim())) {
      sec = options.sheetName.trim(); category = sheetHint ?? guessCategory(options.sheetName);
    }

    // What the source says in so many words is kept as said; everything else is only suggested.
    const allergenText = cell(row, 'allergens');
    const dietText = cell(row, 'diet');
    const stationText = cell(row, 'station');
    const built = buildRow({
      category, section: sec, name, description: cell(row, 'description'), price: priceText,
      source: { row: r + 1, sheet: options.sheetName },
      allergens: allergenText ? allergensFromText(allergenText) : [],
      dietary_tags: dietText ? dietFromText(dietText) : [],
      station: stationText ? stationFromText(stationText) : null,
    });
    const activeText = cell(row, 'active');
    if (activeText && FALSE_WORDS.has(normName(activeText))) {
      built.include = false;
      built.confidence = Math.min(built.confidence, 0.8);
      built.note = [built.note, 'Marked not active in your file: left out.'].filter(Boolean).join(' ');
      inactive += 1;
    }
    out.push(built);
  }

  if (!out.length) return null;
  if (inactive) notes.push(`${inactive} item${inactive === 1 ? ' is' : 's are'} marked as not active in the file and left out. Tick them to bring them in.`);
  if (cols.vat !== undefined) notes.push('The VAT column was not imported: the restaurant’s VAT is set in Settings.');
  if (cols.code !== undefined || cols.unit !== undefined) notes.push('Codes and units of measure were not imported: they are not part of the menu.');
  if (skippedBlank > 0 && skippedBlank > out.length) notes.push('Many empty rows were skipped.');
  const language = guessLanguage(out.map((x) => `${x.name} ${x.section}`));
  localiseCourses(out, language);
  return {
    kind: options.kind, rows: out, notes,
    currency: currencies.size === 1 ? [...currencies][0] : undefined,
    language,
  };
}

/**
 * No header names a column: find the column that holds prices (most cells read as a price) and the
 * text column next to it. Only when it is plain: two or three columns, a price in most rows.
 */
function inferColumns(rows: string[][]): Mapping | null {
  const body = rows.filter((r) => r.some((c) => c !== '')).slice(0, 60);
  if (body.length < 3) return null;
  const width = Math.max(...body.map((r) => r.length));
  const priceShare: number[] = [];
  const textShare: number[] = [];
  for (let c = 0; c < width; c += 1) {
    let price = 0;
    let text = 0;
    for (const r of body) {
      const v = r[c] ?? '';
      if (!v) continue;
      if (parseMoney(v).ok && /\d/.test(v)) price += 1;
      else if (/[a-zčćšžđ]{2,}/i.test(v)) text += 1;
    }
    priceShare.push(price / body.length);
    textShare.push(text / body.length);
  }
  const priceCol = priceShare.indexOf(Math.max(...priceShare));
  if (priceShare[priceCol] < 0.5) return null;
  let nameCol = -1;
  let bestText = 0;
  textShare.forEach((t, c) => { if (c !== priceCol && t > bestText) { bestText = t; nameCol = c; } });
  if (nameCol < 0 || bestText < 0.5) return null;
  // The first row is data when it has a price; otherwise it is a header we did not recognise.
  const first = body[0];
  const headerRow = parseMoney(first[priceCol] ?? '').ok && /\d/.test(first[priceCol] ?? '') ? -1 : 0;
  return { headerRow, cols: { name: nameCol, price: priceCol }, headers: first };
}
