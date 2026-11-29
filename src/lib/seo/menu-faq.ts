/**
 * More of the questions people ask before they go — is there a kids' menu,
 * do they serve breakfast, what does a burger cost — answered from the live
 * menu at build time, for a venue's home page. The wording is the pack's
 * (`menuQuestions` in its seo part, ./venue-seo.ts).
 *
 * Only what the menu says: a question is asked only when the section it is
 * about exists, a price range is the real lowest and highest price in it,
 * and a dish is named only if it is on the menu. "Vegetarian" is said only of
 * dishes the menu marks so (dietary_tags); nothing is inferred from a name.
 *
 * The build computes them once (scripts/seo-prerender.ts) and writes them
 * twice: into the prerendered home pages and their FAQPage data, and into
 * /site-facts.json, which the live home page reads (useSiteFacts in
 * ./site-facts.ts) so the page a person sees, the page a crawler sees and
 * the structured data say the same words. One function makes them.
 *
 * Pure, relative imports only: the build imports this module outside the app.
 */
import type { Locale } from '../i18n';
import { CURATED_SIGNATURES } from '../../components/site/signature-list';
import type { SeoMenu, SeoMenuItem } from './menu-data';
import { kmPrice, listOf } from './page-copy';
import type { Venue } from '../../../restaurants/types';
import type { MenuQuestion } from '../../../restaurants/types-seo';
import pack from '../../../restaurants/active/pack';
import { venueSeo } from './venue-seo';

export interface FaqEntry { q: string; a: string }
/** The questions in each language, in the order the page shows them. */
export type MenuFaq = Record<Locale, FaqEntry[]>;

const range = (items: SeoMenuItem[], locale: Locale): string => {
  const prices = items.map((i) => i.price);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  return lo === hi ? kmPrice(lo, locale) : `${kmPrice(lo, locale).replace(' KM', '')}–${kmPrice(hi, locale)}`;
};

/** Up to three names, in menu order. */
const some = (items: SeoMenuItem[], locale: Locale) => listOf(items.slice(0, 3).map((i) => i.names[locale]), locale);

type Asked = MenuQuestion;

/** A question of the venue's, its {n}, {range} and {names} filled in. */
function ask(venue: Venue, asked: Asked, locale: Locale, n: number, range: string, names: string): FaqEntry {
  const { q, a } = venueSeo(venue).menuQuestions[asked][locale];
  const fill = (t: string) => t.split('{n}').join(String(n)).split('{range}').join(range).split('{names}').join(names);
  return { q: fill(q), a: fill(a) };
}

const sectionItems = (menu: SeoMenu, test: RegExp) =>
  menu.categories.flatMap((c) => c.sections.filter((s) => test.test(s.names.en)).flatMap((s) => s.items));
const categoryItems = (menu: SeoMenu, test: RegExp) =>
  menu.categories.filter((c) => test.test(c.names.en)).flatMap((c) => c.sections.flatMap((s) => s.items));

/** The questions the live menu can answer, in all three languages; none when there is no menu. */
export function menuFaq(menu: SeoMenu | null, venue: Venue = pack.venues[pack.defaultVenue]): MenuFaq {
  const out: MenuFaq = { en: [], bs: [], ar: [] };
  if (!menu) return out;
  const all = menu.categories.flatMap((c) => c.sections.flatMap((s) => s.items));
  const byId = new Map(all.map((i) => [i.id, i]));
  const signatures = CURATED_SIGNATURES.map((d) => byId.get(d.id)).filter((i): i is SeoMenuItem => !!i);
  const groups: [Asked, SeoMenuItem[]][] = [
    ['signatures', signatures],
    ['breakfast', sectionItems(menu, /^breakfast$/i)],
    ['kids', sectionItems(menu, /^kids/i)],
    ['pizza', categoryItems(menu, /pizza/i)],
    ['burger', sectionItems(menu, /^burgers?$/i)],
    ['coffee', sectionItems(menu, /^coffee$/i)],
    ['cake', categoryItems(menu, /^desserts?$/i)],
    ['vegetarian', all.filter((i) => i.dietaryTags.includes('vegetarian'))],
  ];
  for (const [asked, items] of groups) {
    if (!items.length) continue;
    for (const locale of ['en', 'bs', 'ar'] as Locale[]) {
      // The signatures with their prices; the rest by name, up to three.
      const names = asked === 'signatures'
        ? listOf(items.map((i) => `${i.names[locale]} (${kmPrice(i.price, locale)})`), locale)
        : some(items, locale);
      out[locale].push(ask(venue, asked, locale, items.length, range(items, locale), names));
    }
  }
  return out;
}

/** Where the build leaves them for the live home page (scripts/seo-prerender.ts). */
export const SITE_FACTS_PATH = '/site-facts.json';

let known: MenuFaq | null = null;
const listeners = new Set<() => void>();

/**
 * The menu's questions as this build or this page has them: set by the build
 * from the menu it read, and in the app once /site-facts.json has arrived
 * (./site-facts.ts). Null until then, and the page asks none of them.
 */
export const siteFacts = (): MenuFaq | null => known;

export function setSiteFacts(facts: MenuFaq | null): void {
  known = facts;
  listeners.forEach((l) => l());
}

export function onSiteFacts(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Accepts only the shape the build writes: three lists of question and answer. */
export function parseSiteFacts(data: unknown): MenuFaq | null {
  const ok = (list: unknown) => Array.isArray(list)
    && list.every((e) => e && typeof (e as FaqEntry).q === 'string' && typeof (e as FaqEntry).a === 'string');
  const d = data as Partial<MenuFaq> | null;
  return d && ok(d.en) && ok(d.bs) && ok(d.ar) ? { en: d.en as FaqEntry[], bs: d.bs as FaqEntry[], ar: d.ar as FaqEntry[] } : null;
}
