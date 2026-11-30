/**
 * Copy for the page groups added on web/content-v2: venue types, comparisons and guides.
 * One file per language in ./more/<lang>.ts; one file per guide and language in ./guides/<id>.<lang>.ts.
 */
import { guideIds, langsOf, routes, serviceIds, venueIds, competitorRouteIds, type GuideId, type Lang, type RouteId } from '../routes';
import type { GuidePage, MoreCopy } from './types';
import { copy } from './index';

const moreMods = import.meta.glob<Record<string, MoreCopy>>('./more/*.ts', { eager: true });
const guideMods = import.meta.glob<{ guide: GuidePage }>('./guides/*.ts', { eager: true });

export function more(lang: Lang): MoreCopy {
  const mod = moreMods[`./more/${lang}.ts`];
  const found = mod?.[lang];
  if (!found) throw new Error(`Missing src/content/more/${lang}.ts`);
  return found;
}

export function guide(id: GuideId, lang: Lang): GuidePage {
  const mod = guideMods[`./guides/${id.replace(/^guide-/, '')}.${lang}.ts`];
  if (!mod) throw new Error(`Missing src/content/guides/${id.replace(/^guide-/, '')}.${lang}.ts`);
  return mod.guide;
}

/** Guides that exist in a language, newest first. */
export function guidesIn(lang: Lang): GuideId[] {
  return guideIds
    .filter((g) => routes[g].slugs[lang] !== undefined)
    .sort((a, b) => guide(b, lang).published.localeCompare(guide(a, lang).published));
}

/** Name, h1, eyebrow and description of any page, for OG images, llms.txt and the .md twins. */
export function pageInfo(id: RouteId, lang: Lang): { name: string; h1: string; eyebrow: string; description: string; title: string } {
  if ((venueIds as readonly string[]).includes(id)) {
    const p = more(lang).venues[id as (typeof venueIds)[number]];
    return { name: p.name, h1: p.h1, eyebrow: p.eyebrow, description: p.meta.description, title: p.meta.title };
  }
  if ((competitorRouteIds as readonly string[]).includes(id)) {
    const p = more(lang).compare[id as (typeof competitorRouteIds)[number]];
    return { name: p.name, h1: p.h1, eyebrow: p.eyebrow, description: p.meta.description, title: p.meta.title };
  }
  if (id === 'compare') {
    const p = more(lang).compareHub;
    return { name: p.name, h1: p.h1, eyebrow: p.eyebrow, description: p.meta.description, title: p.meta.title };
  }
  if (id === 'guides') {
    const p = more(lang).guidesHub;
    return { name: p.name, h1: p.h1, eyebrow: p.eyebrow, description: p.meta.description, title: p.meta.title };
  }
  if ((guideIds as readonly string[]).includes(id)) {
    const p = guide(id as GuideId, lang);
    return { name: p.name, h1: p.h1, eyebrow: p.eyebrow, description: p.meta.description, title: p.meta.title };
  }
  const t = copy(lang);
  if (id === 'home') return { name: t.ui.breadcrumbHome, h1: t.home.hero.h1.join(''), eyebrow: t.home.hero.chip, description: t.home.meta.description, title: t.home.meta.title };
  if ((serviceIds as readonly string[]).includes(id)) {
    const s = t.services[id as (typeof serviceIds)[number]];
    return { name: s.name, h1: s.h1, eyebrow: s.eyebrow, description: s.meta.description, title: s.meta.title };
  }
  const page = (t as unknown as Record<string, { name: string; h1: string; meta: { description: string; title: string } }>)[id];
  return { name: page.name, h1: page.h1, eyebrow: page.name, description: page.meta.description, title: page.meta.title };
}

/** Links for the new page groups in one language (for the footer and hubs). */
export function groupLinks(lang: Lang) {
  const m = more(lang);
  const has = (id: RouteId) => langsOf(id).includes(lang);
  return {
    venues: { title: m.ui.groups.venues, items: venueIds.filter(has).map((id) => ({ id, name: m.venues[id].name })) },
    compare: {
      title: m.ui.groups.compare,
      items: [{ id: 'compare' as RouteId, name: m.compareHub.name }, ...competitorRouteIds.filter(has).map((id) => ({ id: id as RouteId, name: m.compare[id].name }))],
    },
    guides: { title: m.ui.groups.guides, items: has('guides') ? [{ id: 'guides' as RouteId, name: m.guidesHub.name }] : [] },
  };
}
