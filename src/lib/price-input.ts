import { CURRENCY } from './pack-locale';
import { PRICE_CEILING } from './price-ceiling';

const LABEL = CURRENCY.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ANYWHERE = new RegExp(LABEL, 'gi');
const AT_THE_END = new RegExp(`\\s*${LABEL}$`, 'i');

/** What was typed without the currency's label ("18 KM" → "18 "), for fields that take the bare number too. */
export const stripCurrencyLabel = (raw: string) => raw.replace(ANYWHERE, '');

/**
 * A typed price, as a manager types it on a phone: "18", "18.5", "18,50".
 *
 * Returns null for anything that should not reach the menu — empty, zero,
 * negative, or over the currency's ceiling (src/lib/price-ceiling.ts: one slipped zero turns
 * 18 into 180, two into 1800). Rounded to the fening.
 */
export const parsePrice = (raw: string): number | null => {
  const cleaned = raw.trim().replace(',', '.').replace(AT_THE_END, '');
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0 || value > PRICE_CEILING) return null;
  return Math.round(value * 100) / 100;
};
