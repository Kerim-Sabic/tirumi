/**
 * The guest's words for a course that waits, in the languages a pack speaks (en, bs, ar). Bosnian is standard
 * Bosnian (ijekavian); a Croatian or Serbian guest reads the same Latin-script sentence, which is how the rest of
 * the guest app serves them. A missing translation is a type error. Staff screens are in English, like the rest
 * of the staff app.
 */
import type { Locale } from '@/lib/i18n';

type Entry = Record<Locale, string>;

export const COURSE_STRINGS = {
  /** "Mains: sent to the kitchen after your starters" */
  held_after: {
    en: '{course}: sent to the kitchen after your {after}',
    bs: '{course}: šaljemo u kuhinju nakon {after_gen}',
    ar: '{course}: تُرسل إلى المطبخ بعد {after}',
  },
  /** With no earlier course at the table (a dessert ordered alone after the mains went). */
  held_plain: {
    en: '{course}: the kitchen starts when your waiter sends it',
    bs: '{course}: kuhinja počinje kada ih konobar pošalje',
    ar: '{course}: يبدأ المطبخ عندما يرسلها النادل',
  },
  title: { en: 'Coming later', bs: 'Stiže kasnije', ar: 'يصل لاحقًا' },
  items: { en: '{n} on the way later', bs: 'Kasnije stiže: {n}', ar: '{n} لاحقًا' },
} satisfies Record<string, Entry>;

export type CourseStringKey = keyof typeof COURSE_STRINGS;

export function courseText(key: CourseStringKey, lang: Locale, vars: Record<string, string | number> = {}): string {
  const template = COURSE_STRINGS[key][lang] ?? COURSE_STRINGS[key].en;
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}

/**
 * The course name inside a Bosnian sentence: "nakon predjela" (after the starters). The default names have their
 * genitive here; a name the restaurant wrote itself is used as written, after "nakon" with a colon-free form.
 */
const BS_GENITIVE: Record<string, string> = {
  'predjela': 'predjela',
  'predjelo': 'predjela',
  'glavna jela': 'glavnih jela',
  'glavno jelo': 'glavnog jela',
  'deserti': 'deserta',
  'desert': 'deserta',
  'pića': 'pića',
  'piće': 'pića',
  'supe': 'supa',
  'čorbe': 'čorbi',
  'salate': 'salata',
};

export function bsAfter(name: string): string {
  const k = name.trim().toLocaleLowerCase('bs');
  return BS_GENITIVE[k] ?? k;
}

/** The sentence for one held course, in the guest's language. */
export function heldSentence(
  held: { name: string; name_bs: string; name_ar: string; after: { name: string; name_bs: string; name_ar: string } | null },
  lang: Locale,
): string {
  const course = lang === 'bs' ? held.name_bs : lang === 'ar' ? held.name_ar : held.name;
  if (!held.after) return courseText('held_plain', lang, { course });
  const after = lang === 'bs' ? held.after.name_bs : lang === 'ar' ? held.after.name_ar : held.after.name.toLocaleLowerCase('en');
  return courseText('held_after', lang, { course, after, after_gen: bsAfter(held.after.name_bs) });
}
