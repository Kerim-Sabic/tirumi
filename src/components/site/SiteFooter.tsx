import { Link } from 'react-router-dom';
import { useClassicSite, useSiteT } from '@/lib/site-i18n';
import { menuPath, type Venue } from '@/lib/venues';
import { rcopy } from '@/lib/reservation-copy';
import { RESERVE_PATH } from '@/lib/seo/reservations';
import { Container } from './SiteSection';

const SiteFooter = ({ venue, reservations = false }: { venue: Venue; reservations?: boolean }) => {
  const { st, line, locale } = useSiteT();
  const { facts, marks, sections } = useClassicSite();
  const linkClass = 'text-[15px] text-ls-cream/80 transition-colors hover:text-ls-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ls-sage focus-visible:ring-offset-2 focus-visible:ring-offset-ls-forest rounded-sm';
  return (
    <footer className="bg-ls-forest pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-16 text-ls-cream sm:pt-20">
      <Container>
        <div className="grid gap-12 border-b border-ls-cream/10 pb-12 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-5">
            {marks.light ? (
              <img src={marks.light.src} alt={venue.name} width={marks.light.width} height={marks.light.height} loading="lazy" decoding="async" className="h-5 w-auto" />
            ) : (
              <p dir="auto" className="font-serif text-[26px] font-medium leading-none text-ls-cream rtl:font-semibold">{venue.name}</p>
            )}
            {st('tagline') && <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.26em] text-ls-sage rtl:text-[13px] rtl:tracking-normal">{st('tagline')}</p>}
            {facts.length > 0 && (
              <p className="mt-6 max-w-[22rem] text-[14px] leading-[1.7] text-ls-cream/60">
                {facts.map(line).join(' · ')}
              </p>
            )}
          </div>
          <address className="not-italic lg:col-span-4">
            <p className="text-[15px] leading-[1.7] text-ls-cream/80">
              {venue.address}
              <br />
              {venue.city}
            </p>
            {venue.phone && <a href={`tel:${venue.phoneHref}`} dir="ltr" className={`mt-3 inline-block ${linkClass}`}>{venue.phone}</a>}
          </address>
          <nav aria-label={st('footer_nav')} className="lg:col-span-3">
            <ul className="space-y-3">
              <li><Link to={menuPath(venue.slug)} className={linkClass}>{st('footer_menu')}</Link></li>
              {/* Only while the restaurant takes requests online (Admin → Reservations). */}
              {reservations && <li><Link to={RESERVE_PATH} data-testid="reserve-link" className={linkClass}>{rcopy('title', locale)}</Link></li>}
              {sections.story && <li><a href="#story" className={linkClass}>{st('nav_story')}</a></li>}
              {sections.visit && <li><a href="#visit" className={linkClass}>{st('nav_visit')}</a></li>}
              <li><Link to="/privacy/" className={linkClass}>{st('footer_privacy')}</Link></li>
            </ul>
          </nav>
        </div>
        <p className="pt-8 text-[13px] text-ls-cream/60">{st('footer_rights', { year: new Date().getFullYear() })}</p>
      </Container>
    </footer>
  );
};

export default SiteFooter;
