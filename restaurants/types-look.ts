/**
 * The contract for a pack's look and words: its marks (brand.ts) and its
 * languages and money (locale.ts). Beside restaurants/types.ts, which says
 * who a restaurant is; this says how its screens show it.
 *
 * Pure data and types, like types.ts: no React, nothing from src/. The
 * defaults are in restaurants/_base/brand.ts and restaurants/_base/locale.ts;
 * a pack that has neither file is drawn with its name in its heading font,
 * in English, Bosnian and Arabic, with prices in KM.
 */

/** The languages the database has columns for (name, name_bs, name_ar). */
export type Language = 'en' | 'bs' | 'ar';

/** A phrase in each language a pack offers. English is the one every phrase has; the others fall back to it. */
export type Words = { en: string } & Partial<Record<Language, string>>;

/** A picture under the site's root, with its size, so the page keeps its place before it loads. */
export interface BrandImage {
  src: string;
  width: number;
  height: number;
}

/**
 * The restaurant's own pictures of its name. Every one is optional: where a
 * venue has none, the screen sets its name in the venue's heading font
 * instead (src/components/BrandMark.tsx), never a broken image.
 */
export interface VenueMarks {
  /** The name drawn light, for the coloured band at the top of the menu and of the TV board. */
  wordmarkOnDark?: BrandImage;
  /** The name drawn dark, for light paper: the ristorante look's menu head, the TV board, the printed table cards. */
  wordmarkOnLight?: BrandImage;
  /** A small mark, dark, for light screens: the guest's name prompt, "not found", the table being set up. */
  emblemOnLight?: BrandImage;
  /** The same mark, light, for the coloured panel of the staff sign-in pages. */
  emblemOnDark?: BrandImage;
  /** The lockup (mark with name), light, for the table-number page. */
  lockupOnDark?: BrandImage;
  /** The lockup, dark, for the head of the ristorante look's menu. */
  lockupOnLight?: BrandImage;
  /** A faint drawing behind the menu's band and the TV board (a branch, a leaf), light. Decorative. */
  ornament?: BrandImage;
}

/** One of the menu's categories, as the restaurant presents it, by its English name in the database. */
export interface CategoryLook {
  /** Its picture on the menu's home and the TV board: a path under /covers without the size and extension ("/covers/my-food"). */
  picture?: string;
  /** A line under its name on the menu's home. */
  line?: Words;
  /** A shorter name for the course tabs ("Antipasti" for "Antipasti & Insalate"). */
  short?: Words;
}

/**
 * Words a restaurant in the 'ristorante' look sets around its menu, like a
 * printed menu's: the menu's own title, the courses, the house specialities.
 * A classic-look venue does not need them.
 */
export interface RistoranteWords {
  /** Over the menu, between the rules ("Il Menù"). */
  menu: Words;
  /** Over the list of courses ("Le Portate"). */
  courses: Words;
  /** Over the dishes the kitchen recommends ("Specialità della Casa"). */
  specials: Words;
}

/**
 * What search engines and the browser tab call the menu's pages, in the
 * guest's language, for a venue whose menu pages have titles of their own.
 * Left out, the shared titles of the website's copy are used.
 */
export interface MenuTitles {
  /** The menu's home. */
  menuTitle: Words;
  menuDescription: Words;
  /** "in Sarajevo", "u Sarajevu": a course's title is "<course> <inCity> — <venue>". */
  inCity: Words;
  /** The city alone, for a dish's title: "<dish> — <price> · <venue>, <city>". */
  city: Words;
  /** Before a dish's price in its description: "at <venue>, an Italian restaurant in <city>,". */
  atVenue: Words;
}

/**
 * A photograph for the booking pages: one of the website's photographs by
 * its name (src/components/site/site-image-data.ts), or, with `dir`, one of
 * the set whose sizes are listed in src/components/ristorante/room-images.json,
 * served as <dir>/<image>-<width>.webp.
 */
export interface ReservePhotoRef {
  image: string;
  dir?: string;
  /** Where the eye should stay when the frame crops it (CSS object-position). */
  focus: string;
}

/** How one venue shows itself. Every field is optional; brandFor() (src/lib/brand.ts) fills in the rest. */
export interface VenueBrand {
  marks?: VenueMarks;
  /** Its tagline in each language. Left out: the venue's `tagline` in every language. */
  tagline?: Words;
  /**
   * A promise the restaurant makes on its menu's band and its TV board
   * ("100% halal · alcohol-free"). Only what the owner has confirmed; none
   * when left out.
   */
  promise?: Words | null;
  /** Its categories by their English name in the database. */
  categories?: Record<string, CategoryLook>;
  /** The search box's hint. Left out: "Search the menu…". */
  searchHint?: Words;
  /** Where "Find us" on the menu opens. Left out: a map search for the venue's address and city. */
  directionsUrl?: string;
  /** What "Find us" says under it. Left out: the venue's address. */
  addressLine?: Words;
  /** The ristorante look's words around its menu. */
  ristorante?: RistoranteWords;
  /** Its menu pages' own titles. */
  titles?: MenuTitles;
  /** The booking pages' photographs: a band across a phone, an arch beside the form on a wide screen. Left out: none, the theme's colour instead. */
  reserve?: { wide: ReservePhotoRef; tall: ReservePhotoRef };
}

/** restaurants/<id>/brand.ts: each venue's brand, by slug. A venue left out is drawn from its name alone. */
export type PackBrand = Record<string, VenueBrand>;

/** restaurants/<id>/locale.ts: the languages and the money of the pack's guest screens. */
export interface PackLocale {
  /**
   * The languages the guest can choose, in the switcher's order. A choice of
   * the three the database has columns for (en, bs, ar).
   */
  languages: Language[];
  /**
   * The language a guest sees before choosing one, when their phone's
   * language is not among `languages`. One of them.
   */
  defaultLanguage: Language;
  currency: {
    /** ISO 4217, for the record and for structured data ("BAM"). */
    code: string;
    /** What a price shows: "12.50 KM". */
    label: string;
    /** Whether the label comes after the amount ("12 KM") or before it ("€12"). */
    position: 'after' | 'before';
  };
  /**
   * The restaurant's clock, an IANA time zone ("Europe/Sarajevo"): when its
   * business day turns, what its opening hours and reports mean.
   */
  timeZone: string;
}

/** Checks a locale part as it loads, so a mistake stops the build with a sentence. */
export function defineLocale(locale: PackLocale): PackLocale {
  const fail = (what: string): never => { throw new Error(`locale.ts: ${what}`); };
  const known: Language[] = ['en', 'bs', 'ar'];
  if (!locale.languages.length) fail('offer at least one language');
  for (const lang of locale.languages) if (!known.includes(lang)) fail(`"${lang}" is not one of ${known.join(', ')} (the database has columns for those three)`);
  if (new Set(locale.languages).size !== locale.languages.length) fail('a language is listed twice');
  if (!locale.languages.includes(locale.defaultLanguage)) fail(`the default language "${locale.defaultLanguage}" is not one of the languages offered`);
  if (!/^[A-Z]{3}$/.test(locale.currency.code)) fail(`currency.code "${locale.currency.code}" must be a three-letter ISO 4217 code like BAM or EUR`);
  if (!locale.currency.label.trim()) fail('currency.label must say what a price shows, like KM or €');
  try { new Intl.DateTimeFormat('en', { timeZone: locale.timeZone }); } catch { fail(`timeZone "${locale.timeZone}" is not an IANA time zone like Europe/Sarajevo`); }
  return locale;
}

/** Checks a brand part: every picture has a path and a size. */
export function defineBrand(brand: PackBrand): PackBrand {
  for (const [slug, venue] of Object.entries(brand)) {
    for (const [name, image] of Object.entries(venue.marks ?? {})) {
      if (!image) continue;
      if (!image.src.startsWith('/') || !(image.width > 0) || !(image.height > 0)) {
        throw new Error(`brand.ts: ${slug}.marks.${name} needs a src starting with / and its width and height`);
      }
    }
  }
  return brand;
}
