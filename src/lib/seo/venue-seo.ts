/**
 * The pack's seo part, by venue (restaurants/types-seo.ts): the words and
 * facts only that restaurant can say. A venue the part leaves out gets the
 * defaults made from its facts (restaurants/_base/seo.ts).
 *
 * Relative imports only: the build imports this module outside the app.
 */
import type { Locale } from '../i18n';
import type { Venue } from '../../../restaurants/types';
import type { VenueSeo } from '../../../restaurants/types-seo';
import seo from '../../../restaurants/active/seo';
import { defaultVenueSeo } from '../../../restaurants/_base/seo';

const made = new Map<string, VenueSeo>();

/** What the pack says of `venue` for search engines. */
export function venueSeo(venue: Venue): VenueSeo {
  const own = seo.venues[venue.slug];
  if (own) return own;
  if (!made.has(venue.slug)) made.set(venue.slug, defaultVenueSeo(venue));
  return made.get(venue.slug) as VenueSeo;
}

export type SeoWord = keyof VenueSeo['words'];

/** One of the venue's words in a language, its {placeholders} filled in. */
export function seoWord(venue: Venue, key: SeoWord, locale: Locale, vars?: Record<string, string | number>): string {
  const words = venueSeo(venue).words[key];
  let text = words[locale as keyof typeof words] || words.en;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text;
}

/** Pages that say which city this is (schema.org sameAs), where the pack names them. */
export const citySameAs = (city: string): string[] | undefined => seo.citySameAs[city];
