/** JSON-LD builders. Everything comes from brand.ts, routes.ts and the visible copy. */
import { brand } from '../brand';
import { languages, liveLangs, url, type Lang, type RouteId } from '../routes';
import type { Faq } from '../content/types';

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
      availableLanguage: ['en', 'bs'],
    },
    foundingLocation: { '@type': 'Place', name: brand.builtIn[lang as 'en' | 'bs'] ?? brand.builtIn.en },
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
    description: brand.tagline[lang as 'en' | 'bs'] ?? brand.tagline.en,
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
