/**
 * The contract for a pack's website part, restaurants/<id>/site.ts: the words,
 * sections and photographs of each venue's public website (the page at "/",
 * /bs and /ar).
 *
 * Two templates ship with the app, one per look (restaurants/types.ts,
 * VenueLook): 'classic' (a warm café: photo cards, arches, a serif) and
 * 'ristorante' (a printed-menu restaurant: ivory paper, ink, Roman numerals).
 * A venue is drawn with the template of its look. Every venue gets both sets
 * of words, because the app's shared pages read them too (the menu's title in
 * a search result, the privacy page's header).
 *
 * restaurants/_base/site.ts writes a complete website for every venue from
 * its facts alone. A pack's own site.ts replaces it, usually by starting from
 * those defaults (classicDefaults, ristoranteDefaults) and changing what it
 * has better words or photographs for.
 *
 * Pure data and types: no React, no browser, no import from src/. The build's
 * scripts read it (the prerendered pages, structured data, llms.txt).
 */
import type { Venue } from './types';

export type SiteLocale = 'en' | 'bs' | 'ar';

/** One line of the website in each of its languages. */
export type Words = Record<SiteLocale, string>;

/**
 * A photograph as scripts/site-images.mjs cut it: its full size, the widths
 * it comes in (files <photoBase>/<name>-<width>.webp) and a tiny blurred copy
 * painted until it arrives.
 */
export interface SitePhotoFile {
  width: number;
  height: number;
  widths: number[];
  blur: string;
}

/**
 * restaurants/<id>/site-photos.ts: each venue's photographs as built, by
 * slug, then by name (scripts/site-images.mjs writes them to
 * restaurants/<id>/site/<venue>-images.json). A part of its own because the
 * blurred copies are long: only the website page loads it, not every menu
 * page that reads the site's words.
 */
export type SitePhotos = Record<string, Record<string, SitePhotoFile>>;

/** A logo or ornament file, served from the pack's public/ folder. */
export interface SiteMark {
  src: string;
  width: number;
  height: number;
}

/**
 * The venue's own marks on its website. Each is optional: without a wordmark
 * the venue's name is set in type; without an ornament there is none.
 */
export interface SiteMarks {
  /** The wordmark on a light ground (the header). */
  dark?: SiteMark;
  /** The wordmark on a dark ground (the footer, over a photograph). */
  light?: SiteMark;
  /** The full lockup, mark and name, on a dark ground ('ristorante' hero and footer). */
  lockup?: SiteMark;
  /** A faint decorative shape behind a dark section ('classic'). */
  ornament?: SiteMark;
}

/* ------------------------------------------------------------------ */
/* 'classic'                                                           */
/* ------------------------------------------------------------------ */

/**
 * Every line of the 'classic' website, by key. The app's shared pages read
 * the same keys (src/lib/site-copy.ts: siteT): the menu's title and
 * description for search engines, the FAQ in structured data, llms.txt.
 *
 * A line may be '' where the venue has nothing true to say there (a question
 * nobody has answered, a promise the owner has not made): what reads it then
 * leaves it out.
 */
export const CLASSIC_KEYS = [
  // Header and navigation
  'skip_to_content', 'home_label', 'nav_label', 'nav_menu', 'nav_story', 'nav_visit', 'header_cta', 'header_reserve',
  // Reservations (only while the restaurant takes requests online)
  'reserve_eyebrow', 'reserve_title', 'reserve_sub', 'reserve_fact_fast', 'reserve_fact_free', 'reserve_or_call',
  // Hero
  'tagline', 'city', 'hero_title', 'hero_sub', 'hero_sub_menu', 'hero_cta', 'hero_find', 'hero_alt',
  // Short facts: the hero strip, the story and the footer show those named in `facts`
  'fact_halal', 'fact_alcohol', 'fact_fresh',
  // Story; story_burger_alt describes photos.storyStart, story_cake_alt photos.storyEnd
  'story_eyebrow', 'story_title', 'story_p1', 'story_p2', 'story_cake_alt', 'story_burger_alt',
  // Signature dishes
  'sig_eyebrow', 'sig_title', 'sig_sub', 'sig_all', 'sig_new', 'sig_featured',
  // The ways into the menu
  'cat_drinks', 'cat_food', 'cat_desserts', 'cat_drinks_desc', 'cat_food_desc', 'cat_desserts_desc',
  'menu_eyebrow', 'menu_title', 'menu_sub', 'menu_open',
  // Ordering from the table (only while the table takes orders)
  'order_eyebrow', 'order_title', 'order_sub', 'step1_title', 'step1_body', 'step2_title', 'step2_body',
  'step3_title', 'step3_body', 'order_note', 'order_alt',
  // The promise: the section lists the pairs named in `promises`
  'promise_eyebrow', 'promise_title', 'promise_halal_title', 'promise_halal_body', 'promise_alcohol_title',
  'promise_alcohol_body', 'promise_fresh_title', 'promise_fresh_body', 'promise_allergens_title',
  'promise_allergens_body', 'promise_alt',
  // Visit
  'visit_eyebrow', 'visit_title', 'visit_sub', 'visit_address', 'visit_phone', 'visit_hours', 'visit_follow',
  'visit_directions', 'visit_call', 'new_tab', 'visit_alt',
  // Footer
  'footer_nav', 'footer_privacy', 'footer_menu', 'footer_rights', 'hours_every_day',
  // Questions guests ask; FAQPage structured data repeats them word for word
  'faq_eyebrow', 'faq_title', 'faq_halal_q', 'faq_halal_a', 'faq_alcohol_q', 'faq_alcohol_a', 'faq_where_q',
  'faq_where_a', 'faq_hours_q', 'faq_hours_a', 'faq_order_q', 'faq_order_a', 'faq_order_q_menu',
  'faq_order_a_menu', 'faq_languages_q', 'faq_languages_a', 'faq_menu_q', 'faq_menu_a', 'faq_contact_q',
  'faq_contact_a',
  // Search engines and link previews (the menu's pages too)
  'seo_menu_title', 'seo_menu_description', 'seo_category_title', 'seo_category_description', 'seo_dish_title',
  'seo_dish_description', 'seo_dish_description_menu', 'seo_title', 'seo_description', 'seo_description_menu',
] as const;

export type ClassicKey = (typeof CLASSIC_KEYS)[number];
export type ClassicCopy = Record<ClassicKey, Words>;

/** A line on the page: a key of the copy, or its words written out where only this venue says it. */
export type ClassicLine = ClassicKey | Words;

/** The parts of a 'classic' page, in the order they are drawn. */
export const CLASSIC_SECTIONS = ['story', 'signatures', 'menu', 'reserve', 'order', 'promise', 'faq', 'visit'] as const;
export type ClassicSection = (typeof CLASSIC_SECTIONS)[number];

/** A dish shown on the website, with a link into the menu at its place. */
export interface SignatureDish {
  /** Its id in the database; its photograph is public/menu/<id>/. */
  id: string;
  name: Words;
  /** The menu category it sits in, as the database names it ("Desserts"). */
  category: string;
  /** The menu section it sits in, for a link that opens right at it. */
  section: string | null;
  /** The dish's photo as stored; the local WebP ladder is used when it has one. */
  imageUrl?: string | null;
  badge?: 'featured' | 'new';
}

/** A way into the menu: one of its categories, as a card. */
export interface ClassicMenuCard {
  /** The category as the database names it ("Drinks"); its page is /menu/<venue>/<slug of it>. */
  category: string;
  title: ClassicKey;
  desc: ClassicKey;
  /** Its photograph (a name in the venue's site-photos); without one the card is drawn in type on the venue's colours. */
  photo?: string;
  /** The same picture cut to the 4:3 a phone shows. */
  phonePhoto?: string;
}

/**
 * The 'classic' page's colours, as #rrggbb. Left out, the template's own
 * (cream, forest green and sage). The defaults derive them from the venue's
 * brand colour.
 */
export interface ClassicPalette {
  /** The page. */
  cream: string;
  /** The signature dishes' band, a shade off the page. */
  paper: string;
  /** Behind photographs while they load; the ordering band. */
  sand: string;
  /** Headings, buttons, the dark bands and the footer. */
  forest: string;
  /** A button's hover; a dark card. */
  forestSoft: string;
  /** Small marks, the accent on dark. */
  sage: string;
  /** The accent as small text on the page (at least 4.5:1 on cream). */
  sageDeep: string;
  /** Body text. */
  grey: string;
}

/** The photographs a 'classic' page places, each a name in the venue's site-photos (restaurants/<id>/site-photos.ts). Every one is optional. */
export interface ClassicPhotos {
  /** Landscape, about 16:10 to 16:9, the dishes on the right, the left calm for the words (from 640px wide). */
  heroWide?: string;
  /** Portrait, about 3:4, the dishes at the top, the lower half calm for the words (phones). */
  heroTall?: string;
  /** The story's two arched portraits, 2:3. */
  storyStart?: string;
  storyEnd?: string;
  /** The ordering band, 5:4 to 3:2. */
  order?: string;
  /** Beside the promise, 5:6 (4:3 on a phone). */
  promise?: string;
  /** Beside the address, 3:2. */
  visit?: string;
}

export interface ClassicSite {
  copy: ClassicCopy;
  /** Which parts the page has. 'reserve' and 'order' also wait for the restaurant to switch them on. */
  sections: Record<ClassicSection, boolean>;
  /** The short facts in the hero strip, under the story and in the footer; [] for none. */
  facts: ClassicLine[];
  /** The promise section's pairs, title and body; with none the section is left out. */
  promises: { title: ClassicLine; body: ClassicLine }[];
  /** The ways into the menu; [] for one "see the menu" call instead. */
  menuCards: ClassicMenuCard[];
  /**
   * Dishes shown before the restaurant highlights any in the admin, and to
   * fill the row when it has only a few. Real dishes of the live menu. [] for
   * none: the row then shows the live highlights only, or is left out.
   */
  signatures: SignatureDish[];
  /** Where its photographs are served, without a trailing slash: "/site". */
  photoBase: string;
  /** Which photograph goes where: names in the venue's entry of restaurants/<id>/site-photos.ts. */
  photos: ClassicPhotos;
  marks: SiteMarks;
  palette?: ClassicPalette;
}

/* ------------------------------------------------------------------ */
/* 'ristorante'                                                        */
/* ------------------------------------------------------------------ */

/** Where it is, as each language says it: the city, "in the city" (Bosnian declines it), the country. */
export interface RistorantePlace {
  city: Words;
  inCity: Words;
  country: Words;
}

/** The words of the menu's own pages for a 'ristorante' venue. */
export const RISTORANTE_MENU_KEYS = ['tagline', 'menu', 'menuTitle', 'menuDescription', 'courses', 'specialita'] as const;
export type RistoranteMenuKey = (typeof RISTORANTE_MENU_KEYS)[number];

/** Every line of the 'ristorante' website. A line may be '' where the venue has nothing true to say. */
export const RISTORANTE_SITE_KEYS = [
  'seoTitle', 'seoDescription', 'place', 'heroLine', 'viewMenu', 'openingSoon', 'welcome', 'intro', 'introRoom', 'apart',
  // The signature dishes
  'fromKitchen', 'signatures',
  // The feature: one thing the place is known for, with a photograph (the oven, the terrace…)
  'oven', 'ovenTitle', 'ovenBody', 'ovenAlt',
  // The menu, by course
  'menuTitle', 'menuCaps',
  // The room
  'room', 'roomTitle', 'roomBody', 'heroAlt', 'roomAlt',
  // Visit
  'visit', 'visitSoon',
] as const;
export type RistoranteSiteKey = (typeof RISTORANTE_SITE_KEYS)[number];

/** A course on the menu's home and the website: its picture, the dish standing for it, a line under its name. */
export interface RistoranteCourse {
  /** Its picture on the menu's home, without extension ("/covers/<venue>-pizza"). */
  picture: string;
  /** The dish whose photograph stands for it. */
  cover: string;
  line: Words;
  short: Words;
}

/** A dish as the pack's own copy of the menu has it (scripts/<…>/menu.json). */
export interface RistoranteDish {
  id: string;
  name: string;
  name_bs: string;
  name_ar: string;
  featured_rank?: number;
  featured_note?: string;
  featured_note_bs?: string;
  featured_note_ar?: string;
}

/** The pack's own copy of the venue's menu, where it keeps one: the courses in order, their dishes. */
export interface RistoranteMenu {
  categories: { id: string; name: string; name_bs: string; name_ar: string; sections: { items: RistoranteDish[] }[] }[];
}

export const RISTORANTE_SECTIONS = ['tavola', 'signatures', 'feature', 'courses', 'room', 'visit'] as const;
export type RistoranteSection = (typeof RISTORANTE_SECTIONS)[number];

/** The photographs a 'ristorante' page places, each a name in the venue's site-photos (restaurants/<id>/site-photos.ts). */
export interface RistorantePhotos {
  /** Full screen behind the name: landscape, 4:3 or wider, calm in the middle. */
  hero?: string;
  /** Beside the feature, in an arch: portrait, 3:4. */
  feature?: string;
  /** A band across the page, words at its foot: landscape, 4:3 or wider. */
  room?: string;
}

/** The 'ristorante' page's colours, as #rrggbb. Left out, the venue's theme (--vi-espresso, --vi-glow, --vi-brass). */
export interface RistorantePalette {
  /** The dark bands, the footer, behind the hero. */
  espresso: string;
  /** Light text on the dark. */
  glow: string;
  /** The hairline rules. */
  brass: string;
}

export interface RistoranteSite {
  place: RistorantePlace;
  /** "at <name>, <what> in <city>," as a dish's search description says it. */
  atVenue: Words;
  menu: Record<RistoranteMenuKey, Words>;
  site: Record<RistoranteSiteKey, Words>;
  /** Courses by their name in the menu. */
  courses: Record<string, RistoranteCourse>;
  /** Four dishes (database ids) edge to edge under the welcome; [] for none. */
  tavola: string[];
  sections: Record<RistoranteSection, boolean>;
  /** Where its photographs are served, without a trailing slash: "/site/stari-mlin". */
  photoBase: string;
  /** Which photograph goes where: names in the venue's entry of restaurants/<id>/site-photos.ts. */
  photos: RistorantePhotos;
  marks: SiteMarks;
  palette?: RistorantePalette;
}

/* ------------------------------------------------------------------ */
/* The part                                                            */
/* ------------------------------------------------------------------ */

/**
 * A venue's website, in one or both templates: at least the one of its look.
 * The pack's default venue needs 'classic' words as well, whatever its look,
 * because the app's shared pages read them (src/lib/site-copy.ts); the
 * defaults (restaurants/_base/site/defaults.ts) write both.
 */
export interface VenueWebsite {
  classic?: ClassicSite;
  ristorante?: RistoranteSite;
}

/**
 * restaurants/<id>/site-menus.ts: the pack's own copy of a venue's menu, by
 * slug, where it keeps one (a 'ristorante' page takes its signature dishes
 * and its courses from it; without one, from what the restaurant highlights
 * in the admin). A part of its own because it is long: only the website
 * page loads it, not every menu page that reads the site's words.
 */
export type SiteMenus = Record<string, RistoranteMenu>;

/** restaurants/<id>/site.ts: every venue's website, by slug. */
export interface SitePart {
  venues: Record<string, VenueWebsite>;
}

/** The facts the defaults are written from. */
export type SiteFacts = Pick<
  Venue,
  'slug' | 'name' | 'tagline' | 'city' | 'country' | 'address' | 'phone' | 'hours' | 'amenities' | 'instagram' | 'facebook' | 'mapsUrl' | 'brand'
>;

/**
 * Checks a site part as it loads, so a mistake stops the build with a
 * sentence: every venue has the template of its look, every line of a
 * template is there in every language. `looks` is each venue's look by slug
 * (pack.venues), `defaultVenue` the pack's.
 */
export function defineSite(part: SitePart, looks: Record<string, string | undefined> = {}, defaultVenue?: string): SitePart {
  for (const [slug, site] of Object.entries(part.venues)) {
    const fail = (what: string): never => { throw new Error(`site part, venue "${slug}": ${what}`); };
    const look = looks[slug] ?? 'classic';
    if (look === 'classic' && !site.classic) fail("it is drawn 'classic' and has no classic website");
    if (look === 'ristorante' && !site.ristorante) fail("it is drawn 'ristorante' and has no ristorante website");
    if (slug === defaultVenue && !site.classic) fail('the default venue needs classic words: the menu and privacy pages read them');
    if (site.classic) {
      for (const key of CLASSIC_KEYS) {
        const words = site.classic.copy[key];
        if (!words) fail(`classic.copy has no "${key}"`);
        for (const l of ['en', 'bs', 'ar'] as const) if (typeof words[l] !== 'string') fail(`classic.copy.${key}.${l} is missing`);
      }
    }
    if (site.ristorante) {
      for (const key of RISTORANTE_SITE_KEYS) if (!site.ristorante.site[key]) fail(`ristorante.site has no "${key}"`);
      for (const key of RISTORANTE_MENU_KEYS) if (!site.ristorante.menu[key]) fail(`ristorante.menu has no "${key}"`);
    }
  }
  for (const slug of Object.keys(looks)) if (!part.venues[slug]) throw new Error(`site part: venue "${slug}" has no website`);
  return part;
}
