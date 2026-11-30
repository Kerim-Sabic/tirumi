import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import SiteHeader from '@/components/site/SiteHeader';
import SiteHero from '@/components/site/SiteHero';
import SiteStory from '@/components/site/SiteStory';
import SiteSignatures from '@/components/site/SiteSignatures';
import SiteMenuCards from '@/components/site/SiteMenuCards';
import SiteReserve, { SiteReserveFloat } from '@/components/site/SiteReserve';
import SiteOrderSteps from '@/components/site/SiteOrderSteps';
import SitePromise from '@/components/site/SitePromise';
import SiteFaq from '@/components/site/SiteFaq';
import SiteVisit from '@/components/site/SiteVisit';
import SiteFooter from '@/components/site/SiteFooter';
import SiteDailyMenu from './SiteDailyMenu';
import SitePickup from '@/features/pickup/SitePickup';
import { useLanguageStore, type Locale } from '@/lib/i18n';
import { SiteVenueContext, siteT, useSiteT, type SiteKey } from '@/lib/site-i18n';
import { classicOf } from '@/lib/site-copy';
import { HOME_VENUE } from '@/lib/home-venue';
import type { ClassicPalette } from '../../../restaurants/types-site';
import { usePageMeta } from '@/lib/seo/page-meta';
import { homeGraph, LOCALES, sitePath } from '@/lib/seo/structured-data';
import { orderingCopy } from '@/lib/seo/ordering';
import { useMenuOnly } from '@/hooks/useMenuOnly';
import { useReservationsOffered } from '@/hooks/useReservationsOffered';
import { DEFAULT_VENUE, VENUES } from '@/lib/venues';
import { dropPoster } from '@/lib/seo/poster';
import { useSiteFacts } from '@/lib/seo/site-facts';
import './site.css';

const ALTERNATES: Record<string, string> = { ...Object.fromEntries(LOCALES.map((l) => [l, sitePath(l)])), 'x-default': '/' };

/** "#7e9b79" as the "126 155 121" a --ls-* colour holds (tailwind.site.config.ts). */
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');

/** The venue's colours as the custom properties the website's utilities read; none where the pack keeps the template's own. */
function paletteVars(palette: ClassicPalette | undefined): Record<string, string> {
  if (!palette) return {};
  return {
    '--ls-cream': rgb(palette.cream), '--ls-paper': rgb(palette.paper), '--ls-sand': rgb(palette.sand),
    '--ls-forest': rgb(palette.forest), '--ls-forest-soft': rgb(palette.forestSoft), '--ls-sage': rgb(palette.sage),
    '--ls-sage-deep': rgb(palette.sageDeep), '--ls-grey': rgb(palette.grey),
  };
}

/**
 * The 'classic' website — what `/` shows for a venue drawn 'classic'
 * (restaurants/types.ts, VenueLook), the warm café template.
 *
 * Everything that is the venue's comes from its pack: its words, which parts
 * the page has, its photographs and colours (restaurants/<id>/site.ts), and
 * its public facts (address, phone, hours, socials, from restaurants/<id>/
 * pack.ts), so a fact that is not known yet simply does not appear. The menu
 * stays its own app under /menu/<venue>; everything here links into it
 * rather than duplicating it.
 *
 * Each language has its own address — / (English), /bs and /ar — so search
 * engines can index all three and a shared link opens in the language it was
 * sent in. Switching language moves to that language's address.
 */
const SiteHome = ({ venueSlug = DEFAULT_VENUE, locale: pathLocale }: { venueSlug?: string; locale?: Locale }) => {
  const venue = VENUES[venueSlug] ?? VENUES[DEFAULT_VENUE];
  const site = classicOf(venue.slug);
  const { locale } = useSiteT();
  // This venue's words (the sections below read them from SiteVenueContext).
  const st = (key: SiteKey) => siteT(key, locale, undefined, venue.slug);
  const navigate = useNavigate();

  // Before the first paint, so /bs never flashes English.
  useLayoutEffect(() => {
    if (pathLocale && useLanguageStore.getState().locale !== pathLocale) useLanguageStore.getState().setLocale(pathLocale);
  }, [pathLocale]);

  const settled = useRef(false);
  useEffect(() => {
    // The first render follows the address; after that the address follows the language,
    // on this venue's own site (another venue's page here is one address, /<slug>).
    if (!settled.current) { settled.current = true; return; }
    if (venue.slug !== HOME_VENUE) return;
    const target = sitePath(locale);
    if (window.location.pathname !== target) navigate(`${target}${window.location.hash}`, { replace: true });
  }, [locale, navigate, venue.slug]);

  const shownLocale = pathLocale && !settled.current ? pathLocale : locale;
  // While the restaurant shows its menu only, the site promises no ordering
  // from the table (src/lib/seo/ordering.ts). Not before it knows which.
  const ordering = useMenuOnly() === false;
  // Nor a table asked for online, while the restaurant takes no requests there (src/lib/seo/reservations.ts).
  const reservations = useReservationsOffered(venue.slug);
  // And what the live menu answered at the last publish (src/lib/seo/menu-faq.ts), once it is here: SiteFaq asks the same.
  const facts = useSiteFacts();
  const jsonLd = useMemo(() => homeGraph(venue, shownLocale, ordering, reservations, facts), [venue, shownLocale, ordering, reservations, facts]);
  usePageMeta({
    title: st('seo_title'), description: st(orderingCopy('seo_description', ordering)),
    path: sitePath(shownLocale), locale: shownLocale, alternates: ALTERNATES, jsonLd,
  });

  // In-page anchors glide (unless the visitor asked for less motion — the
  // CSS checks), and only while the website is on screen.
  // The venue's colours reach the page behind it too (the overscroll on iOS).
  const colours = useMemo(() => paletteVars(site.palette), [site.palette]);
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('site-smooth');
    for (const [name, value] of Object.entries(colours)) root.style.setProperty(name, value);
    // Leaving for another page: the first screen's poster, were it still there, goes too.
    return () => {
      root.classList.remove('site-smooth');
      for (const name of Object.keys(colours)) root.style.removeProperty(name);
      dropPoster();
    };
  }, [colours]);
  const on = site.sections;

  return (
    <SiteVenueContext.Provider value={venue.slug}>
      <div className="site-root" style={colours as CSSProperties}>
        <SiteHeader venue={venue} reservations={reservations && on.reserve} />
        <main id="main" tabIndex={-1} className="outline-none">
          <SiteHero venue={venue} ordering={ordering && on.order} reservations={reservations && on.reserve} />
          <SiteDailyMenu venue={venue} />
          {ordering && <SitePickup />}
          {on.story && <SiteStory />}
          {on.signatures && <SiteSignatures venue={venue} />}
          {on.menu && <SiteMenuCards venue={venue} />}
          {on.reserve && <SiteReserve venue={venue} open={reservations} />}
          {ordering && on.order && <SiteOrderSteps />}
          {on.promise && <SitePromise />}
          {on.faq && <SiteFaq venue={venue} ordering={ordering} reservations={reservations} />}
          {on.visit && <SiteVisit venue={venue} />}
        </main>
        <SiteFooter venue={venue} reservations={reservations && on.reserve} />
        <SiteReserveFloat open={reservations && on.reserve} />
      </div>
    </SiteVenueContext.Provider>
  );
};

export default SiteHome;
