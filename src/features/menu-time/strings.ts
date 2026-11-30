/**
 * Workstream D's guest and website words, in the three languages a pack
 * speaks. Kept here, not in src/lib/i18n.ts (another workstream's file), as
 * a small typed dictionary: a missing translation is a type error.
 *
 * Bosnian is standard Bosnian (ijekavian: "ponedjeljak", "srijeda",
 * "nedjelja"). Times are the restaurant's wall clock, "HH:MM", in Latin
 * digits in every language, as the rest of the menu writes them.
 */
import { useCallback } from 'react';
import { useLanguageStore, type Locale } from '@/lib/i18n';
import type { Weekday } from './model';

type Entry = Record<Locale, string>;

export const MENU_TIME_STRINGS = {
  /** A dish held off by its dayparts, back later today. */
  from_today: { en: 'Available from {time}', bs: 'Dostupno od {time}', ar: 'متاح من {time}' },
  from_tomorrow: { en: 'Tomorrow from {time}', bs: 'Sutra od {time}', ar: 'غدًا من {time}' },
  /** {day} is a weekday name from WEEKDAY_NAMES. */
  from_weekday: { en: '{day} from {time}', bs: '{day} od {time}', ar: 'يوم {day} من {time}' },
  /** Held off by its dayparts with no next start (a daypart with no day). */
  not_served_now: { en: 'Not served now', bs: 'Trenutno se ne služi', ar: 'غير متاح الآن' },
  /** After the existing "Sold out": switched off until a time today. */
  back_at: { en: 'back at {time}', bs: 'ponovo od {time}', ar: 'يعود الساعة {time}' },
  back_tomorrow: { en: 'back tomorrow', bs: 'ponovo sutra', ar: 'يعود غدًا' },
  /** A counted dish at or under its low mark. */
  only_left: { en: 'Only {n} left', bs: 'Još samo {n}', ar: 'بقي {n} فقط' },
  /** The daily menu's heading when the restaurant gave it no title in this language. */
  daily_menu: { en: 'Daily menu', bs: 'Dnevni meni', ar: 'قائمة اليوم' },
  /** Above the daily menu: it is today's. */
  today: { en: 'Today', bs: 'Danas', ar: 'اليوم' },
  /** The website's daily menu block: the way into the full menu. */
  open_menu: { en: 'See the whole menu', bs: 'Pogledajte cijeli meni', ar: 'اطّلع على القائمة كاملة' },
  /** The website's line under the dishes. */
  served_today: { en: 'Served today, while it lasts.', bs: 'Služi se danas, dok ima.', ar: 'يُقدَّم اليوم حتى نفاد الكمية.' },
} satisfies Record<string, Entry>;

export type MenuTimeKey = keyof typeof MENU_TIME_STRINGS;

/** ISO weekday (1 = Monday) as each language names it, capitalised to start a label. */
export const WEEKDAY_NAMES: Record<Locale, Record<Weekday, string>> = {
  en: { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday' },
  bs: { 1: 'Ponedjeljak', 2: 'Utorak', 3: 'Srijeda', 4: 'Četvrtak', 5: 'Petak', 6: 'Subota', 7: 'Nedjelja' },
  ar: { 1: 'الاثنين', 2: 'الثلاثاء', 3: 'الأربعاء', 4: 'الخميس', 5: 'الجمعة', 6: 'السبت', 7: 'الأحد' },
};

/** The word in `locale`, with `{name}` filled in; English when a locale is unknown. */
export function mt(key: MenuTimeKey, locale: Locale, vars?: Record<string, string | number>): string {
  const text = MENU_TIME_STRINGS[key][locale] ?? MENU_TIME_STRINGS[key].en;
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

/** mt() in the guest's current language, re-rendering when it changes. */
export function useMenuTimeT() {
  const locale = useLanguageStore((s) => s.locale);
  return useCallback((key: MenuTimeKey, vars?: Record<string, string | number>) => mt(key, locale, vars), [locale]);
}
