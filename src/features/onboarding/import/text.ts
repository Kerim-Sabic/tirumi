/**
 * A menu as text lines (pasted, or from a PDF's text layer) to dishes.
 *
 *   PIZZA                         a heading: the dishes below it are in that section
 *   Margherita ........ 8,50 KM   a dish with its price (dot leaders, dashes, tabs, "KM"/"€")
 *   paradajz, sir, bosiljak       a line with no price under a dish is its description
 *   Capricciosa 10,00 Funghi 9,50 two dishes on one line (a menu printed in two columns)
 *   Pivo 0,5l\n3,00               a price alone on the next line belongs to the line above
 *
 * It is a reader of printed menus, so it is careful rather than clever: a line it cannot place is
 * counted and shown to the owner, never turned into a dish by guessing. Pure.
 */
import { buildRow, localiseCourses } from './build';
import { courseWord, guessCategory, guessLanguage } from './guess';
import { type ImportRow, type ParsedMenu, type SourceKind } from './model';
import { parseMoney } from './money';

export interface TextLine {
  text: string;
  page?: number;
  /** The line's place in the source, 1-based. */
  line?: number;
}

const CURRENCY = '(?:KM|BAM|EUR|€|RSD|HRK|KN)';
const LEADER = '[\\s.\\-–—:·…_]';
/** A price: 8, 8.5, 8,50, 1.250,00, 8,- , 8.-, with or without a currency in front or behind. */
const AMOUNT = '\\d{1,4}(?:[.,]\\d{1,2})?(?:\\s*[.,]\\s*[-–—]+)?|\\d{1,4}\\s*[-–—]+';
const PRICE_TOKEN = new RegExp(`(?:${CURRENCY}\\s*)?(?:${AMOUNT})(?:\\s*${CURRENCY}\\b)?`, 'gi');
const PRICE_AT_END = new RegExp(`(^|${LEADER}+)((?:${CURRENCY}\\s*)?(?:${AMOUNT})(?:\\s*${CURRENCY})?)\\s*$`, 'i');

interface Split { name: string; price: string; sureOfPrice: boolean }

/** The dish and the price at the end of a line; null when the line does not end in a price. */
export function splitPrice(line: string): Split | null {
  const text = line.trim();
  const m = PRICE_AT_END.exec(text);
  if (!m) return null;
  const price = m[2].replace(/\s+/g, ' ').trim();
  const name = text.slice(0, m.index).replace(new RegExp(`${LEADER}+$`), '').replace(/\s+/g, ' ').trim();
  const hasCurrency = new RegExp(CURRENCY, 'i').test(price);
  const hasDecimal = /\d[.,]\d{1,2}(?!\d)/.test(price) || /[.,]\s*[-–—]|\d\s*[-–—]/.test(price);
  // A bare whole number ("Pizza 32") is a price only when something clearly separates it: a tab, two spaces, dots or a dash.
  const separated = m[1].length >= 2 || /\t/.test(m[1]);
  if (!hasCurrency && !hasDecimal && !separated) return null;
  return { name, price, sureOfPrice: hasCurrency || hasDecimal };
}

const isPriceOnly = (line: string): boolean => {
  const t = line.replace(/\s+/g, ' ').trim();
  return new RegExp(`^(?:${CURRENCY}\\s*)?(?:${AMOUNT})(?:\\s*${CURRENCY})?$`, 'i').test(t) && parseMoney(t).ok;
};

/** Splits "Margherita 8,50 Capricciosa 10,00" into two dish lines; leaves "Pizza 8,50 / 10,50 / 12,00" whole. */
function splitMany(line: string): string[] {
  // Only a number that is plainly a price (a decimal, a currency, "8,-") can end a dish in the middle of a line.
  const sure = (t: string) => new RegExp(CURRENCY, 'i').test(t) || /\d[.,]\d{1,2}(?!\d)/.test(t) || /[.,]\s*[-–—]|\d\s*[-–—]/.test(t);
  const all = [...line.matchAll(PRICE_TOKEN)].filter((m) => parseMoney(m[0]).ok);
  const tokens = all.filter((m, i) => sure(m[0]) || i === all.length - 1);
  if (tokens.length < 2) return [line];
  const parts: string[] = [];
  let from = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const end = (tokens[i].index ?? 0) + tokens[i][0].length;
    const between = i + 1 < tokens.length ? line.slice(end, tokens[i + 1].index) : '';
    const letters = (between.match(/[A-Za-zČĆŠŽĐčćšžđ]/g) ?? []).length;
    if (i + 1 === tokens.length || letters >= 3) {
      parts.push(line.slice(from, end).trim());
      from = end;
    }
  }
  const tail = line.slice(from).trim();
  if (tail) parts.push(tail);
  return parts.filter(Boolean);
}

const SENTENCE_END = /[.,;:!?]$/;

/** "PIZZE" to "Pizze": a printed heading in capitals is not shouted in the app. */
function sentenceCase(heading: string): string {
  const letters = heading.replace(/[^A-Za-zČĆŠŽĐčćšžđ]/g, '');
  if (letters.length < 2 || letters !== letters.toUpperCase()) return heading;
  const lower = heading.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function isHeading(line: string, nextPriced: boolean): boolean {
  const t = line.trim();
  if (!t || t.length > 48 || SENTENCE_END.test(t)) return false;
  if (/\d{2,}/.test(t) || t.includes(',')) return false;
  const words = t.split(/\s+/).length;
  if (words > 5) return false;
  const letters = t.replace(/[^A-Za-zČĆŠŽĐčćšžđ]/g, '');
  const upper = letters.length >= 3 && letters === letters.toUpperCase();
  return upper || nextPriced;
}

export interface TextOptions {
  kind: SourceKind;
}

/** Reads text lines into dishes; null when no dish could be found. */
export function parseTextLines(input: readonly TextLine[], options: TextOptions): ParsedMenu | null {
  const lines: TextLine[] = [];
  for (const l of input) {
    const t = l.text.replace(/[\u00A0\t]+/g, (m) => (m.includes('\t') ? '\t' : ' ')).trim();
    if (t) lines.push({ ...l, text: t });
  }
  const split: TextLine[] = [];
  for (const l of lines) for (const part of splitMany(l.text)) split.push({ ...l, text: part });
  // A dish whose price is alone on the next line (a printed column): join them.
  const expanded: TextLine[] = [];
  for (let i = 0; i < split.length; i += 1) {
    const here = split[i];
    const next = split[i + 1];
    if (next && isPriceOnly(next.text) && !isPriceOnly(here.text) && splitPrice(here.text) === null && here.text.length <= 80 && !SENTENCE_END.test(here.text)) {
      expanded.push({ ...here, text: `${here.text}  ${next.text}` });
      i += 1;
    } else expanded.push(here);
  }

  const rows: ImportRow[] = [];
  const notes: string[] = [];
  let category = '';
  let section = '';
  let lastDish: ImportRow | null = null;
  let sinceDish = 99;
  let skipped = 0;
  let headings = 0;

  const priced = (i: number): boolean => i < expanded.length && splitPrice(expanded[i].text) !== null;
  const currencies = new Set<string>();

  for (let i = 0; i < expanded.length; i += 1) {
    const { text, page, line } = expanded[i];
    const source = { line: line ?? i + 1, ...(page ? { page } : {}) };
    const found = splitPrice(text);
    if (found && found.name) {
      const money = parseMoney(found.price);
      if (money.currency) currencies.add(money.currency);
      const row = buildRow({
        category, section, name: found.name, price: found.price, source, ceiling: found.sureOfPrice ? 0.85 : 0.65,
        readerNote: found.sureOfPrice ? undefined : 'Read from text: check the price.',
      });
      rows.push(row);
      lastDish = row;
      sinceDish = 0;
      continue;
    }
    if (isPriceOnly(text)) { skipped += 1; sinceDish += 1; continue; }

    // No price on this line.
    const cw = courseWord(text);
    if (cw) { category = cw; section = ''; headings += 1; lastDish = null; continue; }
    const looksLikeDescription = /^[a-zčćšžđ(]/.test(text) || text.includes(',');
    if (lastDish && sinceDish <= 2 && looksLikeDescription) {
      lastDish.description = `${lastDish.description ? `${lastDish.description} ` : ''}${text}`.slice(0, 300);
      sinceDish += 1;
      continue;
    }
    if (isHeading(text, priced(i + 1))) {
      section = sentenceCase(text.replace(/[:\s]+$/, ''));
      if (!category || courseWord(section) === null) category = category || guessCategory(section);
      headings += 1;
      lastDish = null;
      continue;
    }
    // A capitalised line straight under a dish, with several words and no digits, is its description too
    // ("Pileća prsa sa povrćem i krompirom"); opening hours and phone numbers have digits and are not.
    if (lastDish && sinceDish === 0 && text.split(/\s+/).length >= 3 && !/\d/.test(text)) {
      lastDish.description = `${lastDish.description ? `${lastDish.description} ` : ''}${text}`.slice(0, 300);
      sinceDish += 1;
      continue;
    }
    skipped += 1;
    sinceDish += 1;
  }

  const dishes = rows.filter((r) => r.name);
  if (dishes.length === 0) return null;
  const language = guessLanguage(dishes.map((r) => `${r.name} ${r.section} ${r.description}`));
  // A dish that was filed under a heading found only after it has no section: give it the category's.
  for (const r of rows) {
    if (!r.section && r.category) r.section = r.category;
    if (!r.category && r.section) r.category = guessCategory(r.section);
  }
  localiseCourses(rows, language);
  if (skipped > 0) notes.push(`${skipped} line${skipped === 1 ? ' was' : 's were'} not a dish or a description and ${skipped === 1 ? 'was' : 'were'} left out (opening hours, addresses, text without a price).`);
  if (headings === 0) notes.push('No section headings were found: dishes are grouped as Food or Drinks. Move them in the review.');
  return { kind: options.kind, rows, notes, currency: currencies.size === 1 ? [...currencies][0] : undefined, language };
}

/** A pasted block of text. */
export function parseText(text: string, options: TextOptions = { kind: 'text' }): ParsedMenu | null {
  return parseTextLines(text.split(/\r\n|\n|\r/).map((t, i) => ({ text: t, line: i + 1 })), options);
}
