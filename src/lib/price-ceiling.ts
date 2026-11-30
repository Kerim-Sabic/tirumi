/**
 * The highest price a manager may type for a dish, in the venue's own currency.
 *
 * It is a guard against a slipped zero (18 typed as 180 or 1800), not a rule of the
 * business, so it follows what a dish costs in that currency: about 1,000 in KM or
 * euros, and 100,000 in Serbian dinars, where a main course is 1,200 to 3,000 dinars
 * (a 1,000 cap there refused ordinary dishes). The database's own limit is far higher.
 */
import { CURRENCY } from './pack-locale';

const CEILING_BY_CODE: Record<string, number> = {
  BAM: 1_000,
  EUR: 1_000,
  RSD: 100_000,
};

/** The ceiling for a currency code, in whole units of that currency. */
export function priceCeilingFor(code: string | null | undefined): number {
  return CEILING_BY_CODE[(code ?? '').toUpperCase()] ?? 1_000;
}

/** The ceiling for this build's restaurant, in whole units of its currency. */
export const PRICE_CEILING = priceCeilingFor(CURRENCY.code);

/** The same, in minor units (1/100). */
export const PRICE_CEILING_MINOR = PRICE_CEILING * 100;

/** "1,000" / "100,000": how the ceiling reads in a sentence. */
export const priceCeilingText = (units: number = PRICE_CEILING): string =>
  units.toLocaleString('en-US');
