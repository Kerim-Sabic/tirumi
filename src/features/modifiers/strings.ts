/**
 * The guest-facing words of menu options (workstream A). Kept here, not in src/lib/i18n.ts,
 * so this branch never edits the shared dictionary. Bosnian is standard Bosnian (ijekavian).
 */
import { useCallback } from 'react';
import { useLanguageStore, type Locale } from '@/lib/i18n';

type Entry = Record<Locale, string>;

export const MODIFIER_STRINGS = {
  /** A group the guest must answer. */
  required: { en: 'Required', bs: 'Obavezno', ar: 'مطلوب' },
  optional: { en: 'Optional', bs: 'Neobavezno', ar: 'اختياري' },
  choose_one: { en: 'Choose 1', bs: 'Odaberite 1', ar: 'اختر واحدًا' },
  choose_up_to: { en: 'Choose up to {n}', bs: 'Odaberite do {n}', ar: 'اختر حتى {n}' },
  choose_between: { en: 'Choose {min} to {max}', bs: 'Odaberite od {min} do {max}', ar: 'اختر من {min} إلى {max}' },
  /** The Add button while a required group is unanswered. */
  choose_group: { en: 'Choose: {group}', bs: 'Odaberite: {group}', ar: 'اختر: {group}' },
  /** Stepper on an option the guest can take more than once (extra shot). */
  decrease: { en: 'Fewer: {name}', bs: 'Manje: {name}', ar: 'أقل: {name}' },
  increase: { en: 'More: {name}', bs: 'Više: {name}', ar: 'أكثر: {name}' },
  /** Group full: the other options are greyed. */
  group_full: { en: 'Maximum reached', bs: 'Dostignut maksimum', ar: 'تم بلوغ الحد الأقصى' },
  /** The cart's list of a line's options, for screen readers. */
  options_of: { en: 'Options for {name}', bs: 'Opcije za {name}', ar: 'خيارات {name}' },
  /** The server refused a line because an option was removed or switched off. */
  options_changed_toast: {
    en: 'An option on a dish in your order is no longer offered. Remove the marked dish and add it again.',
    bs: 'Jedna opcija na jelu iz vaše narudžbe više nije u ponudi. Uklonite označeno jelo i dodajte ga ponovo.',
    ar: 'أحد الخيارات في طبق من طلبك لم يعد متوفرًا. احذف الطبق المحدد وأضفه من جديد.',
  },
  options_changed_line: {
    en: 'Its options have changed: remove it and add it again from the menu',
    bs: 'Opcije su se promijenile: uklonite ga i ponovo dodajte iz menija',
    ar: 'تغيّرت خياراته: احذفه وأضفه من جديد من القائمة',
  },
} satisfies Record<string, Entry>;

export type ModifierStringKey = keyof typeof MODIFIER_STRINGS;

/** One string in a language, with {placeholders} filled in. */
export function modifierText(key: ModifierStringKey, locale: Locale, vars?: Record<string, string | number>): string {
  const entry: Entry = MODIFIER_STRINGS[key];
  let text = entry[locale] ?? entry.en;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text;
}

/** `const mt = useModifierText(); mt('required')`, in the guest's current language. */
export function useModifierText() {
  const locale = useLanguageStore((s) => s.locale);
  return useCallback((key: ModifierStringKey, vars?: Record<string, string | number>) => modifierText(key, locale, vars), [locale]);
}
