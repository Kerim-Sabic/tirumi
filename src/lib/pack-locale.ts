/**
 * The pack's languages, money and clock (restaurants/<id>/locale.ts), for any
 * code: no React here, so stores, reports and the build's scripts can read it.
 * src/lib/i18n.ts re-exports what the screens need.
 */
import packLocale from '../../restaurants/active/locale';
import type { Language } from '../../restaurants/types-look';

/** The languages the guest can choose, in the switcher's order. */
export const LANGUAGES: readonly Language[] = packLocale.languages;
/** The language a guest whose phone speaks none of them sees first. */
export const DEFAULT_LANGUAGE: Language = packLocale.defaultLanguage;
/** What a price shows, and where: "12.50 KM", "€ 12.50". */
export const CURRENCY = packLocale.currency;
/** The restaurant's clock (IANA): its business day, its opening hours, its reports. */
export const TIME_ZONE = packLocale.timeZone;

const NBSP = String.fromCharCode(0xa0);

/** An amount already written ("12.50", "-3", "1.234,00") with the currency's label in its place, joined by a no-break space. */
export function withCurrency(amount: string, space: string = NBSP): string {
  return CURRENCY.position === 'before' ? `${CURRENCY.label}${space}${amount}` : `${amount}${space}${CURRENCY.label}`;
}
