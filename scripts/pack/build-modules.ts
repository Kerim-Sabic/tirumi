/**
 * Everything vite.config.ts needs that reads the restaurant pack, in one
 * module it loads at run time, after the pack is switched on
 * (./load-ts.mjs says why).
 */
import pack from '../../restaurants/active/pack';
import type { WebManifest } from '../../restaurants/types-hosting';
import { appManifest, hosting, packSite } from './site-plugin';

export { packSite, hosting };
export { seoPrerender } from '../seo-prerender';
export { menuDataCacheKey } from '../../src/lib/current-venue';

/** The venue a site is the home of: the one asked for, if the pack has it, else the pack's default (src/lib/home-venue.ts). */
export const homeOf = (requested: string | undefined): string => {
  const slug = (requested ?? '').trim();
  return pack.venues[slug] ? slug : pack.defaultVenue;
};

/** The installed app of each venue's own site, by slug (./site-plugin.ts, appManifest). */
export const appManifests: Record<string, WebManifest> = Object.fromEntries(
  await Promise.all(Object.keys(pack.venues).map(async (slug) => [slug, await appManifest(slug)] as const)),
);
