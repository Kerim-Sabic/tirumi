/**
 * The restaurants this app serves, by the slug in their menu's address.
 *
 * Which restaurants those are is the pack's to say (restaurants/<id>/pack.ts,
 * restaurants/README.md): this file names none. Each venue's menu lives at
 * /menu/<slug>, so a pack with a second restaurant is one more entry there
 * plus its own menu data. Everything that links into a menu asks `menuPath()`
 * or `menuBase()` rather than writing "/menu", which is what lets the bare
 * /menu and the old /menu/drinks-style addresses keep working as redirects.
 *
 * Facts the website shows publicly are kept in the pack, not invented: a
 * field that is not known yet is null and its part of the site stays hidden.
 */
import { guestVenue } from './current-venue';
import { DEMO_BUILD, DEMO_VENUE, HOME_VENUE } from './home-venue';
import { DEMO_VENUE_FACTS } from '../demo/brand';
import { OWN_SITE_LIVE, VENUE_URLS } from './seo/site-url';
import pack from '../../restaurants/active/pack';
import { EVERY_DAY, type OpeningHours, type Venue, type VenueLook, type Weekday } from '../../restaurants/types';

export { EVERY_DAY };
export type { OpeningHours, Venue, VenueLook, Weekday };

/** The pack's restaurants (restaurants/<id>/pack.ts). */
const REAL_VENUES: Record<string, Venue> = pack.venues;

/**
 * The offline demo (docs/demo-mode.md) is one fictional restaurant, Casa Demo,
 * a pack of its own (restaurants/casademo) that every demo build switches on.
 * It has no listing to review and no social pages, and its icon is drawn in
 * the page, so nothing here points at a real venue.
 */
const DEMO_VENUES: Record<string, Venue> = { [DEMO_VENUE]: DEMO_VENUE_FACTS };

export const VENUES: Record<string, Venue> = DEMO_BUILD ? DEMO_VENUES : REAL_VENUES;

/**
 * A restaurant shown in place on this build (VITE_PREVIEW_VENUES, a comma
 * list): the browser tests show the second venue's pages on the first venue's site
 * rather than forwarding them to its own domain; production does not.
 */
function liveFromEnv(slug: string): boolean {
  // import.meta.env exists in the app build; the build scripts read this file without it.
  const list = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PREVIEW_VENUES ?? '';
  return String(list).split(',').map((s) => s.trim()).includes(slug);
}

/** The restaurant whose row in the database has this id. */
export function venueByDbId(id: string | null | undefined): Venue | null {
  return Object.values(VENUES).find((v) => v.dbId === id) ?? null;
}

/** The venue a table QR code, a bare /menu or an old link belongs to. */
export const DEFAULT_VENUE = DEMO_BUILD ? DEMO_VENUE : pack.defaultVenue;

export function venueBySlug(slug: string | undefined): Venue | null {
  const venue = slug ? VENUES[slug] : undefined;
  return venue && venue.live ? venue : null;
}

/**
 * The restaurant a guest is in right now: the menu being browsed, else the
 * table they last sat down at, else the restaurant whose site this is (the
 * pack's default venue, or another on its own site, src/lib/home-venue.ts). Every menu
 * address below defaults to it, so "back to the menu" from the cart, the tab
 * or a page that was not found returns a second venue's guest to that venue's
 * menu, and a bare /menu on its own site is its menu.
 */
export function activeVenue(): string {
  const path = typeof location === 'undefined' ? '' : location.pathname;
  const browsing = /^\/menu\/([^/]+)/.exec(path)?.[1];
  if (browsing && VENUES[browsing]) return browsing;
  const sat = guestVenue();
  return sat && VENUES[sat] ? sat : HOME_VENUE;
}

/**
 * The address a restaurant's printed QR codes point at: its own site once
 * that is up (src/lib/seo/site-url.ts, OWN_SITE_LIVE), else this one — the
 * page's own address, so a preview deploy prints codes for itself.
 */
export function qrOrigin(slug: string): string {
  if (slug !== HOME_VENUE && OWN_SITE_LIVE[slug] && VENUE_URLS[slug]) return VENUE_URLS[slug];
  return typeof location === 'undefined' ? VENUE_URLS[HOME_VENUE] : location.origin;
}

/**
 * Where a restaurant's website and menu live when that is not this site: its
 * own site, once it is up (OWN_SITE_LIVE) — Netlify forwards those addresses
 * there, and so does the app for a phone its service worker answers. Null on
 * its own site, before that is up, and on a build that shows it in place to
 * test it (VITE_PREVIEW_VENUES: the browser tests, a preview deploy).
 */
export function ownSiteElsewhere(slug: string | undefined): string | null {
  if (!slug || slug === HOME_VENUE || !OWN_SITE_LIVE[slug] || liveFromEnv(slug)) return null;
  return VENUE_URLS[slug] ?? null;
}

/** "/menu/zelena-basta" — the prefix every address in a venue's menu starts with. */
export function menuBase(slug: string = activeVenue()): string {
  return `/menu/${slug}`;
}

/*
 * Page addresses end in "/". Every public page is prerendered as a folder
 * (…/index.html), and the host serves a folder at its slash address and
 * redirects the slash-less one there; links that already end in "/" never
 * cost a redirect, and search engines see one address per page.
 */

/** "/menu/zelena-basta/" — the menu's own page. */
export function menuPath(slug: string = activeVenue()): string {
  return `${menuBase(slug)}/`;
}

/** "/menu/zelena-basta/food/" — one category's page. */
export function menuCategoryPath(categorySlug: string, slug: string = activeVenue()): string {
  return `${menuBase(slug)}/${categorySlug}/`;
}

/** The menu page with a query string, or without one when it is empty. */
export function menuHome(query?: string | URLSearchParams | null, slug: string = activeVenue()): string {
  const qs = typeof query === 'string' ? query.replace(/^\?/, '') : query?.toString() ?? '';
  return qs ? `${menuPath(slug)}?${qs}` : menuPath(slug);
}
