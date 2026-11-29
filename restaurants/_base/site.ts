/**
 * The website a pack has when it brings no site.ts of its own: for every
 * venue, both templates' words written from its facts alone, no photographs,
 * colours from its brand colour (restaurants/_base/site/defaults.ts).
 *
 * A pack's own site.ts replaces this file. It usually starts from the same
 * defaults and changes what it has better words or photographs for:
 *
 *   import pack from './pack';
 *   import { defineSite } from '../types-site';
 *   import { defaultWebsite } from '../_base/site/defaults';
 *
 *   const home = defaultWebsite(pack.venues['my-place']);
 *   export default defineSite({ venues: { 'my-place': { classic: { ...home.classic!, … } } } });
 *
 * Its photographs' sizes are a part of their own, site-photos.ts, which
 * scripts/site-images.mjs fills.
 */
import pack from '../active/pack';
import { defineSite } from '../types-site';
import { defaultWebsite } from './site/defaults';

export default defineSite(
  { venues: Object.fromEntries(Object.values(pack.venues).map((venue) => [venue.slug, defaultWebsite(venue)])) },
  Object.fromEntries(Object.values(pack.venues).map((venue) => [venue.slug, venue.look])),
  pack.defaultVenue,
);
