import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, CalendarClock, Clock, MapPin, Phone } from 'lucide-react';
import { easeEnter } from '@/lib/motion';
import { useClassicSite, useSiteT } from '@/lib/site-i18n';
import { openingDays } from './opening-days';
import { orderingCopy } from '@/lib/seo/ordering';
import { RESERVE_PATH } from '@/lib/seo/reservations';
import { rcopy } from '@/lib/reservation-copy';
import { menuPath, type Venue } from '@/lib/venues';
import { siteImage, siteSrc, siteSrcSet } from './site-image-data';
import { dropPoster } from '@/lib/seo/poster';

/**
 * Art direction, in three layouts:
 *  - phones: a portrait photograph filling the screen, dishes at the top and
 *    the words over the calm linen below;
 *  - tablets (640–1023px): the landscape photograph as a band, cropped to the
 *    dishes, with the words beneath it — a portrait crop at these widths put
 *    the headline across the burger;
 *  - from 1024px: the landscape photograph full-bleed, words on its empty side.
 * index.html preloads the same two candidates on `/` with the same media
 * queries, so the hero is in flight before this code has even downloaded.
 */
export const HERO_WIDE_MEDIA = '(min-width: 640px)';

const enter = (delay: number) => ({
  initial: { opacity: 0, y: 18 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.9, ease: easeEnter, delay },
});

/**
 * `ordering`: whether the table takes orders now (src/lib/seo/ordering.ts).
 * `reservations`: whether a table can be asked for online now; then the second
 * button is "Reserve a table" (src/lib/seo/reservations.ts), and "Find us"
 * stays one tap away in the header and at the foot of the page.
 */
const SiteHero = (props: { venue: Venue; ordering: boolean; reservations?: boolean }) => {
  const { photos } = useClassicSite();
  return photos.heroWide && photos.heroTall
    ? <PhotoHero {...props} wideName={photos.heroWide} tallName={photos.heroTall} />
    : <TypeHero {...props} />;
};

/** The first screen with the venue's photograph (wide from 640px, tall on a phone). */
const PhotoHero = ({ venue, ordering, reservations = false, wideName, tallName }: {
  venue: Venue; ordering: boolean; reservations?: boolean; wideName: string; tallName: string;
}) => {
  const { st, line, locale } = useSiteT();
  const { facts } = useClassicSite();
  const second = 'inline-flex h-[52px] items-center gap-2 rounded-full border border-ls-forest/20 bg-ls-cream/60 px-4 text-[14.5px] font-semibold sm:px-5 sm:text-[15px] text-ls-forest backdrop-blur-sm transition-colors hover:border-ls-forest/40 hover:bg-ls-cream focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ls-sage-deep focus-visible:ring-offset-2 focus-visible:ring-offset-ls-cream';
  const wide = siteImage(wideName, venue.slug);
  const tall = siteImage(tallName, venue.slug);
  const [loaded, setLoaded] = useState(false);

  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate flex min-h-[max(100svh,600px)] flex-col justify-end overflow-hidden bg-ls-cream sm:min-h-0 sm:justify-start lg:h-[clamp(640px,56.25vw,100svh)] lg:justify-center xl:h-[100svh] xl:max-h-[1100px] xl:min-h-[640px]"
    >
      <div className="absolute inset-0 -z-10 sm:relative sm:inset-auto sm:z-0 sm:aspect-[16/10] sm:w-full lg:absolute lg:inset-0 lg:-z-10 lg:aspect-auto">
        <picture>
          <source media={HERO_WIDE_MEDIA} srcSet={siteSrcSet(wideName, venue.slug)} sizes="100vw" width={wide.width} height={wide.height} />
          <img
            src={siteSrc(tallName, 720, venue.slug)}
            srcSet={siteSrcSet(tallName, venue.slug)}
            sizes="100vw"
            alt={st('hero_alt')}
            width={tall.width}
            height={tall.height}
            loading="eager"
            decoding="async"
            {...({ fetchpriority: 'high' } as Record<string, string>)}
            // The photograph the page's HTML came with (src/lib/seo/poster.ts) has done its work.
            onLoad={() => { setLoaded(true); dropPoster(); }}
            className="absolute inset-0 h-full w-full object-cover object-[50%_0%] rtl:-scale-x-100 sm:object-[88%_50%] lg:object-[100%_50%]"
            style={loaded ? undefined : { backgroundColor: '#EFE9DD' }}
          />
        </picture>

        {/* A cream veil where the words sit, so they stay legible over any
            crop of the photograph; the photo itself keeps its full colour.
            On a tablet the words sit below the photo, which just fades out.
            On a narrow or short phone the words start higher, so the veil does too. */}
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-t from-ls-cream from-[18%] via-ls-cream/80 via-[40%] to-transparent to-[62%] max-[389px]:via-[50%] max-[389px]:to-[74%] [@media(max-height:700px)]:via-[52%] [@media(max-height:700px)]:to-[76%] sm:from-ls-cream sm:from-0% sm:via-ls-cream/0 sm:via-[22%] sm:to-transparent sm:to-100% lg:bg-gradient-to-r lg:from-ls-cream/95 lg:from-[8%] lg:via-ls-cream/60 lg:via-[34%] lg:to-transparent lg:to-[58%] lg:rtl:bg-gradient-to-l"
        />
      </div>

      <div className="mx-auto w-full max-w-[1240px] px-5 pb-[max(2.75rem,calc(env(safe-area-inset-bottom)+1.5rem))] pt-32 sm:px-8 sm:pb-20 sm:pt-4 lg:pb-0 lg:pt-20">
        <div className="max-w-[35rem] lg:max-w-[26rem] xl:max-w-[35rem]">
          <motion.p {...enter(0.05)} className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.26em] text-ls-sage-deep rtl:tracking-normal">
            <span className="h-px w-7 bg-ls-sage-deep/60" aria-hidden />
            <span>{st('tagline')} · {st('city')}</span>
          </motion.p>
          <motion.h1
            id="hero-title"
            {...enter(0.12)}
            className="mt-5 font-serif text-[2.6rem] max-[389px]:text-[2.25rem] [@media(max-height:700px)]:text-[2.25rem] font-medium leading-[1.04] tracking-[-0.015em] text-ls-forest text-balance sm:text-[3.4rem] lg:text-[clamp(3.5rem,5.4vw,5.25rem)] rtl:lg:text-[clamp(3.25rem,4.8vw,4.6rem)] rtl:font-semibold rtl:leading-[1.3] rtl:tracking-normal"
          >
            {st('hero_title')}
          </motion.h1>
          <motion.p {...enter(0.2)} className="mt-5 max-w-[30rem] text-[15.5px] leading-[1.65] text-ls-grey sm:text-[17px] lg:mt-6 lg:text-[18px]">
            {st(orderingCopy('hero_sub', ordering))}
          </motion.p>
          <motion.div {...enter(0.28)} className="mt-7 flex flex-wrap items-center gap-2.5 sm:gap-3 lg:mt-9">
            <Link
              to={menuPath(venue.slug)}
              className="group inline-flex h-[52px] items-center gap-2 rounded-full bg-ls-forest pe-4 ps-5 text-[14.5px] font-semibold sm:gap-2.5 sm:pe-5 sm:ps-6 sm:text-[15px] text-ls-cream shadow-[0_14px_30px_-14px_rgba(35,46,40,0.7)] transition-colors hover:bg-ls-forest-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ls-sage-deep focus-visible:ring-offset-2 focus-visible:ring-offset-ls-cream"
            >
              {st('hero_cta')}
              <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" aria-hidden />
            </Link>
            {reservations ? (
              <Link to={RESERVE_PATH} data-testid="reserve-link" className={second}>
                <CalendarClock className="h-4 w-4 text-ls-sage-deep" aria-hidden />
                {rcopy('title', locale)}
              </Link>
            ) : (
              <a href="#visit" className={second}>
                <MapPin className="h-4 w-4 text-ls-sage-deep" aria-hidden />
                {st('hero_find')}
              </a>
            )}
          </motion.div>
          {facts.length > 0 && (
            <motion.ul {...enter(0.36)} className="mt-10 hidden items-center gap-x-6 gap-y-2 text-[13px] font-medium text-ls-forest/75 lg:flex">
              {facts.map((k) => (
                <li key={line(k)} className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 rotate-45 bg-ls-sage" aria-hidden />
                  {line(k)}
                </li>
              ))}
            </motion.ul>
          )}
        </div>
      </div>
    </section>
  );
};

/**
 * The first screen of a venue with no photograph for it: set in type on its
 * own colours. The name is the headline, large, and beside it (below it on a
 * phone) an arched card with what a guest wants first: when it is open,
 * where it is, how to call. Every line is a fact of the pack; a fact it does
 * not have is left out.
 */
const TypeHero = ({ venue, ordering, reservations = false }: { venue: Venue; ordering: boolean; reservations?: boolean }) => {
  const { st, line, locale } = useSiteT();
  const { facts } = useClassicSite();
  // No photograph to wait for: the first screen's poster, were there one, may go.
  useEffect(() => { dropPoster(); }, []);
  const eyebrow = [st('tagline'), st('city')].filter(Boolean).join(' · ');
  const hours = venue.hours ?? [];
  const second = 'inline-flex h-[52px] items-center gap-2 rounded-full border border-ls-forest/20 px-4 text-[14.5px] font-semibold sm:px-5 sm:text-[15px] text-ls-forest transition-colors hover:border-ls-forest/40 hover:bg-ls-forest/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ls-sage-deep focus-visible:ring-offset-2 focus-visible:ring-offset-ls-cream';

  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden bg-ls-cream">
      {/* A wide, soft circle of the venue's accent behind the words. */}
      <span
        aria-hidden
        className="pointer-events-none absolute -end-[38vw] -top-[22vw] -z-10 h-[96vw] w-[96vw] rounded-full bg-ls-sage/[0.12] sm:-end-[26vw] lg:-end-[14vw] lg:-top-[16vw] lg:h-[64vw] lg:w-[64vw]"
      />
      <div className="mx-auto grid w-full max-w-[1240px] gap-14 px-5 pb-16 pt-32 sm:px-8 sm:pb-24 sm:pt-40 lg:min-h-[min(92svh,860px)] lg:grid-cols-12 lg:items-center lg:gap-10 lg:pb-12 lg:pt-28">
        <div className="lg:col-span-7">
          {eyebrow && (
            <motion.p {...enter(0.05)} className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.26em] text-ls-sage-deep rtl:text-[13px] rtl:tracking-normal">
              <span className="h-px w-7 bg-ls-sage-deep/60" aria-hidden />
              <span dir="auto">{eyebrow}</span>
            </motion.p>
          )}
          <motion.h1
            id="hero-title"
            dir="auto"
            {...enter(0.12)}
            className="mt-6 font-serif text-[3.4rem] font-medium leading-[0.98] tracking-[-0.025em] text-ls-forest text-balance max-[389px]:text-[2.9rem] sm:text-[5rem] lg:text-[clamp(4.75rem,7.6vw,7.5rem)] rtl:font-semibold rtl:leading-[1.2] rtl:tracking-normal"
          >
            {st('hero_title')}
          </motion.h1>
          <motion.p {...enter(0.2)} className="mt-7 max-w-[33rem] text-[16px] leading-[1.65] text-ls-grey sm:text-[18px]">
            {st(orderingCopy('hero_sub', ordering))}
          </motion.p>
          <motion.div {...enter(0.28)} className="mt-8 flex flex-wrap items-center gap-2.5 sm:gap-3 lg:mt-10">
            <Link
              to={menuPath(venue.slug)}
              className="group inline-flex h-[52px] items-center gap-2 rounded-full bg-ls-forest pe-4 ps-5 text-[14.5px] font-semibold sm:gap-2.5 sm:pe-5 sm:ps-6 sm:text-[15px] text-ls-cream shadow-[0_14px_30px_-14px_rgba(0,0,0,0.45)] transition-colors hover:bg-ls-forest-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ls-sage-deep focus-visible:ring-offset-2 focus-visible:ring-offset-ls-cream"
            >
              {st('hero_cta')}
              <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5" aria-hidden />
            </Link>
            {reservations ? (
              <Link to={RESERVE_PATH} data-testid="reserve-link" className={second}>
                <CalendarClock className="h-4 w-4 text-ls-sage-deep" aria-hidden />
                {rcopy('title', locale)}
              </Link>
            ) : (
              <a href="#visit" className={second}>
                <MapPin className="h-4 w-4 text-ls-sage-deep" aria-hidden />
                {st('hero_find')}
              </a>
            )}
          </motion.div>
          {facts.length > 0 && (
            <motion.ul {...enter(0.36)} className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] font-medium text-ls-forest/75">
              {facts.map((k) => (
                <li key={line(k)} className="flex items-center gap-2.5">
                  <span className="h-1.5 w-1.5 rotate-45 bg-ls-sage" aria-hidden />
                  {line(k)}
                </li>
              ))}
            </motion.ul>
          )}
        </div>

        {/* What a guest wants first, on an arched card of the venue's ink. */}
        <motion.aside {...enter(0.3)} aria-label={st('visit_eyebrow')} className="lg:col-span-5 lg:ps-6">
          <div className="ls-arch-4x5 relative mx-auto flex aspect-[4/5] w-full max-w-[25rem] flex-col justify-end overflow-hidden bg-ls-forest px-7 pb-9 pt-20 text-ls-cream shadow-[0_40px_80px_-45px_rgba(0,0,0,0.55)] sm:px-9 sm:pb-10 lg:max-w-[27rem]">
            <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-2/3 bg-gradient-to-b from-ls-sage/30 to-transparent" />
            <p dir="auto" className="relative font-serif text-[26px] font-medium leading-tight text-ls-cream rtl:font-semibold">{venue.name}</p>
            {hours.length > 0 && (
              <div className="relative mt-5 border-t border-ls-cream/15 pt-5">
                <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-ls-sage rtl:text-[13px] rtl:tracking-normal">
                  <Clock className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden />
                  {st('visit_hours')}
                </p>
                <ul className="mt-3 space-y-2 text-[15px]">
                  {hours.map((h) => (
                    <li key={h.days.join()} className="flex items-baseline justify-between gap-4">
                      <span className="min-w-0 text-ls-cream/80">{openingDays(h, locale)}</span>
                      <span dir="ltr" className="shrink-0 whitespace-nowrap tabular-nums text-ls-cream">{h.opens}–{h.closes}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {venue.address && (
              <p className="relative mt-5 flex gap-2.5 border-t border-ls-cream/15 pt-5 text-[15px] leading-[1.55] text-ls-cream/85">
                <MapPin className="mt-[3px] h-4 w-4 shrink-0 text-ls-sage" strokeWidth={1.8} aria-hidden />
                <span>{venue.address}{venue.city ? <><br />{venue.city}</> : null}</span>
              </p>
            )}
            {venue.phone && (
              <a href={`tel:${venue.phoneHref}`} className="relative mt-4 inline-flex items-center gap-2.5 self-start rounded-sm text-[15px] font-medium text-ls-cream underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ls-sage">
                <Phone className="h-4 w-4 text-ls-sage" strokeWidth={1.8} aria-hidden />
                <span dir="ltr">{venue.phone}</span>
              </a>
            )}
          </div>
        </motion.aside>
      </div>
    </section>
  );
};

export default SiteHero;
