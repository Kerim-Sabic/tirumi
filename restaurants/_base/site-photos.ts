/**
 * The pack's website photographs as built, by venue and name
 * (restaurants/types-site.ts, SitePhotos): none by default, and every part
 * of the page that would show one is drawn without it.
 * scripts/site-images.mjs writes a pack's own (restaurants/<id>/site/
 * <venue>-images.json) from restaurants/<id>/assets/site/<venue>/.
 */
import type { SitePhotos } from '../types-site';

export default {} satisfies SitePhotos;
