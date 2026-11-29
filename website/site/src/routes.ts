/**
 * Every route per language and its translation pairs. hreflang, the sitemap,
 * the language switcher and the build checks are all computed from this file.
 */
import { brand } from './brand';

export const languages = {
  en: { live: true, prefix: '', hreflang: 'en', htmlLang: 'en', ogLocale: 'en_US', label: 'English', short: 'EN' },
  bs: { live: true, prefix: '/bs', hreflang: 'bs', htmlLang: 'bs', ogLocale: 'bs_BA', label: 'Bosanski', short: 'BS' },
  // Ready for v2: add slugs to the routes below, add src/content/<lang>.ts, set live: true.
  hr: { live: false, prefix: '/hr', hreflang: 'hr', htmlLang: 'hr', ogLocale: 'hr_HR', label: 'Hrvatski', short: 'HR' },
  sr: { live: false, prefix: '/sr', hreflang: 'sr-Latn', htmlLang: 'sr-Latn', ogLocale: 'sr_RS', label: 'Srpski', short: 'SR' },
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
  | 'demo'
  | 'contact'
  | 'about'
  | 'privacy'
  | 'imprint'
  | 'thanks'
  | 'website-check';

export type Template = 'home' | 'service' | 'demo' | 'contact' | 'about' | 'legal' | 'thanks' | 'tool';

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
  home: { template: 'home', index: true, slugs: { en: '', bs: '' } },
  'digital-menu': { template: 'service', index: true, parent: 'home', slugs: { en: 'qr-menu', bs: 'digitalni-meni' } },
  languages: { template: 'service', index: true, parent: 'home', slugs: { en: 'multilingual-menu', bs: 'meni-na-vise-jezika' } },
  ordering: { template: 'service', index: true, parent: 'home', slugs: { en: 'order-from-the-table', bs: 'narucivanje-sa-stola' } },
  kitchen: { template: 'service', index: true, parent: 'home', slugs: { en: 'kitchen-display', bs: 'kuhinjski-ekran' } },
  waiter: { template: 'service', index: true, parent: 'home', slugs: { en: 'waiter-app', bs: 'aplikacija-za-konobare' } },
  analytics: { template: 'service', index: true, parent: 'home', slugs: { en: 'restaurant-analytics', bs: 'analitika-za-ugostitelje' } },
  reservations: { template: 'service', index: true, parent: 'home', slugs: { en: 'reservations', bs: 'rezervacije' } },
  website: { template: 'service', index: true, parent: 'home', slugs: { en: 'restaurant-website', bs: 'web-stranica-za-restoran' } },
  till: { template: 'service', index: true, parent: 'home', slugs: { en: 'till-and-fiscal-printer', bs: 'kasa-i-fiskalizacija' } },
  demo: { template: 'demo', index: true, parent: 'home', slugs: { en: 'demo', bs: 'demo' } },
  contact: { template: 'contact', index: true, parent: 'home', slugs: { en: 'book-a-demo', bs: 'kontakt' } },
  about: { template: 'about', index: true, parent: 'home', slugs: { en: 'about', bs: 'o-nama' } },
  privacy: { template: 'legal', index: true, parent: 'home', slugs: { en: 'privacy', bs: 'privatnost' } },
  imprint: { template: 'legal', index: true, parent: 'home', slugs: { en: 'imprint', bs: 'impresum' } },
  thanks: { template: 'thanks', index: false, parent: 'contact', slugs: { en: 'thanks', bs: 'hvala' } },
  // Free tools (the SEO plan's "tools" page group). The check itself runs in netlify/functions/.
  'website-check': { template: 'tool', index: true, parent: 'home', slugs: { en: 'tools/website-check', bs: 'alati/provjera-web-stranice' } },
};

export const routeIds = Object.keys(routes) as RouteId[];

/** The service pages, in the order they appear in navigation and on the home page. */
export const serviceIds = [
  'digital-menu',
  'languages',
  'ordering',
  'kitchen',
  'waiter',
  'analytics',
  'reservations',
  'website',
  'till',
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
  if (routes[id].slugs[defaultLang] !== undefined) list.push({ hreflang: 'x-default', href: url(id, defaultLang) });
  return list;
}

/** Every page to build. */
export function allPages(): { id: RouteId; lang: Lang }[] {
  return routeIds.flatMap((id) => langsOf(id).map((lang) => ({ id, lang })));
}
