/**
 * A venue's own website, when its pack writes the pages search engines read
 * itself (`home: 'own'` in its seo part): the shape of the pack's seo-pages
 * part, restaurants/<id>/seo-pages.ts, by venue slug.
 *
 * The build (scripts/seo-prerender.ts) writes what it returns: on the venue's
 * own site, and on the pack's main site at /<slug>/ until its own address
 * answers. The rest (the booking page, privacy, robots.txt, the sitemap,
 * the hosting rules) is the build's, as for every venue.
 *
 * Types only: the parts import the machinery, never the other way round.
 */
import type { Locale } from '../i18n';
import type { PageHead, SitemapEntry } from './static-pages';
import type { Poster } from './poster';

export interface OwnSitePage {
  path: string;
  locale: Locale;
  head: PageHead;
  body: string;
  /** Its entry in the sitemap; null keeps it out. */
  sitemap: SitemapEntry | null;
}

export interface OwnSite {
  /** Every page of the venue's website, at the addresses of the site being built. */
  pages(): OwnSitePage[];
  /** The venue as schema.org knows it, for its booking page, in a language. */
  restaurant(locale: Locale): Record<string, unknown>;
  /** Its website's structured data in a language, for the screen that draws it; none: the build's own for a venue. */
  graph?(locale: Locale, reservations: boolean): Record<string, unknown> | Record<string, unknown>[];
  /** Its link-preview picture, a site address. */
  image: string;
  /** Its own site's llms.txt and llms-full.txt. */
  llms(): { short: string; full: string };
  /** The screen its website is drawn by (a module under src/), whose code its pages ask for ahead. */
  module: string;
  /** Its home page's first photograph, drawn before the app runs, on its own site; null for none. */
  poster: Poster | null;
}

/** The seo-pages part: each venue with a website of its own, by slug. */
export type PackSeoPages = Record<string, OwnSite>;
