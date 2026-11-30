/**
 * The white-label contract: what a restaurant pack is.
 *
 * Everything that makes this app one particular restaurant's lives in one
 * folder, restaurants/<id>/ ("a pack"): its facts, its look, its words, its
 * photographs, its menu. The code under src/ names no restaurant; it reads
 * the pack that is switched on (restaurants/README.md says how).
 *
 * A pack is one customer: one database, and one or more restaurants
 * ("venues") in it. Two restaurants with the same owner can share a
 * database, and are then one pack with two venues (restaurants/fixture is
 * such a pack). Most packs have one venue.
 *
 * Pure data and types: no React, no browser, no import from src/. The build's
 * own scripts read packs too (the pages written for search engines, the web
 * manifests, the database seed), and they run where neither exists.
 */

export type Weekday = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';
export const EVERY_DAY: Weekday[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** One run of opening hours: these days, from `opens` to `closes` (24-hour, local time). */
export interface OpeningHours {
  days: Weekday[];
  opens: string;
  closes: string;
}

/** Words that differ by language: the three the app speaks. */
export interface Localized {
  en: string;
  bs: string;
  ar: string;
}

/** Where a venue is, as each language says it. */
export interface VenuePlace {
  /** The city's name: "Sarajevo", "Sarajevo", "سراييفو". */
  city: Localized;
  /** "in the city", whole, because Bosnian declines the name: "in Sarajevo", "u Sarajevu", "في سراييفو". */
  inCity: Localized;
  /** The country's name: "Bosnia and Herzegovina", "Bosna i Hercegovina", "البوسنة والهرسك". */
  country: Localized;
}

/** How a venue's guest pages are drawn. Both ship with the app; a pack picks one per venue. */
export type VenueLook =
  /** Warm café: photo cards, rounded corners, a serif for names (the fixture's Zelena Bašta wears it). */
  | 'classic'
  /** Printed-menu restaurant: ivory paper, ink buttons, square corners, arches (the fixture's Stari Mlin wears it). */
  | 'ristorante';

export interface Venue {
  /** The segment of its menu's address, /menu/<slug>/, and its `venues.slug` in the database. Lowercase letters, digits, hyphens. */
  slug: string;
  /** Its row in the database's `venues` table; fixed, it never changes. */
  dbId: string;
  name: string;
  /** Other names people and maps know it by — the Google Maps listing, the old site. */
  alternateNames: string[];
  /** Shown under the name, e.g. on the website hero. */
  tagline: string;
  phone: string;
  /** For a tel: link — digits and +. */
  phoneHref: string;
  address: string;
  city: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  /** The pin on its Google Maps listing. */
  geo: { lat: number; lng: number } | null;
  /** Opens directions in the guest's maps app — the venue's own listing. */
  mapsUrl: string;
  /** Null until confirmed; the website then shows none. */
  hours: OpeningHours[] | null;
  instagram: string | null;
  facebook: string | null;
  /** Where a guest who enjoyed the visit can review it (its Google listing); null skips that step. */
  reviewUrl: string | null;
  /** Live: has a menu and takes orders. Not live: the address answers "not found". */
  live: boolean;
  /**
   * The business that runs it, as its registration says, for the privacy
   * notice: the controller of the guests' data (BiH ZZLP 12/25 Art 15(1)(a),
   * GDPR Art 13(1)(a)). Left out, the notice names the venue and its address.
   */
  operator?: VenueOperator | null;
  /** Its postal code, where the owner has given one. */
  postalCode?: string | null;
  /** The municipality inside the city ("Stari Grad"), where the owner has given one. */
  municipality?: string | null;
  /** The full Google Maps address of its listing (with its cid), for structured data; `mapsUrl` is the short one guests tap. */
  mapsListingUrl?: string | null;
  /** What guests ask before they come, as the owner confirmed it; null where not confirmed. */
  amenities?: {
    parking: boolean; terrace: boolean; wifi: boolean; childFriendly: boolean; takeaway: boolean; delivery: boolean;
  } | null;
  /** How its guest pages are drawn; 'classic' when left out. */
  look?: VenueLook;
  /**
   * A dish outside its dayparts (phase 1, workstream D): 'show' it greyed with
   * when it is served ("Available from 12:00"), or 'hide' it until then. 'show' when left out.
   */
  outOfDaypart?: 'show' | 'hide';
  /**
   * Where it is, as each language says it: titles, the website and what
   * search engines read say "in Sarajevo" / "u Sarajevu". Left out, the
   * city's name is used as written (placeOf() below).
   */
  place?: VenuePlace;
  /**
   * What a phone shows for it: the toolbar colour, the icon and name on the
   * home screen, and the app "Add to Home Screen" installs (its web manifest,
   * which opens its own menu). `waiterManifest` is the app added from a
   * waiter page, which opens the waiter screen: on iPhone, lock-screen alerts
   * work only from a Home Screen app. `managerManifest` and
   * `managerTouchIcon` are the app added from an admin page, "Manager", which
   * opens the admin. `headingFont` is the face its headings use, which its
   * pages preload.
   */
  brand: {
    themeColor: string; manifest: string; waiterManifest: string; managerManifest: string; managerTouchIcon: string;
    icon: string; appleTouchIcon: string; headingFont: string;
  };
}

/** The company or sole trader that runs a venue (its court or business register entry). */
export interface VenueOperator {
  /** "Zelena Bašta d.o.o. Sarajevo", as registered. */
  legalName: string;
  /** Its registered address, where it differs from the venue's. */
  address?: string | null;
  /** Its ID number: JIB/ID broj (BiH), OIB (Croatia), PIB/MB (Serbia). */
  idNumber?: string | null;
  /** Where guests send privacy requests. */
  email?: string | null;
}

/** Where a venue's own website is served. */
export interface VenueSite {
  /** Its address, without a trailing slash: "https://zelenabasta.example". */
  url: string;
  /**
   * Whether that address answers yet. Until it does, the pack's main site
   * serves this venue's pages at /<slug>/ and /menu/<slug>/; once it does,
   * the main site forwards them there and its QR codes are printed with it.
   */
  live: boolean;
}

/** The pack's first part, restaurants/<id>/pack.ts: who it is. */
export interface RestaurantPack {
  /** The folder's name: lowercase letters, digits, hyphens. */
  id: string;
  /** The restaurants this pack's database holds, by slug. */
  venues: Record<string, Venue>;
  /**
   * The venue an address that names none belongs to (a bare /menu, an old
   * link), whose website is at "/" unless the build says otherwise
   * (VITE_HOME_VENUE), and what the database answers when a request names no
   * restaurant (its default_venue()).
   */
  defaultVenue: string;
  /** Each venue's own website, by slug. A venue without one is served by the main site only. */
  sites: Record<string, VenueSite>;
  /**
   * Starts the names of what the app keeps in the browser about which
   * restaurant a visit belongs to ("<prefix>.guest-venue"). Never change it
   * for a restaurant that is open: phones in use would forget their table.
   */
  storagePrefix: string;
}

const regionName = (code: string, language: string): string => {
  try {
    return new Intl.DisplayNames([language], { type: 'region' }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
};

/**
 * Where a venue is, in each language: what its pack says (`place`), else made
 * from its city and country as written. The Bosnian "u gradu Mostar" needs no
 * declension, so it is right for any city a pack has not spelled out.
 */
export function placeOf(venue: Pick<Venue, 'city' | 'country' | 'place'>): VenuePlace {
  if (venue.place) return venue.place;
  const { city, country } = venue;
  return {
    city: { en: city, bs: city, ar: city },
    inCity: { en: `in ${city}`, bs: `u gradu ${city}`, ar: `في ${city}` },
    country: { en: regionName(country, 'en'), bs: regionName(country, 'bs'), ar: regionName(country, 'ar') },
  };
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

/**
 * Checks a pack as it is defined, so a mistake in one stops the build with a
 * sentence instead of showing up as a blank page.
 */
export function definePack(pack: RestaurantPack): RestaurantPack {
  const fail = (what: string): never => { throw new Error(`restaurants/${pack.id}/pack.ts: ${what}`); };
  if (!SLUG.test(pack.id)) fail(`the id "${pack.id}" must be lowercase letters, digits and hyphens`);
  const slugs = Object.keys(pack.venues);
  if (slugs.length === 0) fail('a pack needs at least one venue');
  const ids = new Set<string>();
  for (const slug of slugs) {
    const venue = pack.venues[slug];
    if (!SLUG.test(slug)) fail(`the venue slug "${slug}" must be lowercase letters, digits and hyphens`);
    if (venue.slug !== slug) fail(`the venue under "${slug}" says its slug is "${venue.slug}"`);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(venue.dbId)) fail(`${slug}: dbId must be a lowercase uuid`);
    if (ids.has(venue.dbId)) fail(`${slug}: two venues share the dbId ${venue.dbId}`);
    ids.add(venue.dbId);
    if (!venue.name.trim()) fail(`${slug}: a venue needs a name`);
    if (!/^#[0-9a-fA-F]{6}$/.test(venue.brand.themeColor)) fail(`${slug}: brand.themeColor must be a colour like #7e9b79`);
  }
  if (!pack.venues[pack.defaultVenue]) fail(`defaultVenue "${pack.defaultVenue}" is not one of its venues (${slugs.join(', ')})`);
  for (const [slug, site] of Object.entries(pack.sites)) {
    if (!pack.venues[slug]) fail(`sites names "${slug}", which is not one of its venues`);
    if (!/^https?:\/\/[^/]+$/.test(site.url)) fail(`sites.${slug}.url must be an origin without a trailing slash, like https://example.com`);
  }
  if (!/^[a-z0-9-]+$/.test(pack.storagePrefix)) fail('storagePrefix must be lowercase letters, digits and hyphens');
  return pack;
}
