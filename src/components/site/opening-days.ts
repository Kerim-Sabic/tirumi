import type { Locale } from '@/lib/i18n';
import { EVERY_DAY, type OpeningHours } from '../../../restaurants/types';

const NAMES: Record<Locale, string[]> = {
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  bs: ['Ponedjeljak', 'Utorak', 'Srijeda', 'Četvrtak', 'Petak', 'Subota', 'Nedjelja'],
  ar: ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'],
};
const EVERY: Record<Locale, string> = { en: 'Every day', bs: 'Svaki dan', ar: 'يوميًا' };

/**
 * The days of a run of opening hours, short and in the page's language:
 * "Every day", "Monday – Thursday", "Friday, Sunday"; in Bosnian
 * "Ponedjeljak – četvrtak", in Arabic "من الاثنين إلى الخميس".
 */
export function openingDays(h: OpeningHours, locale: Locale): string {
  if (EVERY_DAY.every((d) => h.days.includes(d))) return EVERY[locale];
  const names = NAMES[locale] ?? NAMES.en;
  const idx = h.days.map((d) => EVERY_DAY.indexOf(d)).filter((i) => i >= 0).sort((a, b) => a - b);
  // Runs of consecutive days.
  const runs: [number, number][] = [];
  for (const i of idx) {
    const last = runs[runs.length - 1];
    if (last && i === last[1] + 1) last[1] = i; else runs.push([i, i]);
  }
  const lower = (s: string) => (locale === 'bs' ? s.toLowerCase() : s);
  return runs.map(([a, b], n) => {
    const first = n === 0 ? names[a] : lower(names[a]);
    if (a === b) return first;
    if (b === a + 1) return `${first}, ${lower(names[b])}`;
    return locale === 'ar' ? `من ${names[a]} إلى ${names[b]}` : `${first} – ${lower(names[b])}`;
  }).join(locale === 'ar' ? '، ' : ', ');
}
