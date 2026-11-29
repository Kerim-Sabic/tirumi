/**
 * The words of the pack's 'ristorante' restaurant, in the app's three
 * languages: the menu's home and the website around the dishes. They are the
 * pack's (restaurants/<id>/site.ts, each venue's `ristorante` words); a pack
 * without its own has them written from the venue's facts
 * (restaurants/_base/site/defaults.ts). The dishes' names and descriptions
 * live in the database.
 *
 * The exports keep the shape they had when one restaurant had them: PLACE,
 * RISTORANTE_MENU (the menu's own pages), SITE (the website), COURSES. They are the
 * words of the pack's restaurant drawn 'ristorante' (the home venue, if it
 * is; else the first venue that is); `ristoranteOf(slug)` gives any venue's.
 */
import type { Locale } from '../../lib/i18n';
import { RISTORANTE_VENUE, ROMAN, ristoranteOf, wordsIn } from '../../lib/site-copy';
import pack from '../../../restaurants/active/pack';
import type { Words } from '../../../restaurants/types-site';

export { RISTORANTE_VENUE, ROMAN, ristoranteOf };

export type Copy = Words;

export const pick = (c: Copy, locale: Locale) => wordsIn(c, locale);

const OWN = ristoranteOf();
const NAME = pack.venues[RISTORANTE_VENUE]?.name ?? '';

/**
 * Where it is, as each language says it: the city, "in the city" (Bosnian
 * declines a city), the country. People search for a restaurant *in
 * its city*, so the titles, the text and the answers say so.
 */
export const PLACE = OWN.place;

/** A course's title — "<course> in <city> — <restaurant>" — the same in the app and on the prerendered page. */
export const courseTitle = (course: string, locale: Locale) => `${course} ${pick(PLACE.inCity, locale)} — ${NAME}`;

/** "12 KM", "10.50 KM" (10,50 in Bosnian). */
export function km(n: number, locale: Locale = 'en'): string {
  const s = Number.isInteger(n) ? String(n) : n.toFixed(2);
  return `${locale === 'bs' ? s.replace('.', ',') : s} KM`;
}

/** A description cut at a word to what a search result shows. */
export const clip = (s: string, n = 158) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

/**
 * A dish's title and description — "<dish> — 25 KM · <restaurant>, <city>";
 * what, where and how much first, as a long description is clipped from the
 * end. The dish's name opens the description too: a search result whose
 * title Google rewrites still says which dish it is. Its own page's
 * (/menu/<venue>/dish/<slug>/, in English), and the app's in the guest's
 * language while that dish is open from that address.
 */
export function dishMeta(course: string, name: string, price: number, description: string | null | undefined, locale: Locale) {
  const sentence = description ? `${description.replace(/\s+$/, '').replace(/([^.!?])$/, '$1.')} ` : '';
  return {
    title: `${name} — ${km(price, locale)} · ${NAME}${locale === 'ar' ? '، ' : ', '}${pick(PLACE.city, locale)}`,
    description: clip(`${name} (${course}) ${pick(OWN.atVenue, locale)} ${km(price, locale)}. ${sentence}`.trim()),
  };
}

/** The menu's own pages. */
export const RISTORANTE_MENU = OWN.menu;
/** The same, by the name the menu's screens still import it as. */
export const VERA = RISTORANTE_MENU;

/** Each course on the menu's home: its picture, the dish standing for it on the website and in link previews, a line under its name. */
export const COURSES = OWN.courses;

/** The website. Facts not yet known (address, hours, phone) are not written there: the page leaves them out. */
export const SITE = OWN.site;
