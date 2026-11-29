import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarClock, ChevronDown, Clock, MapPin, Phone } from 'lucide-react';
import LanguageSelector from '@/components/guest/LanguageSelector';
import SmartImage from '@/components/ui/SmartImage';
import Reveal from '@/components/site/Reveal';
import { ROMAN, RISTORANTE_VENUE, ristoranteOf, wordsIn as pick } from '@/lib/site-copy';
import type { Words as Copy } from '../../../restaurants/types-site';
import { useSignatureDishes } from '@/components/site/signature-dishes';
import { useLanguageStore, useT, type Locale } from '@/lib/i18n';
import { HOME_VENUE } from '@/lib/home-venue';
import { usePageMeta } from '@/lib/seo/page-meta';
import { languageAlternates, localePath } from '@/lib/seo/locale-path';
import { openingDays } from '@/components/site/opening-days';
import { homeGraph } from '@/lib/seo/structured-data';
import type { PackSeoPages } from '@/lib/seo/own-site';
import seoPages from '../../../restaurants/active/seo-pages';
import { sectionSlug } from '@/lib/menu-sections';
import { VENUES, menuCategoryPath, menuPath } from '@/lib/venues';
import ReserveLink from '@/components/site/ReserveLink';
import { useReservationsOffered } from '@/hooks/useReservationsOffered';
import { RESERVE_PATH } from '@/lib/seo/reservations';
import { rcopy } from '@/lib/reservation-copy';
import { dropPoster } from '@/lib/seo/poster';
import menus from '../../../restaurants/active/site-menus';
import { venuePhotos } from '@/components/site/site-image-data';
import type { RistoranteMenu, RistorantePalette, RistoranteSite, SiteMark } from '../../../restaurants/types-site';

/**
 * The 'ristorante' website — what `/` shows for a venue drawn 'ristorante'
 * (restaurants/types.ts, VenueLook): a printed menu's editorial restaurant
 * page.
 *
 * Built from what is real: the pack's photographs of the room, the dishes as
 * the kitchen plates them, the menu as sent (restaurants/<id>/site.ts). Facts
 * that are not known yet — the address, the hours, the phone — are simply
 * not on the page; when they are filled in the pack, the "visit" section
 * shows them. A part the pack has no words or photographs for is left out,
 * and without a photograph of the room the first screen is set in type on
 * the venue's dark. Until the restaurant is live its menu links read
 * "Opening soon" instead.
 */

/** A photograph of the room at every width it was cut to. */
const RoomImage = ({ site, venueSlug, name, alt, sizes, className, priority }: {
  site: RistoranteSite; venueSlug: string; name: string; alt: string; sizes: string; className?: string; priority?: boolean;
}) => {
  const r = venuePhotos(venueSlug)[name];
  const largest = r.widths[r.widths.length - 1];
  return (
    <img
      src={`${site.photoBase}/${name}-${largest}.webp`}
      srcSet={r.widths.map((w) => `${site.photoBase}/${name}-${w}.webp ${w}w`).join(', ')}
      sizes={sizes}
      alt={alt}
      width={r.width}
      height={r.height}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      {...(priority ? { fetchpriority: 'high' } : {})}
      // The first screen's photograph is in: the one the page's HTML came with has done its work (src/lib/seo/poster.ts).
      onLoad={priority ? dropPoster : undefined}
      style={{ backgroundImage: `url(${r.blur})`, backgroundSize: 'cover' }}
      className={className}
    />
  );
};

/** A dish on the page: its name and the line under it, in each language. */
type Signature = { id: string; name: Copy; note: Copy };

/** The dishes the pack's own copy of the menu marks as signatures, in their order. */
function menuSignatures(menu: RistoranteMenu): Signature[] {
  const dishes = menu.categories.flatMap((c) => c.sections.flatMap((s) => s.items));
  return dishes
    .filter((d) => d.featured_rank)
    .sort((a, b) => (a.featured_rank ?? 0) - (b.featured_rank ?? 0))
    .map((d) => ({
      id: d.id,
      name: { en: d.name, bs: d.name_bs || d.name, ar: d.name_ar || d.name },
      note: { en: d.featured_note ?? '', bs: d.featured_note_bs || d.featured_note || '', ar: d.featured_note_ar || d.featured_note || '' },
    }));
}

/** "40 30% 96%" from "#f7f4ec": a --vi-* colour as the theme writes it. */
function hslOf(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `${Math.round(((h * 60) + 360) % 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

/** The venue's colours as the custom properties the page reads; none where its theme sets them. */
const paletteVars = (p: RistorantePalette | undefined): CSSProperties =>
  (p ? { '--vi-espresso': hslOf(p.espresso), '--vi-glow': hslOf(p.glow), '--vi-brass': hslOf(p.brass) } : {}) as CSSProperties;

const Caps = ({ children, light = false }: { children: string; light?: boolean }) => (
  <p className={`vi-caps ${light ? 'text-[hsl(var(--vi-glow))]/80' : 'text-accent'}`}>{children}</p>
);

/** The brass rule under a section's label. */
const Rule = () => <div aria-hidden className="mx-auto mt-5 w-14 vi-hairline" />;

/** A logo file, or the venue's name set in the page's italic serif where the pack has none. */
const Mark = ({ mark, name, className, textClassName }: { mark?: SiteMark; name: string; className: string; textClassName: string }) => (
  mark
    ? <img src={mark.src} alt={name} width={mark.width} height={mark.height} className={className} />
    : <span className={`font-serif italic ${textClassName}`}>{name}</span>
);

/**
 * `locale` is the language its address names: on its own site the website is
 * at /, /bs/ and /ar/; on another venue's site of the pack it is one page,
 * /<slug>/.
 */
const RistoranteSite = ({ venueSlug = RISTORANTE_VENUE, locale: pathLocale }: { venueSlug?: string; locale?: Locale }) => {
  const t = useT();
  const locale = useLanguageStore((s) => s.locale);
  const c = (copy: Copy) => pick(copy, locale);
  const venue = VENUES[venueSlug] ?? VENUES[RISTORANTE_VENUE];
  const site = ristoranteOf(venue.slug);
  const { site: SITE, place: PLACE, courses: COURSES, sections: on, photos, marks } = site;
  const navigate = useNavigate();
  const ownSite = HOME_VENUE === venue.slug;
  /** Its website in a language: /, /bs/, /ar/ on its own site; /<slug>/ (English) on another's. */
  const sitePath = (l: Locale) => (ownSite ? localePath('/', l) : `/${venue.slug}/`);

  // Before the first paint, so /bs/ never flashes English.
  useLayoutEffect(() => {
    if (pathLocale && useLanguageStore.getState().locale !== pathLocale) useLanguageStore.getState().setLocale(pathLocale);
  }, [pathLocale]);

  // The first render follows the address; after that, on its own site, the address follows the language.
  const settled = useRef(false);
  useEffect(() => {
    if (!settled.current) { settled.current = true; return; }
    if (!ownSite) return;
    const target = localePath('/', locale);
    if (window.location.pathname !== target) navigate(`${target}${window.location.hash}`, { replace: true });
  }, [locale, navigate, ownSite]);

  const shownLocale = pathLocale && !settled.current ? pathLocale : locale;
  // That a table can be asked for online: only while the restaurant takes requests there (src/lib/seo/reservations.ts).
  const reservations = useReservationsOffered(venue.slug);
  // Its structured data: the pack's own, where it writes this venue's pages itself (its seo-pages part);
  // otherwise the restaurant as every website describes it.
  const own = (seoPages as PackSeoPages)[venue.slug];
  const jsonLd = useMemo(
    () => (own?.graph ? own.graph(shownLocale, reservations) : homeGraph(venue, shownLocale, false, reservations)),
    [own, venue, shownLocale, reservations],
  );
  usePageMeta({
    title: pick(SITE.seoTitle, shownLocale), description: pick(SITE.seoDescription, shownLocale),
    path: sitePath(shownLocale), locale: shownLocale, alternates: ownSite ? languageAlternates('/') : null, jsonLd,
    image: photos.hero ? own?.image : undefined,
  });

  // Leaving for another page: the first screen's poster, were it still there, goes too.
  // Without a photograph on the first screen there is nothing to wait for.
  useEffect(() => {
    if (!photos.hero) dropPoster();
    return dropPoster;
  }, [photos.hero]);

  // The header sits on the photograph until the page moves, then on travertine.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // The signature dishes: the pack's own copy of the menu marks them; else what the restaurant highlights in the admin.
  const menu: RistoranteMenu | undefined = (menus as Record<string, RistoranteMenu | undefined>)[venue.slug];
  const live = useSignatureDishes(venue.slug, !menu);
  const signatures: Signature[] = useMemo(() => {
    if (menu) return menuSignatures(menu);
    return live.slice(0, 6).map((d) => ({ id: d.id, name: d.name, note: { en: '', bs: '', ar: '' } }));
  }, [menu, live]);
  const courses = menu?.categories ?? [];
  const has = (copy: Copy) => !!c(copy).trim();

  // Cream on the photograph, ink on the page.
  const menuCta = (onPhoto: boolean) => venue.live ? (
    <Link
      to={menuPath(venue.slug)}
      className={`inline-flex items-center justify-center min-h-[50px] px-8 rounded-[2px] vi-caps transition-colors ${onPhoto ? 'bg-[hsl(var(--vi-glow))] text-foreground hover:bg-white' : 'bg-foreground text-background hover:bg-foreground/85'}`}
    >
      {c(SITE.viewMenu)}
    </Link>
  ) : (
    <span className="inline-flex items-center min-h-[50px] px-8 rounded-[2px] border border-[hsl(var(--vi-glow))]/60 text-[hsl(var(--vi-glow))] vi-caps">
      {c(SITE.openingSoon)}
    </span>
  );

  return (
    <div className="min-h-screen bg-background text-foreground" style={paletteVars(site.palette)}>
      {/* ---- Header ---------------------------------------------------- */}
      <header
        className={`fixed inset-x-0 top-0 z-40 transition-colors duration-500 ${scrolled ? 'bg-background/90 backdrop-blur-md shadow-[0_1px_0_hsl(var(--border))]' : 'bg-transparent'}`}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <a href="#top" aria-label={venue.name} dir="ltr">
            <Mark
              mark={scrolled ? marks.dark : marks.light}
              name={venue.name}
              className="h-5 sm:h-[22px] w-auto"
              textClassName={`text-[22px] sm:text-[24px] leading-none transition-colors ${scrolled ? 'text-foreground' : 'text-[hsl(var(--vi-glow))]'}`}
            />
          </a>
          <div className="flex items-center gap-2">
            {venue.live && (
              <Link
                to={menuPath(venue.slug)}
                className={`hidden sm:inline-flex items-center min-h-[40px] px-4 rounded-full text-[13px] font-sans font-semibold tracking-[0.08em] uppercase rtl:tracking-normal transition-colors ${scrolled ? 'text-foreground hover:bg-muted' : 'text-white hover:bg-white/10'}`}
              >
                {c(SITE.menuTitle)}
              </Link>
            )}
            {/* Only while the restaurant takes requests online (Admin → Reservations). */}
            {reservations && (
              <Link
                to={RESERVE_PATH}
                data-testid="reserve-link"
                className={`hidden sm:inline-flex items-center min-h-[40px] px-4 rounded-full text-[13px] font-sans font-semibold tracking-[0.08em] uppercase rtl:tracking-normal transition-colors ${scrolled ? 'text-foreground hover:bg-muted' : 'text-white hover:bg-white/10'}`}
              >
                {rcopy('title', locale)}
              </Link>
            )}
            <div className={scrolled ? '' : '[&_button]:text-white [&_button]:border-white/30'}>
              <LanguageSelector variant="site" />
            </div>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ---- Hero: the room, or the name in type on the venue's dark ---- */}
        <section className="relative h-[100svh] min-h-[600px] overflow-hidden bg-[hsl(var(--vi-espresso))]">
          {photos.hero ? (
            <>
              <RoomImage site={site} venueSlug={venue.slug} name={photos.hero} alt={c(SITE.heroAlt)} sizes="100vw" priority className="absolute inset-0 h-full w-full object-cover" />
              <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/20 to-black/70" />
            </>
          ) : (
            <>
              {/* Three arches drawn in brass, the shape of the template, around the name. */}
              <span aria-hidden className="absolute left-1/2 top-1/2 h-[min(78svh,640px)] w-[min(86vw,500px)] -translate-x-1/2 -translate-y-[46%] vi-arch border border-[hsl(var(--vi-brass)/0.45)]" />
              <span aria-hidden className="absolute left-1/2 top-1/2 hidden h-[min(64svh,520px)] w-[340px] -translate-x-[calc(50%+min(46vw,520px))] -translate-y-[40%] vi-arch border border-[hsl(var(--vi-brass)/0.22)] md:block" />
              <span aria-hidden className="absolute left-1/2 top-1/2 hidden h-[min(64svh,520px)] w-[340px] translate-x-[calc(-50%+min(46vw,520px))] -translate-y-[40%] vi-arch border border-[hsl(var(--vi-brass)/0.22)] md:block" />
              <span aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,hsl(var(--vi-brass)/0.16),transparent_62%)]" />
            </>
          )}
          <div className="relative z-10 flex h-full flex-col items-center justify-center px-6 text-center">
            <h1 dir={marks.lockup ? 'ltr' : 'auto'}>
              {marks.lockup ? (
                <img src={marks.lockup.src} alt={venue.name} width={marks.lockup.width} height={marks.lockup.height} className="w-64 sm:w-80 h-auto drop-shadow-[0_2px_18px_rgba(0,0,0,0.35)]" />
              ) : (
                <span className="block max-w-[12ch] font-serif italic font-light text-[56px] leading-[1.02] text-[hsl(var(--vi-glow))] text-balance sm:text-[88px] rtl:not-italic rtl:leading-[1.25]">{venue.name}</span>
              )}
            </h1>
            {venue.city && has(SITE.place) && <p className="mt-7 vi-caps text-[hsl(var(--vi-glow))]/85">{c(SITE.place)}</p>}
            {has(SITE.heroLine) && <p className={`${venue.city ? 'mt-3' : 'mt-7'} font-serif italic text-[22px] sm:text-2xl text-[hsl(var(--vi-glow))]`}>{c(SITE.heroLine)}</p>}
            <div className="mt-9 flex w-full max-w-[17rem] flex-col items-stretch gap-3 sm:w-auto sm:max-w-none sm:flex-row sm:items-center sm:justify-center">
              {menuCta(true)}
              {reservations && (
                <Link
                  to={RESERVE_PATH}
                  data-testid="reserve-link"
                  className="inline-flex items-center justify-center gap-2.5 min-h-[50px] px-7 rounded-[2px] border border-[hsl(var(--vi-glow))]/70 text-[hsl(var(--vi-glow))] vi-caps backdrop-blur-[2px] transition-colors hover:bg-[hsl(var(--vi-glow))] hover:text-foreground"
                >
                  <CalendarClock className="h-4 w-4" aria-hidden />
                  {rcopy('title', locale)}
                </Link>
              )}
            </div>
          </div>
          <a href="#benvenuti" aria-label={c(SITE.welcome)} className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 grid h-11 w-11 place-items-center text-white/70 hover:text-white">
            <ChevronDown className="h-6 w-6 animate-bounce" aria-hidden />
          </a>
        </section>

        {/* ---- Welcome --------------------------------------------------- */}
        <section id="benvenuti" className="px-6 py-24 sm:py-32 text-center">
          <Reveal className="mx-auto max-w-2xl">
            <Caps>{c(SITE.welcome)}</Caps>
            <Rule />
            <h2 className="mt-8 font-serif italic text-[36px] sm:text-[56px] font-light leading-[1.12] text-foreground">{c(SITE.intro)}</h2>
            {has(SITE.introRoom) && <p className="mt-7 font-sans text-[15px] leading-relaxed text-muted-foreground">{c(SITE.introRoom)}</p>}
          </Reveal>
        </section>

        {/* ---- La tavola: four dishes, edge to edge ----------------------- */}
        {on.tavola && site.tavola.length > 0 && (
        <section aria-hidden className="grid grid-cols-2 sm:grid-cols-4">
          {site.tavola.map((id) => (
            <div key={id} className="relative aspect-square">
              <SmartImage
                id={id}
                src={`/menu/${id}/768.webp`}
                alt=""
                width={480}
                height={480}
                sizes="(max-width: 640px) 50vw, 25vw"
                wrapperClassName="absolute inset-0 w-full h-full"
                className="w-full h-full object-cover"
              />
            </div>
          ))}
        </section>
        )}

        {/* ---- Signature dishes ----------------------------------------- */}
        {on.signatures && signatures.length > 0 && (
        <section className="px-5 sm:px-8 py-24 sm:py-32">
          <Reveal className="text-center">
            <Caps>{c(SITE.fromKitchen)}</Caps>
            <Rule />
            <h2 className="mt-6 font-serif italic text-[40px] sm:text-6xl font-light">{c(SITE.signatures)}</h2>
          </Reveal>
          <div className="mx-auto mt-16 grid max-w-5xl gap-x-8 gap-y-16 sm:grid-cols-3">
            {signatures.map((d, i) => (
              <Reveal key={d.id} delay={i * 0.12} className="text-center">
                {/* The whole photograph, square: the plate is never cropped. */}
                <div className="mx-auto w-full max-w-[340px] aspect-square overflow-hidden rounded-[2px]">
                  <SmartImage
                    id={d.id}
                    src={`/menu/${d.id}/1152.webp`}
                    alt={c(d.name)}
                    width={340}
                    height={340}
                    sizes="(max-width: 640px) 90vw, 340px"
                    wrapperClassName="w-full h-full"
                    className="w-full h-full object-cover"
                  />
                </div>
                <p aria-hidden className="mt-6 vi-caps text-muted-foreground">{ROMAN[i]}</p>
                <h3 className="mt-2 font-serif italic text-[30px] font-light leading-tight">{c(d.name)}</h3>
                <p className="mx-auto mt-2 max-w-[18rem] font-sans text-sm leading-relaxed text-muted-foreground">{c(d.note)}</p>
              </Reveal>
            ))}
          </div>
        </section>
        )}

        {/* ---- The feature (an oven, a terrace…) ---------------------------- */}
        {on.feature && photos.feature && (
        <section className="bg-[hsl(var(--vi-espresso))] text-[hsl(var(--vi-glow))]">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-24 sm:px-8 sm:py-32 md:grid-cols-2">
            <Reveal>
              <div className="mx-auto w-full max-w-[420px] aspect-[3/4] vi-arch overflow-hidden ring-1 ring-[hsl(var(--vi-brass)/0.4)]">
                <RoomImage site={site} venueSlug={venue.slug} name={photos.feature} alt={c(SITE.ovenAlt)} sizes="(max-width: 768px) 90vw, 420px" className="h-full w-full object-cover" />
              </div>
            </Reveal>
            <Reveal delay={0.1} className="text-center md:text-start">
              <Caps light>{c(SITE.oven)}</Caps>
              <h2 className="mt-5 font-serif italic text-[40px] sm:text-6xl font-light">{c(SITE.ovenTitle)}</h2>
              <p className="mt-6 max-w-md mx-auto md:mx-0 font-serif text-[22px] leading-relaxed text-[hsl(var(--vi-glow))]/85">{c(SITE.ovenBody)}</p>
            </Reveal>
          </div>
        </section>
        )}

        {/* ---- The menu, by course --------------------------------------- */}
        {on.courses && (
        <section className={`px-5 sm:px-8 py-24 sm:py-32 ${courses.length ? '' : 'bg-[hsl(var(--vi-espresso))] text-[hsl(var(--vi-glow))]'}`}>
          <Reveal className="text-center">
            <Caps light={!courses.length}>{c(SITE.menuCaps)}</Caps>
            <Rule />
            <h2 className="mt-6 font-serif italic text-[40px] sm:text-6xl font-light">{c(SITE.menuTitle)}</h2>
          </Reveal>
          {courses.length > 0 && (
          <div className="mx-auto mt-16 grid max-w-5xl grid-cols-2 gap-x-4 gap-y-12 sm:grid-cols-4 sm:gap-x-6">
            {courses.map((cat, i) => {
              const course = COURSES[cat.name];
              const name = locale === 'bs' ? cat.name_bs : locale === 'ar' ? cat.name_ar : cat.name;
              const inner = (
                <>
                  <span className="block aspect-square overflow-hidden rounded-[2px]">
                    {course && (
                      <SmartImage
                        id={course.cover}
                        src={`/menu/${course.cover}/768.webp`}
                        alt=""
                        width={260}
                        height={260}
                        sizes="(max-width: 640px) 45vw, 260px"
                        wrapperClassName="w-full h-full"
                        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.03]"
                      />
                    )}
                  </span>
                  <span aria-hidden className="mt-5 block vi-caps text-muted-foreground">{ROMAN[i]}</span>
                  <span className="mt-1.5 block font-serif italic text-[26px] font-light leading-tight">{name}</span>
                  {course && <span className="mt-1.5 block text-[13px] font-sans text-muted-foreground">{c(course.line)}</span>}
                </>
              );
              return (
                <Reveal key={cat.id} delay={i * 0.08} className="text-center">
                  {venue.live
                    ? <Link to={menuCategoryPath(sectionSlug(cat.name), venue.slug)} className="group block">{inner}</Link>
                    : <div>{inner}</div>}
                </Reveal>
              );
            })}
          </div>
          )}
          <div className={courses.length ? 'mt-14 text-center' : 'mt-10 text-center'}>
            {venue.live ? menuCta(!courses.length) : <p className="vi-caps text-accent">{c(SITE.openingSoon)}</p>}
          </div>
        </section>
        )}

        {/* ---- The room -------------------------------------------------- */}
        {on.room && photos.room && (
        <section className="relative">
          <RoomImage site={site} venueSlug={venue.slug} name={photos.room} alt={c(SITE.roomAlt)} sizes="100vw" className="h-[70svh] min-h-[420px] w-full object-cover" />
          <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
          <Reveal className="absolute inset-x-0 bottom-0 px-6 pb-14 text-center text-[hsl(var(--vi-glow))]">
            <Caps light>{c(SITE.room)}</Caps>
            <h2 className="mt-4 font-serif italic text-[40px] sm:text-6xl font-light">{c(SITE.roomTitle)}</h2>
            <p className="mx-auto mt-4 max-w-xl font-serif italic text-xl text-[hsl(var(--vi-glow))]/90">{c(SITE.roomBody)}</p>
          </Reveal>
        </section>
        )}

        {/* ---- Visit ----------------------------------------------------- */}
        {on.visit && (
        <section className="px-6 py-24 sm:py-32 text-center">
          <Reveal className="mx-auto max-w-xl">
            <Caps>{c(SITE.visit)}</Caps>
            <Rule />
            {venue.address ? (
              <>
                <h2 className="mt-5 font-serif italic text-4xl font-light">{venue.address}</h2>
                <div className="mt-8 flex flex-col items-center gap-3 font-sans text-sm">
                  {venue.hours?.map((h) => (
                    <span key={h.days.join()} className="inline-flex items-center gap-2">
                      <Clock className="h-4 w-4 text-primary" aria-hidden />
                      {/* The days, where they are not the whole week: one run alone says when, several say which. */}
                      {venue.hours!.length > 1 && <span className="text-muted-foreground">{openingDays(h, locale)}</span>}
                      <span dir="ltr" className="tabular-nums">{h.opens}–{h.closes}</span>
                    </span>
                  ))}
                  {venue.phone && <a href={`tel:${venue.phoneHref}`} className="inline-flex items-center gap-2"><Phone className="h-4 w-4 text-primary" aria-hidden /><span dir="ltr">{venue.phone}</span></a>}
                  {venue.mapsUrl && <a href={venue.mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" aria-hidden />{t('find_us')}</a>}
                </div>
              </>
            ) : (
              <>
                {/* The city until the owner gives the street; "Opening soon" only before it opens. */}
                <h2 className="mt-6 font-serif italic text-[40px] sm:text-6xl font-light">{venue.city ? c(PLACE.city) : c(SITE.openingSoon)}</h2>
                {has(SITE.visitSoon) && <p className="mt-5 font-serif italic text-xl text-muted-foreground">{c(SITE.visitSoon)}</p>}
              </>
            )}
            {/* Only while the restaurant takes requests online (Admin → Reservations). */}
            <ReserveLink
              venueSlug={venue.slug}
              locale={locale}
              className="mt-9 inline-flex min-h-[50px] items-center gap-2.5 rounded-[2px] bg-foreground px-8 text-background vi-caps transition-colors hover:bg-foreground/85"
            >
              <CalendarClock className="h-4 w-4" aria-hidden />
            </ReserveLink>
          </Reveal>
        </section>
        )}
      </main>

      {/* ---- Footer ------------------------------------------------------ */}
      <footer className="bg-[hsl(var(--vi-espresso))] px-6 py-16 text-center text-[hsl(var(--vi-glow))]/80">
        <Mark
          mark={marks.lockup}
          name={venue.name}
          className="mx-auto w-40 h-auto opacity-90"
          textClassName="block text-[34px] font-light leading-tight text-[hsl(var(--vi-glow))]"
        />
        <div className="mt-8 flex justify-center gap-6 font-sans text-[13px]">
          {venue.live && <Link to={menuPath(venue.slug)} className="hover:text-white">{c(SITE.menuTitle)}</Link>}
          {reservations && <Link to={RESERVE_PATH} data-testid="reserve-link" className="hover:text-white">{rcopy('title', locale)}</Link>}
          <Link to="/privacy/" className="hover:text-white">{t('privacy_security')}</Link>
        </div>
        <p className="mt-6 vi-caps text-[hsl(var(--vi-glow))]/50">© {new Date().getFullYear()} {venue.name}{venue.city ? ` · ${c(PLACE.city)}${c(PLACE.country) ? `, ${c(PLACE.country)}` : ''}` : ''}</p>
      </footer>
    </div>
  );
};

export default RistoranteSite;
