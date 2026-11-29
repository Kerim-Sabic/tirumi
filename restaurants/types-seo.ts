/**
 * What search engines, answer engines and link previews are told about a
 * pack's venues: the pack's seo part, restaurants/<id>/seo.ts.
 *
 * The machinery (src/lib/seo/**, scripts/seo-prerender.ts) writes the pages,
 * the structured data, the sitemap and llms.txt for any restaurant; this part
 * is the wording and the facts that only one restaurant can say ("fully
 * halal", its cuisine, its price range). restaurants/_base/seo.ts makes all
 * of it from a venue's facts alone, claiming nothing the facts do not say.
 *
 * Pure data, like restaurants/types.ts: no React, no browser. (A pack's own
 * seo.ts may read its website's words from where they are kept.)
 */
import type { Venue } from './types';

/** The languages every public page is written in (src/lib/seo/locale-path.ts). */
export type SeoLocale = 'en' | 'bs' | 'ar';

/** One text in each language. `{name}`-style placeholders are filled in where it is used. */
export type Words = Record<SeoLocale, string>;

/** A question and its answer. */
export interface Faq { q: string; a: string }

/**
 * The questions the live menu can answer at build time (src/lib/seo/menu-faq.ts),
 * each with a template per language: {n} how many dishes, {range} their
 * prices, {names} some of them by name.
 */
export type MenuQuestion = 'kids' | 'breakfast' | 'pizza' | 'burger' | 'coffee' | 'cake' | 'vegetarian' | 'signatures';

export interface VenueSeo {
  /**
   * Which home page the build writes at the venue's website address:
   * 'classic', the app's website template (src/pages/site/SiteHome.tsx, its
   * words in src/lib/site-copy.ts); 'own', the pack's own pages
   * (restaurants/<id>/seo-pages.ts); 'facts', a plain page made from the
   * venue's facts (a venue whose "/" opens its menu).
   */
  home: 'classic' | 'own' | 'facts';
  words: {
    /** Under the name: "Garden Grill & Wine". */
    tagline: Words;
    /** The city, as each language writes it. */
    city: Words;
    /** Under "Visit": a line of the venue's own, or '' for none. */
    visitSub: Words;
    homeTitle: Words;
    /** While the venue takes orders at the table, and while it shows its menu only (src/lib/seo/ordering.ts). */
    homeDescription: Words;
    homeDescriptionMenuOnly: Words;
    menuTitle: Words;
    menuDescription: Words;
    /** {category}. */
    categoryTitle: Words;
    categoryDescription: Words;
    /** {dish}, {price}, {description} (the dish's own words as a sentence and a space, or ''). */
    dishTitle: Words;
    dishDescription: Words;
    dishDescriptionMenuOnly: Words;
  };
  /** Short facts every menu and dish page repeats ("Fully halal"); none by default. */
  menuFacts: Record<SeoLocale, string[]>;
  /** The home page's line under the name, for structured data (schema.org slogan); none by default. */
  slogan: Words | null;
  /** Lines llms.txt adds to the venue's facts, as Markdown list items ("- What: …"). */
  llmsFacts: string[];
  /** llms.txt's line on how a guest orders, while the venue takes orders at the table and while it shows its menu only. */
  llmsOrdering: { on: string; off: string };
  /** What the menu's heading in llms-full.txt says in brackets: "prices in KM". */
  llmsMenuNote: string;
  /** The live menu's questions (src/lib/seo/menu-faq.ts): `q` and `a` templates per language. */
  menuQuestions: Record<MenuQuestion, Record<SeoLocale, Faq>>;
  /** The name after "u" in Bosnian ("u Zelenoj Bašti"); null: the name as it is. */
  bsLocative: string | null;
  /** What schema.org says of the venue beyond its facts. */
  schema: {
    /** Its @type: ['Restaurant'] by default. */
    types: string[];
    servesCuisine: string[];
    priceRange: string | null;
    /** Site addresses. */
    logo: string | null;
    images: string[];
    /** Diets every dish suits (schema.org suitableForDiet), e.g. HalalDiet; none by default. */
    diets: string[];
    /** How it is paid (schema.org currenciesAccepted, paymentAccepted), where the owner has said; null leaves it out. */
    payment: { currenciesAccepted: string; paymentAccepted: string } | null;
    /** ISO 3166-2 region for <meta name="geo.region">, e.g. "BA-09"; null leaves it out. */
    geoRegion: string | null;
  };
  /** The link preview's picture (site address); null: none. */
  ogImage: string | null;
}

/** The pack's seo part. */
export interface PackSeo {
  /** By venue slug. A venue left out gets the defaults made from its facts (restaurants/_base/seo.ts). */
  venues: Record<string, VenueSeo>;
  /** Pages that say which city a place is in, by the city's name (schema.org sameAs): Wikidata, Wikipedia. */
  citySameAs: Record<string, string[]>;
}

/** Makes a venue's defaults; restaurants/_base/seo.ts has the one every pack starts from. */
export type VenueSeoDefaults = (venue: Venue) => VenueSeo;
