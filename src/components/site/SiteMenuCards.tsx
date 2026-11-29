import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useClassicSite, useSiteT } from '@/lib/site-i18n';
import type { Venue } from '@/lib/venues';
import Reveal from './Reveal';
import SiteImage from './SiteImage';
import { Container, SectionHeading } from './SiteSection';
import { menuPath } from '@/lib/venues';
import { categoryHref } from './signature-dishes';

/**
 * The ways into the menu, one card per category the pack names
 * (restaurants/<id>/site.ts, `menuCards`). Wide cards stacked on a phone; on
 * a larger screen, tall arches. `phonePhoto`: the card is 4:3 on a phone and
 * shows the middle of the tall photograph (object-position 50% 62%); the
 * phone downloads just that part. A card without a photograph is set in type
 * on the venue's ink. A venue that names no categories gets one way in: the
 * whole menu, as a band.
 */
const SiteMenuCards = ({ venue }: { venue: Venue }) => {
  const { st } = useSiteT();
  const { menuCards } = useClassicSite();
  if (menuCards.length === 0) return <MenuBand venue={venue} />;
  return (
    <section id="menu" aria-labelledby="menu-title" className="scroll-mt-20 py-20 sm:py-32 lg:py-40">
      <Container>
        <SectionHeading id="menu-title" eyebrow={st('menu_eyebrow')} title={st('menu_title')} lead={st('menu_sub')} align="center" className="max-w-[44rem]" />
        <ul className={`mt-14 grid gap-5 sm:mt-16 sm:gap-5 lg:gap-8 ${menuCards.length >= 3 ? 'sm:grid-cols-3' : menuCards.length === 2 ? 'sm:grid-cols-2' : ''}`}>
          {menuCards.map((c, i) => {
            const title = st(c.title);
            const desc = st(c.desc);
            return (
              <Reveal as="li" key={c.category} delay={i * 0.08}>
                <Link
                  to={categoryHref(c.category, venue.slug)}
                  aria-label={st('menu_open', { name: title })}
                  className="group relative block aspect-[4/3] overflow-hidden rounded-[28px] bg-ls-sand shadow-[0_30px_60px_-40px_rgba(35,46,40,0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ls-sage-deep focus-visible:ring-offset-4 focus-visible:ring-offset-ls-cream ls-arch-card sm:aspect-[3/4.4]"
                >
                  {c.photo ? (
                  <SiteImage
                    fill
                    name={c.photo}
                    phone={c.phonePhoto}
                    phoneSizes="calc(100vw - 2.5rem)"
                    alt=""
                    sizes="(min-width: 1240px) 380px, (min-width: 640px) 31vw, 100vw"
                    className="object-[50%_62%] transition-transform [transition-duration:1400ms] ease-out group-hover:scale-[1.04]"
                  />
                  ) : (
                    <span aria-hidden className="absolute inset-0 bg-ls-forest bg-gradient-to-b from-ls-sage/35 to-transparent to-70%" />
                  )}
                  <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-ls-forest/80 via-ls-forest/15 via-45% to-transparent" />
                  <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6 sm:p-7">
                    <span className="min-w-0">
                      <span className="block font-serif text-[30px] font-medium leading-none text-ls-cream rtl:font-semibold rtl:leading-tight lg:text-[34px]">{title}</span>
                      {desc && <span className="mt-2.5 block text-[14px] leading-snug text-ls-cream/85">{desc}</span>}
                    </span>
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ls-cream/15 text-ls-cream backdrop-blur-md transition-colors duration-300 group-hover:bg-ls-cream group-hover:text-ls-forest" aria-hidden>
                      <ArrowRight className="h-[18px] w-[18px] rtl:-scale-x-100" />
                    </span>
                  </span>
                </Link>
              </Reveal>
            );
          })}
        </ul>
      </Container>
    </section>
  );
};

/** The whole menu as one way in, on the venue's ink: its title, a line, the button. */
const MenuBand = ({ venue }: { venue: Venue }) => {
  const { st } = useSiteT();
  return (
    <section id="menu" aria-labelledby="menu-title" className="scroll-mt-20 py-20 sm:py-28 lg:py-32">
      <Container>
        <Reveal>
          <div className="relative isolate overflow-hidden rounded-[28px] bg-ls-forest px-6 py-14 text-center text-ls-cream sm:rounded-[36px] sm:px-12 sm:py-20 lg:py-24">
            <span aria-hidden className="pointer-events-none absolute -bottom-1/2 left-1/2 -z-10 h-[140%] w-[110%] -translate-x-1/2 rounded-[50%] bg-ls-sage/[0.16]" />
            <SectionHeading id="menu-title" tone="dark" eyebrow={st('menu_eyebrow')} title={st('menu_title')} lead={st('menu_sub')} align="center" className="max-w-[40rem]" />
            <Link
              to={menuPath(venue.slug)}
              className="group mt-10 inline-flex h-[56px] items-center gap-2.5 rounded-full bg-ls-cream pe-6 ps-7 text-[16px] font-semibold text-ls-forest transition-colors hover:bg-ls-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ls-sage focus-visible:ring-offset-2 focus-visible:ring-offset-ls-forest"
            >
              {st('hero_cta')}
              <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" aria-hidden />
            </Link>
          </div>
        </Reveal>
      </Container>
    </section>
  );
};

export default SiteMenuCards;
