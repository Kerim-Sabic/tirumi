import { createContext, useContext, useMemo } from 'react';
import { useLanguageStore } from '@/lib/i18n';
import { classicOf, siteT, type SiteKey } from '@/lib/site-copy';
import type { ClassicLine, ClassicSite } from '../../restaurants/types-site';

export { SITE_STRINGS, siteT, type SiteKey } from '@/lib/site-copy';

/**
 * Which venue's website the page is: its words are that venue's. A page
 * outside one reads the pack's default venue's.
 */
export const SiteVenueContext = createContext<string | undefined>(undefined);

/**
 * The website's words in the guest's language, reactively.
 *
 * The translator is `st`, not `t`: src/lib/i18n.test.ts checks that every
 * literal key passed to a function named `t` exists in the menu's table, and
 * these keys live here instead.
 */
export function useSiteT() {
  const locale = useLanguageStore((s) => s.locale);
  const venueSlug = useContext(SiteVenueContext);
  return useMemo(() => ({
    locale,
    rtl: locale === 'ar',
    st: (key: SiteKey, vars?: Record<string, string | number>) => siteT(key, locale, vars, venueSlug),
    /** A line that is a key of the copy or the venue's own words written out. */
    line: (l: ClassicLine) => (typeof l === 'string' ? siteT(l, locale, undefined, venueSlug) : l[locale] || l.en),
  }), [locale, venueSlug]);
}

/** The 'classic' website of the venue the page is: its sections, photographs and marks (restaurants/<id>/site.ts). */
export function useClassicSite(): ClassicSite {
  const venueSlug = useContext(SiteVenueContext);
  return classicOf(venueSlug);
}
