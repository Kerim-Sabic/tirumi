/**
 * Prices as people write them in a till's article list, a menu file or on a printed menu:
 * "8,50", "8.50 KM", "KM 8,5", "1.234,50", "8,-", "8.-", "8 BAM", "€ 4,20", 7.5 (a spreadsheet's number).
 * The result is whole minor units (850), never a float: 8.5 * 100 is fine but 18.55 * 100 is
 * 1855.0000000000002.
 *
 * What cannot be read with confidence is said so (`ok: false`, `reason`) instead of guessed: the
 * review shows it to the owner. Pure: no React, no network.
 */
import { PRICE_CEILING_MINOR } from '@/lib/price-ceiling';

export type MoneyProblem = 'empty' | 'not_a_price' | 'unclear' | 'negative';

export interface Money {
  /** Minor units, or null when the text is not a price. */
  minor: number | null;
  ok: boolean;
  reason?: MoneyProblem;
  /** A currency word or sign found with the number ("KM", "EUR", "RSD"), upper case. */
  currency?: string;
}

const CURRENCY = /(?:\bkm\b|\bbam\b|\beur\b|€|\bkn\b|\brsd\b|\bdin(?:ara)?\b|\bk\.m\.?)/gi;

const bad = (reason: MoneyProblem, currency?: string): Money => ({ minor: null, ok: false, reason, ...(currency ? { currency } : {}) });

/** The most a price may be in the importer: the currency's ceiling (src/lib/price-ceiling.ts), the menu editor's own. */
export const PRICE_MAX_MINOR = PRICE_CEILING_MINOR;

/**
 * @param raw what was in the cell or on the line
 * @param options.thousandsDot treat "1.200" as one thousand two hundred (a currency without minor units,
 *   such as the Serbian dinar); by default a dot followed by exactly three digits is "unclear" because
 *   a coffee does not cost 8500 KM and nobody writes three decimals.
 */
export function parseMoney(raw: string | number | null | undefined, options: { thousandsDot?: boolean } = {}): Money {
  if (raw === null || raw === undefined) return bad('empty');
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return bad('not_a_price');
    if (raw < 0) return bad('negative');
    return { minor: Math.round(raw * 100), ok: true };
  }
  let text = raw.replace(/\u00A0/g, ' ').trim();
  if (text === '') return bad('empty');

  const symbols = [...text.matchAll(CURRENCY)].map((m) => m[0].toUpperCase().replace(/\./g, ''));
  const currency = symbols[0];
  text = text.replace(CURRENCY, ' ').replace(/\s+/g, ' ').trim();
  // "8,-" "8.-" "8-" : whole units written the old way.
  const whole = /^(\d+)\s*[,.]?\s*[-–—]+$/.exec(text);
  if (whole) return { minor: Number(whole[1]) * 100, ok: true, ...(currency ? { currency } : {}) };

  if (/^-/.test(text)) return bad('negative', currency);
  // Spaces inside a number ("1 234,50") are thousands.
  const compact = /^\d{1,3}(?: \d{3})+(?:[.,]\d+)?$/.test(text) ? text.replace(/ /g, '') : text;
  if (!/^\d[\d.,]*$/.test(compact)) return bad('not_a_price', currency);

  const lastDot = compact.lastIndexOf('.');
  const lastComma = compact.lastIndexOf(',');
  let integer: string;
  let fraction = '';
  if (lastDot >= 0 && lastComma >= 0) {
    // Both: the last one is the decimal mark, the other groups thousands.
    const decimalAt = Math.max(lastDot, lastComma);
    integer = compact.slice(0, decimalAt).replace(/[.,]/g, '');
    fraction = compact.slice(decimalAt + 1);
  } else if (lastDot >= 0 || lastComma >= 0) {
    const mark = lastDot >= 0 ? '.' : ',';
    const parts = compact.split(mark);
    const last = parts[parts.length - 1];
    if (parts.length > 2) {
      // "1.234.567": groups only.
      if (parts.slice(1).some((p) => p.length !== 3)) return bad('not_a_price', currency);
      integer = parts.join('');
    } else if (last.length === 3 && parts[0].length >= 1 && parts[0].length <= 3) {
      // "8.500": thousands or three decimals? Only a currency without minor units reads it as thousands.
      if (!options.thousandsDot && currency !== 'RSD' && currency !== 'DIN' && currency !== 'DINARA') return bad('unclear', currency);
      integer = parts.join('');
    } else {
      integer = parts[0];
      fraction = last;
    }
  } else {
    integer = compact;
  }
  if (integer === '') integer = '0';
  if (fraction.length > 2) {
    // "8,500" read as decimals: only when the extra digits are zeros ("8,500" = 8.50).
    if (/^0+$/.test(fraction.slice(2))) fraction = fraction.slice(0, 2);
    else return bad('unclear', currency);
  }
  const minor = Number(integer) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(minor)) return bad('not_a_price', currency);
  return { minor, ok: true, ...(currency ? { currency } : {}) };
}

/** 850 -> "8.50". */
export const minorToText = (minor: number | null | undefined): string =>
  minor === null || minor === undefined ? '' : `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;

/** A numeric price column from the database (8.5, "8.50", null) to minor units. */
export const priceToMinor = (price: number | string | null | undefined): number | null => {
  if (price === null || price === undefined || price === '') return null;
  const n = Number(price);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
