/**
 * Every route per language and its translation pairs. hreflang, the sitemap,
 * the language switcher and the build checks are all computed from this file.
 */
import { brand } from './brand';

export const languages = {
  en: { live: true, prefix: '', hreflang: 'en', htmlLang: 'en', ogLocale: 'en_US', label: 'English', short: 'EN' },
  bs: { live: true, prefix: '/bs', hreflang: 'bs', htmlLang: 'bs', ogLocale: 'bs_BA', label: 'Bosanski', short: 'BS' },
  hr: { live: true, prefix: '/hr', hreflang: 'hr', htmlLang: 'hr', ogLocale: 'hr_HR', label: 'Hrvatski', short: 'HR' },
  sr: { live: true, prefix: '/sr', hreflang: 'sr-Latn', htmlLang: 'sr-Latn', ogLocale: 'sr_RS', label: 'Srpski', short: 'SR' },
} as const;

export type Lang = keyof typeof languages;
export const defaultLang: Lang = 'en'; // English at the root is x-default
export const liveLangs = (Object.keys(languages) as Lang[]).filter((l) => languages[l].live);

export type RouteId =
  | 'home'
  | 'digital-menu'
  | 'languages'
  | 'ordering'
  | 'kitchen'
  | 'waiter'
  | 'analytics'
  | 'reservations'
  | 'website'
  | 'till'
  | 'waiter-ordering'
  | 'loyalty'
  | 'daily-menu'
  | 'till-basics'
  | 'connections'
  | 'stock'
  | 'pickup'
  | 'onboarding'
  | 'print-safety'
  | 'demo'
  | 'contact'
  | 'about'
  | 'privacy'
  | 'imprint'
  | 'thanks'
  | 'website-check'
  | VenueId
  | 'compare'
  | CompetitorRouteId
  | 'guides'
  | GuideId;

/** Venue-type pages: one workflow each (no city x type matrix, SEO plan 4.2). */
export const venueIds = ['venue-cafe', 'venue-restaurant', 'venue-hotel'] as const;
export type VenueId = (typeof venueIds)[number];

/** Comparison pages: facts only, each linked and dated (SEO plan 4.8). */
export const competitorRouteIds = ['vs-qody', 'vs-doxmenu', 'vs-taplito', 'vs-remaris'] as const;
export type CompetitorRouteId = (typeof competitorRouteIds)[number];

/** Guides (SEO plan 4.3). Legal guides stay noindex until a lawyer has reviewed them (website/site/README.md). */
export const guideIds = ['guide-fbih-fiscal', 'guide-cost-bih', 'guide-best-apps-bih', 'guide-pay-phone-fbih', 'guide-hr-fiscal'] as const;
export type GuideId = (typeof guideIds)[number];

export type Template =
  | 'home'
  | 'service'
  | 'demo'
  | 'contact'
  | 'about'
  | 'legal'
  | 'thanks'
  | 'tool'
  | 'venue'
  | 'compare-hub'
  | 'compare'
  | 'guides'
  | 'guide';

interface RouteDef {
  template: Template;
  /** slug per language; '' is the language root. */
  slugs: Partial<Record<Lang, string>>;
  /** false = noindex, not in the sitemap, no hreflang. */
  index: boolean;
  /** for breadcrumbs */
  parent?: RouteId;
}

export const routes: Record<RouteId, RouteDef> = {
  home: { template: 'home', index: true, slugs: { en: '', bs: '', hr: '', sr: '' } },
  'digital-menu': { template: 'service', index: true, parent: 'home', slugs: { en: 'qr-menu', bs: 'digitalni-meni', hr: 'digitalni-jelovnik', sr: 'digitalni-meni' } },
  languages: { template: 'service', index: true, parent: 'home', slugs: { en: 'multilingual-menu', bs: 'meni-na-vise-jezika', hr: 'jelovnik-na-vise-jezika', sr: 'meni-na-vise-jezika' } },
  ordering: { template: 'service', index: true, parent: 'home', slugs: { en: 'order-from-the-table', bs: 'narucivanje-sa-stola', hr: 'narucivanje-sa-stola', sr: 'porucivanje-sa-stola' } },
  kitchen: { template: 'service', index: true, parent: 'home', slugs: { en: 'kitchen-display', bs: 'kuhinjski-ekran', hr: 'kuhinjski-zaslon', sr: 'kuhinjski-ekran' } },
  waiter: { template: 'service', index: true, parent: 'home', slugs: { en: 'waiter-app', bs: 'aplikacija-za-konobare', hr: 'aplikacija-za-konobare', sr: 'aplikacija-za-konobare' } },
  analytics: { template: 'service', index: true, parent: 'home', slugs: { en: 'restaurant-analytics', bs: 'analitika-za-ugostitelje', hr: 'analitika-za-ugostitelje', sr: 'analitika-za-ugostitelje' } },
  reservations: { template: 'service', index: true, parent: 'home', slugs: { en: 'reservations', bs: 'rezervacije', hr: 'rezervacije', sr: 'rezervacije' } },
  website: { template: 'service', index: true, parent: 'home', slugs: { en: 'restaurant-website', bs: 'web-stranica-za-restoran', hr: 'web-stranica-za-restoran', sr: 'sajt-za-restoran' } },
  till: { template: 'service', index: true, parent: 'home', slugs: { en: 'till-and-fiscal-printer', bs: 'kasa-i-fiskalizacija', hr: 'blagajna-i-fiskalizacija', sr: 'kasa-i-fiskalizacija' } },
  // New services (phase 1, 2026-11-30): built and in the demo, not yet in daily use at a venue.
  'waiter-ordering': { template: 'service', index: true, parent: 'home', slugs: { en: 'waiter-ordering', bs: 'narucivanje-preko-konobara', hr: 'narucivanje-preko-konobara', sr: 'porucivanje-preko-konobara' } },
  loyalty: { template: 'service', index: true, parent: 'home', slugs: { en: 'guest-loyalty', bs: 'lojalnost-gostiju', hr: 'program-vjernosti', sr: 'lojalnost-gostiju' } },
  'daily-menu': { template: 'service', index: true, parent: 'home', slugs: { en: 'daily-menu-and-sold-out', bs: 'dnevni-meni', hr: 'dnevni-jelovnik', sr: 'dnevni-meni' } },
  'till-basics': { template: 'service', index: true, parent: 'home', slugs: { en: 'till-basics', bs: 'osnove-kase', hr: 'osnove-blagajne', sr: 'osnove-kase' } },
  connections: { template: 'service', index: true, parent: 'home', slugs: { en: 'till-and-fiscal-connections', bs: 'povezivanje-kasa-i-fiskalnih-sistema', hr: 'povezivanje-blagajni-i-fiskalnih-sustava', sr: 'povezivanje-kasa-i-fiskalnih-sistema' } },
  // Built after phase 1 (2026-12-01): built and in the demo, not yet in daily use at a venue.
  stock: { template: 'service', index: true, parent: 'home', slugs: { en: 'stock-and-recipes', bs: 'zalihe-i-normativi', hr: 'zalihe-i-normativi', sr: 'zalihe-i-normativi' } },
  pickup: { template: 'service', index: true, parent: 'home', slugs: { en: 'takeaway-and-pickup', bs: 'narudzbe-za-ponijeti', hr: 'narudzbe-za-van', sr: 'porudzbine-za-poneti' } },
  onboarding: { template: 'service', index: true, parent: 'home', slugs: { en: 'menu-import-and-setup', bs: 'uvoz-menija-i-pocetak-rada', hr: 'uvoz-jelovnika-i-pocetak-rada', sr: 'uvoz-menija-i-pocetak-rada' } },
  'print-safety': { template: 'service', index: true, parent: 'home', slugs: { en: 'kitchen-ticket-printing', bs: 'stampanje-narudzbi-za-kuhinju', hr: 'ispis-narudzbi-za-kuhinju', sr: 'stampanje-porudzbina-za-kuhinju' } },
  demo: { template: 'demo', index: true, parent: 'home', slugs: { en: 'demo', bs: 'demo', hr: 'demo', sr: 'demo' } },
  contact: { template: 'contact', index: true, parent: 'home', slugs: { en: 'book-a-demo', bs: 'kontakt', hr: 'kontakt', sr: 'kontakt' } },
  about: { template: 'about', index: true, parent: 'home', slugs: { en: 'about', bs: 'o-nama', hr: 'o-nama', sr: 'o-nama' } },
  privacy: { template: 'legal', index: true, parent: 'home', slugs: { en: 'privacy', bs: 'privatnost', hr: 'privatnost', sr: 'privatnost' } },
  imprint: { template: 'legal', index: true, parent: 'home', slugs: { en: 'imprint', bs: 'impresum', hr: 'impresum', sr: 'impresum' } },
  thanks: { template: 'thanks', index: false, parent: 'contact', slugs: { en: 'thanks', bs: 'hvala', hr: 'hvala', sr: 'hvala' } },
  // Free tools (the SEO plan's "tools" page group). The check itself runs in netlify/functions/.
  'website-check': { template: 'tool', index: true, parent: 'home', slugs: { en: 'tools/website-check', bs: 'alati/provjera-web-stranice', hr: 'alati/provjera-web-stranice', sr: 'alati/provera-sajta' } },

  // Venue types: café and bar, restaurant, hotels and tourist places.
  'venue-cafe': { template: 'venue', index: true, parent: 'home', slugs: { en: 'cafes-and-bars', bs: 'kafici-i-barovi', hr: 'kafici-i-barovi', sr: 'kafici-i-barovi' } },
  'venue-restaurant': { template: 'venue', index: true, parent: 'home', slugs: { en: 'restaurants', bs: 'restorani', hr: 'restorani', sr: 'restorani' } },
  'venue-hotel': { template: 'venue', index: true, parent: 'home', slugs: { en: 'hotels-and-coast', bs: 'hoteli-i-turisticka-mjesta', hr: 'hoteli-i-obala', sr: 'hoteli-i-turisticka-mesta' } },

  // Comparison hub and one page per competitor.
  compare: { template: 'compare-hub', index: false, parent: 'home', slugs: { en: 'compare', bs: 'poredjenje', hr: 'usporedba', sr: 'poredjenje' } },
  'vs-qody': { template: 'compare', index: false, parent: 'compare', slugs: { en: 'compare/tirumi-vs-qody', bs: 'poredjenje/tirumi-vs-qody', hr: 'usporedba/tirumi-vs-qody', sr: 'poredjenje/tirumi-vs-qody' } },
  'vs-doxmenu': { template: 'compare', index: false, parent: 'compare', slugs: { en: 'compare/tirumi-vs-doxmenu', bs: 'poredjenje/tirumi-vs-doxmenu', hr: 'usporedba/tirumi-vs-doxmenu', sr: 'poredjenje/tirumi-vs-doxmenu' } },
  'vs-taplito': { template: 'compare', index: false, parent: 'compare', slugs: { en: 'compare/tirumi-vs-taplito', bs: 'poredjenje/tirumi-vs-taplito', hr: 'usporedba/tirumi-vs-taplito', sr: 'poredjenje/tirumi-vs-taplito' } },
  'vs-remaris': { template: 'compare', index: false, parent: 'compare', slugs: { en: 'compare/tirumi-vs-remaris', bs: 'poredjenje/tirumi-vs-remaris', hr: 'usporedba/tirumi-vs-remaris', sr: 'poredjenje/tirumi-vs-remaris' } },

  // Pages that name competitors (the comparison pages above, the cost and best-apps guides) are index: false
  // until Kerim approves publishing them.
  // Guides. A guide exists only in the languages it was written for.
  // index: false = legal guide waiting for a lawyer's review (noindex, not in the sitemap or llms.txt).
  guides: { template: 'guides', index: true, parent: 'home', slugs: { en: 'guides', bs: 'vodici', hr: 'vodici', sr: 'vodici' } },
  'guide-fbih-fiscal': { template: 'guide', index: false, parent: 'guides', slugs: { en: 'guides/fbih-fiscalization-for-hospitality', bs: 'vodici/fiskalizacija-u-fbih-za-ugostitelje' } },
  'guide-cost-bih': { template: 'guide', index: false, parent: 'guides', slugs: { bs: 'vodici/koliko-kosta-digitalni-meni-i-narucivanje-bih-2026' } },
  'guide-best-apps-bih': { template: 'guide', index: false, parent: 'guides', slugs: { bs: 'vodici/najbolje-aplikacije-za-narucivanje-bih-2026' } },
  'guide-pay-phone-fbih': { template: 'guide', index: false, parent: 'guides', slugs: { bs: 'vodici/moze-li-gost-platiti-mobitelom-u-fbih' } },
  'guide-hr-fiscal': { template: 'guide', index: false, parent: 'guides', slugs: { hr: 'vodici/fiskalizacija-racuna-u-hrvatskoj-2026' } },
};

export const routeIds = Object.keys(routes) as RouteId[];

/** The service pages, in the order they appear in navigation and on the home page. */
export const serviceIds = [
  'digital-menu',
  'languages',
  'ordering',
  'pickup',
  'daily-menu',
  'kitchen',
  'print-safety',
  'waiter',
  'waiter-ordering',
  'analytics',
  'stock',
  'loyalty',
  'reservations',
  'website',
  'onboarding',
  'till-basics',
  'till',
  'connections',
] as const satisfies readonly RouteId[];
export type ServiceId = (typeof serviceIds)[number];

/** Path with leading and trailing slash, e.g. /bs/digitalni-meni/ */
export function path(id: RouteId, lang: Lang): string {
  const slug = routes[id].slugs[lang];
  if (slug === undefined) throw new Error(`No ${lang} slug for route ${id}`);
  const p = `${languages[lang].prefix}/${slug}`.replace(/\/+$/, '');
  return `${p}/`;
}

export function url(id: RouteId, lang: Lang): string {
  return new URL(path(id, lang), brand.site).href;
}

/** Languages a route exists in (live languages with a slug). */
export function langsOf(id: RouteId): Lang[] {
  return liveLangs.filter((l) => routes[id].slugs[l] !== undefined);
}

/** hreflang alternates for a route: every language version plus x-default. */
export function alternates(id: RouteId): { hreflang: string; href: string }[] {
  if (!routes[id].index) return [];
  const list = langsOf(id).map((l) => ({ hreflang: languages[l].hreflang as string, href: url(id, l) }));
  // x-default: the English page; a page that exists only in other languages points to its first version.
  const fallback = routes[id].slugs[defaultLang] !== undefined ? defaultLang : langsOf(id)[0];
  if (fallback) list.push({ hreflang: 'x-default', href: url(id, fallback) });
  return list;
}

/** Breadcrumb trail from home to the page, skipping parents that do not exist in the language. */
export function trail(id: RouteId, lang: Lang): RouteId[] {
  const out: RouteId[] = [id];
  let p = routes[id].parent;
  while (p) {
    if (routes[p].slugs[lang] !== undefined) out.unshift(p);
    p = routes[p].parent;
  }
  if (out[0] !== 'home') out.unshift('home');
  return out;
}

/** Every page to build. */
export function allPages(): { id: RouteId; lang: Lang }[] {
  return routeIds.flatMap((id) => langsOf(id).map((lang) => ({ id, lang })));
}
