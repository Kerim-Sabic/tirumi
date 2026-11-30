/** JSON-LD builders. Everything comes from brand.ts, routes.ts and the visible copy. */
import { brand } from '../brand';
import { languages, liveLangs, url, type Lang, type RouteId } from '../routes';
import type { Faq, Source } from '../content/types';

const ORG_ID = `${brand.site}/#organization`;
const SITE_ID = `${brand.site}/#website`;
const APP_ID = `${brand.site}/#software`;

export function organization(lang: Lang) {
  return {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: brand.name,
    legalName: brand.company.legalName,
    url: `${brand.site}/`,
    logo: { '@type': 'ImageObject', url: `${brand.site}/logo-512.png`, width: 512, height: 512 },
    email: brand.contact.email,
    telephone: brand.contact.phone.replace(/\s+/g, ''),
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'sales',
      email: brand.contact.email,
      telephone: brand.contact.phone.replace(/\s+/g, ''),
      availableLanguage: liveLangs.map((l) => languages[l].hreflang),
    },
    foundingLocation: { '@type': 'Place', name: brand.builtIn[lang] ?? brand.builtIn.en },
    ...(brand.sameAs.length ? { sameAs: brand.sameAs } : {}),
  };
}

export function website(lang: Lang) {
  return {
    '@type': 'WebSite',
    '@id': SITE_ID,
    name: brand.name,
    url: `${brand.site}/`,
    inLanguage: liveLangs.map((l) => languages[l].hreflang),
    publisher: { '@id': ORG_ID },
    description: brand.tagline[lang] ?? brand.tagline.en,
  };
}

/** No aggregateRating or review: there are no real reviews yet (PLAN rule). No offers: prices not set. */
export function softwareApp(lang: Lang, description: string) {
  return {
    '@type': 'SoftwareApplication',
    '@id': APP_ID,
    name: brand.name,
    applicationCategory: 'BusinessApplication',
    applicationSubCategory: 'Restaurant ordering and management',
    operatingSystem: 'Web browser',
    url: url('home', lang),
    description,
    inLanguage: languages[lang].hreflang,
    publisher: { '@id': ORG_ID },
  };
}

export function breadcrumbs(items: { name: string; id: RouteId }[], lang: Lang) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      item: url(it.id, lang),
    })),
  };
}

export function faqPage(items: Faq[], pageUrl: string, lang: Lang) {
  return {
    '@type': 'FAQPage',
    '@id': `${pageUrl}#faq`,
    inLanguage: languages[lang].hreflang,
    mainEntity: items.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

export function webPage(pageUrl: string, name: string, description: string, lang: Lang) {
  return {
    '@type': 'WebPage',
    '@id': `${pageUrl}#webpage`,
    url: pageUrl,
    name,
    description,
    inLanguage: languages[lang].hreflang,
    isPartOf: { '@id': SITE_ID },
  };
}

export function graph(nodes: object[]) {
  return { '@context': 'https://schema.org', '@graph': nodes };
}

/** A guide: TechArticle for legal guides, Article otherwise. Author, dates and language match the visible page. */
export function article(opts: {
  kind: 'legal' | 'buyer';
  pageUrl: string;
  headline: string;
  description: string;
  lang: Lang;
  published: string;
  modified: string;
  sources: Source[];
  about?: string[];
}) {
  return {
    '@type': opts.kind === 'legal' ? 'TechArticle' : 'Article',
    '@id': `${opts.pageUrl}#article`,
    headline: opts.headline,
    description: opts.description,
    inLanguage: languages[opts.lang].hreflang,
    datePublished: opts.published,
    dateModified: opts.modified,
    author: { '@type': 'Person', name: brand.author.name, jobTitle: brand.author.jobTitle[opts.lang], worksFor: { '@id': ORG_ID } },
    publisher: { '@id': ORG_ID },
    mainEntityOfPage: { '@id': `${opts.pageUrl}#webpage` },
    isPartOf: { '@id': SITE_ID },
    citation: opts.sources.map((s) => ({ '@type': 'CreativeWork', name: s.title, url: s.url })),
    ...(opts.about?.length ? { about: opts.about.map((a) => ({ '@type': 'Thing', name: a })) } : {}),
  };
}

/** A list of links (hubs). */
export function itemList(pageUrl: string, items: { name: string; url: string }[]) {
  return {
    '@type': 'ItemList',
    '@id': `${pageUrl}#list`,
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, url: it.url })),
  };
}
