/**
 * How a pack's site is put on the internet when the pack says nothing of its
 * own (restaurants/types-hosting.ts): everything from its facts.
 *
 * The page every address starts from names the default venue, in its colour,
 * with its icons; no link-preview picture (a pack that has one says so); the
 * app's own fonts. Nothing is claimed that the facts do not say.
 */
import pack from '../active/pack';
import type { RestaurantPack } from '../types';
import type { PackHosting } from '../types-hosting';

/** The defaults for `p`, made from its facts alone. */
export function defaultHosting(p: RestaurantPack): PackHosting {
  const venue = p.venues[p.defaultVenue];
  const place = venue.city ? ` in ${venue.city}` : '';
  return {
    html: {
      title: venue.tagline ? `${venue.name} — ${venue.tagline}${venue.city ? `, ${venue.city}` : ''}` : `${venue.name}${venue.city ? `, ${venue.city}` : ''}`,
      description: `${venue.name}${place}: the whole menu with prices, on your phone.`,
      author: venue.name,
      themeColor: venue.brand.themeColor,
      appTitle: venue.name,
      appleTouchIcon: venue.brand.appleTouchIcon,
      icon: venue.brand.icon,
      ogImage: null,
      fonts: [...new Set(['/fonts/inter.woff2', venue.brand.headingFont])],
      dnsPrefetch: [],
      homePreload: [],
    },
    homePreloadByVenue: {},
    appManifests: {},
    offlineAssets: ['favicon.ico', venue.brand.appleTouchIcon.replace(/^\/+/, '')],
  };
}

export default defaultHosting(pack);
