import pack from '../../../restaurants/active/pack';
import site from '../../../restaurants/active/site';
import type { SignatureDish } from '../../../restaurants/types-site';

/*
 * The website’s signature dishes as plain data, so the build can prerender
 * them (scripts/seo-prerender.ts) without loading the app. The live picks
 * and the hook are in signature-dishes.ts.
 */

/** A menu category as the database names it ("Drinks", "Pizza Napoletana"). */
export type SiteCategory = string;

export type { SignatureDish };

/** A venue's own list (restaurants/<id>/site.ts, `classic.signatures`); [] where it has none. */
export const signaturesOf = (venueSlug: string): SignatureDish[] =>
  site.venues[venueSlug]?.classic?.signatures ?? [];

/**
 * Shown when the restaurant has not highlighted anything in the admin (no
 * featured or new dishes), and used to fill the row up when it has only a few:
 * the pack's default venue's own list. Real dishes from the live menu, names
 * as the menu spells them, each with a photograph in public/menu/<id>.
 */
export const CURATED_SIGNATURES: SignatureDish[] = signaturesOf(pack.defaultVenue);
