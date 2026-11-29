import type { Locale } from './i18n';
import pack from '../../restaurants/active/pack';
import site from '../../restaurants/active/site';
import { HOME_VENUE } from './home-venue';
import { RISTORANTE_MENU_KEYS, RISTORANTE_SITE_KEYS, type ClassicKey, type ClassicSite, type RistoranteSite, type VenueWebsite, type Words } from '../../restaurants/types-site';

/**
 * The words on the public website (the `/` route), in the three languages the
 * guest menu speaks. They are the pack's (restaurants/<id>/site.ts, the
 * 'classic' words of each venue); a pack without its own has them written
 * from its facts (restaurants/_base/site/defaults.ts).
 *
 * Kept apart from src/lib/i18n.ts on purpose: that table belongs to the
 * ordering app and is edited by other work, and the website's copy is long-form
 * and changes for different reasons. Both read the same language store, so the
 * switch in the website header and the one in the menu are one setting.
 *
 * A line may be '' where the restaurant has nothing true to say there (a
 * question nobody has answered): what reads it leaves it out.
 *
 * Pure data — no React, no browser — so the build can use it too: the
 * prerendered pages, structured data and llms.txt say exactly what the site
 * says (scripts/seo-prerender.ts). The reactive hook is in site-i18n.ts.
 */
type Entry = Words;

export type SiteKey = ClassicKey;

/** Each venue's website, by slug: its words, sections and photographs. */
export const WEBSITES: Readonly<Record<string, VenueWebsite>> = site.venues;

/** A venue's website; the pack's default venue's for a slug it does not know. */
export function websiteOf(venueSlug: string | undefined): VenueWebsite {
  return (venueSlug && WEBSITES[venueSlug]) || WEBSITES[pack.defaultVenue] || Object.values(WEBSITES)[0];
}

/** The pack's default venue's 'classic' website, which every pack has (defineSite checks). */
const DEFAULT_CLASSIC = websiteOf(pack.defaultVenue).classic as ClassicSite;

/** A venue's 'classic' website: its sections, photographs, marks and words; the default venue's where it has none. */
export function classicOf(venueSlug: string | undefined): ClassicSite {
  return websiteOf(venueSlug).classic ?? DEFAULT_CLASSIC;
}

/** The words of the pack's default venue: what the app's shared pages say (menu titles, the FAQ, llms.txt). */
const S: Record<SiteKey, Entry> = DEFAULT_CLASSIC.copy;

/** Every string, for tests that check the three languages are complete. */
export const SITE_STRINGS: Readonly<Record<SiteKey, Entry>> = S;

/** One line in one language, its {placeholders} filled; '' where the restaurant has nothing to say there. */
export function siteT(key: SiteKey, locale: Locale, vars?: Record<string, string | number>, venueSlug?: string): string {
  const entry = venueSlug ? classicOf(venueSlug).copy[key] : S[key];
  let text = entry[locale] || entry.en;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text;
}

/** A line of the venue's own words in one language (English where that one is empty). */
export const wordsIn = (words: Words, locale: Locale): string => words[locale] || words.en;

/** Courses and sections are numbered like a printed menu's. */
export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/**
 * The pack's restaurant drawn 'ristorante' (restaurants/types.ts, VenueLook):
 * the home venue if it is, else the first venue that is, else the default
 * venue. The menu's pages read its words where they need one such venue.
 */
export const RISTORANTE_VENUE: string = (() => {
  if (pack.venues[HOME_VENUE]?.look === 'ristorante') return HOME_VENUE;
  return Object.values(pack.venues).find((v) => v.look === 'ristorante')?.slug ?? pack.defaultVenue;
})();

const blank = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, { en: '', bs: '', ar: '' }])) as Record<K, Words>;

/**
 * What a pack whose venues are all 'classic', and that wrote no 'ristorante'
 * words, answers where the app asks for them: nothing to say, every section off.
 */
const NO_RISTORANTE: RistoranteSite = {
  place: { city: blank(['x']).x, inCity: blank(['x']).x, country: blank(['x']).x },
  atVenue: blank(['x']).x,
  menu: blank(RISTORANTE_MENU_KEYS),
  site: blank(RISTORANTE_SITE_KEYS),
  courses: {},
  tavola: [],
  sections: { tavola: false, signatures: false, feature: false, courses: false, room: false, visit: false },
  photoBase: '/site',
  photos: {},
  marks: {},
};

/** A venue's 'ristorante' website: words, sections, photographs. */
export function ristoranteOf(venueSlug: string = RISTORANTE_VENUE): RistoranteSite {
  return WEBSITES[venueSlug]?.ristorante ?? WEBSITES[RISTORANTE_VENUE]?.ristorante ?? NO_RISTORANTE;
}
