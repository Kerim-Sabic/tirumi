/**
 * How a venue shows itself on its screens, from the pack's brand part
 * (restaurants/<id>/brand.ts, restaurants/types-look.ts), with every field a
 * venue left out filled in: no pictures (its name is set in its heading font
 * instead, src/components/BrandMark.tsx), no promise, plain words.
 */
import brand from '../../restaurants/active/brand';
import pack from '../../restaurants/active/pack';
import packLocale from '../../restaurants/active/locale';
import type { BrandImage, CategoryLook, MenuTitles, ReservePhotoRef, RistoranteWords, VenueMarks, Words } from '../../restaurants/types-look';
import type { Locale } from './i18n';

export type { BrandImage, Words } from '../../restaurants/types-look';

/** A phrase in the guest's language, else in English. */
export const say = (words: Words, locale: Locale): string => words[locale] ?? words.en;

export interface ResolvedBrand {
  marks: VenueMarks;
  tagline: Words;
  promise: Words | null;
  categories: Record<string, CategoryLook>;
  searchHint: Words | null;
  directionsUrl: string;
  addressLine: Words;
  ristorante: RistoranteWords;
  titles: MenuTitles | null;
  reserve: { wide: ReservePhotoRef; tall: ReservePhotoRef } | null;
}

/** The words a ristorante-look menu sets when its pack gives none of its own. */
const RISTORANTE_DEFAULT: RistoranteWords = {
  menu: { en: 'Menu', bs: 'Meni', ar: 'القائمة' },
  courses: { en: 'Courses', bs: 'Jela', ar: 'الأطباق' },
  specials: { en: 'House specialities', bs: 'Specijaliteti kuće', ar: 'أطباق البيت' },
};

const { currency } = packLocale;

const cache = new Map<string, ResolvedBrand>();

/** The brand of the venue with this slug (the pack's default venue's when the slug is not one of its venues). */
export function brandFor(slug: string): ResolvedBrand {
  const hit = cache.get(slug);
  if (hit) return hit;
  const venue = pack.venues[slug] ?? pack.venues[pack.defaultVenue];
  const own = brand[venue.slug] ?? {};
  const place = [venue.address, venue.city].filter(Boolean).join(', ');
  const resolved: ResolvedBrand = {
    marks: own.marks ?? {},
    tagline: own.tagline ?? { en: venue.tagline },
    promise: own.promise ?? null,
    categories: own.categories ?? {},
    searchHint: own.searchHint ?? null,
    directionsUrl: own.directionsUrl
      ?? (venue.mapsUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venue.name}, ${place}`)}`),
    addressLine: own.addressLine ?? { en: place },
    ristorante: own.ristorante ?? RISTORANTE_DEFAULT,
    titles: own.titles ?? null,
    reserve: own.reserve ?? null,
  };
  cache.set(slug, resolved);
  return resolved;
}

/** The address a staff member's admin email is likely at, for the sign-in's example: the venue's website's domain. */
export function adminEmailExample(slug: string): string {
  const site = pack.sites[slug] ?? pack.sites[pack.defaultVenue];
  const host = site ? new URL(site.url).hostname : '';
  return host ? `admin@${host}` : 'you@example.com';
}

/** Courses and sections numbered like a printed menu's. */
export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** "12 KM", "10.50 KM" ("10,50 KM" in Bosnian), with an ordinary space: the price as a page title says it. */
export function priceWords(n: number, locale: Locale): string {
  const fixed = Number.isInteger(n) ? String(n) : n.toFixed(2);
  const amount = locale === 'bs' ? fixed.replace('.', ',') : fixed;
  const { label, position } = currency;
  return position === 'before' ? `${label} ${amount}` : `${amount} ${label}`;
}

/** A description cut at a word to what a search result shows. */
const clip = (s: string, n = 158) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…`);

/** A course's page title, for a venue with titles of its own: "<course> <in the city> — <venue>". */
export const courseTitle = (titles: MenuTitles, venueName: string, course: string, locale: Locale) =>
  `${course} ${say(titles.inCity, locale)} — ${venueName}`;

/**
 * A dish's title and description, for a venue with titles of its own:
 * "<dish> — 25 KM · <venue>, <city>"; what, where and how much first, as a
 * long description is clipped from the end.
 */
export function dishTitles(titles: MenuTitles, venueName: string, course: string, name: string, price: number, description: string | null | undefined, locale: Locale) {
  const sentence = description ? `${description.replace(/\s+$/, '').replace(/([^.!?])$/, '$1.')} ` : '';
  return {
    title: `${name} — ${priceWords(price, locale)} · ${venueName}${locale === 'ar' ? '، ' : ', '}${say(titles.city, locale)}`,
    description: clip(`${name} (${course}) ${say(titles.atVenue, locale)} ${priceWords(price, locale)}. ${sentence}`.trim()),
  };
}

/** The kinds of mark a screen shows (src/components/BrandMark.tsx). */
export type MarkKind = 'wordmark' | 'emblem' | 'lockup';

/** The pack's picture of this kind for the venue, on a dark or a light ground; none when it has not given one. */
export function markImage(venue: { slug: string }, kind: MarkKind, on: 'dark' | 'light'): BrandImage | undefined {
  const marks = brandFor(venue.slug).marks;
  if (kind === 'wordmark') return on === 'dark' ? marks.wordmarkOnDark : marks.wordmarkOnLight;
  if (kind === 'emblem') return on === 'dark' ? marks.emblemOnDark : marks.emblemOnLight;
  return on === 'dark' ? marks.lockupOnDark : marks.lockupOnLight;
}

/** Up to two initials: "Zelena Bašta" is ZB, "Mostar" is M. */
export const initials = (name: string) =>
  name.split(/\s+/).filter((w) => /\p{L}/u.test(w)).slice(0, 2).map((w) => w.match(/\p{L}/u)?.[0] ?? '').join('').toUpperCase();
