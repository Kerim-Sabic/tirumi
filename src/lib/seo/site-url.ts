/**
 * Where each restaurant's website is served, and which one this build is.
 *
 * The addresses are the pack's (`sites` in restaurants/<id>/pack.ts): one per
 * restaurant that has a site of its own, each built from this repository
 * (src/lib/home-venue.ts).
 */
import { HOME_VENUE } from '../home-venue';
import pack from '../../../restaurants/active/pack';

export const VENUE_URLS: Record<string, string> = Object.fromEntries(
  Object.entries(pack.sites).map(([slug, site]) => [slug, site.url]),
);

/**
 * Whether a restaurant's own site is up at its address (`sites.<slug>.live`
 * in the pack). Until a second restaurant's is, the pack's main site serves
 * its pages at /<slug>/ and /menu/<slug>/. The day its own address answers,
 * set it to true: the main site then forwards those addresses there, and its
 * QR codes are printed with it.
 */
export const OWN_SITE_LIVE: Record<string, boolean> = Object.fromEntries(
  Object.entries(pack.sites).map(([slug, site]) => [slug, site.live]),
);

/** This build's own address: every canonical link, the sitemap, structured data and llms.txt point at it. */
/** The offline demo's restaurant (docs/demo-mode.md) has no site: there it is wherever the demo is open. */
export const SITE_URL = VENUE_URLS[HOME_VENUE] ?? (typeof location === 'undefined' ? '' : location.origin);

export const absoluteUrl = (path: string) => `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
