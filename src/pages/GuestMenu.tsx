import React, { useCallback, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Phone, MapPin, ChevronRight, QrCode, RefreshCw, BadgeCheck, CalendarClock } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import CallWaiterButton from '@/components/guest/CallWaiterButton';
import { useCartStore } from '@/lib/cart-store';
import CartBar from '@/components/guest/CartBar';
import LanguageSelector from '@/components/guest/LanguageSelector';
import PickupEntryLink from '@/features/pickup/PickupEntryLink';
import SmartImage from '@/components/ui/SmartImage';
import CategoryShowcase from '@/components/guest/CategoryShowcase';
import { pickShowcase } from '@/lib/category-showcase';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useT, useLanguageStore, getLocalizedName } from '@/lib/i18n';
import { useSessionHeartbeat } from '@/hooks/useSessionHeartbeat';
import { useSessionGuard } from '@/hooks/useSessionGuard';
import { staggerContainer, fadeUp, duration, easeEnter, PRESS_SCALE } from '@/lib/motion';
import { menuHref } from '@/lib/menu-sections';
import { menuPath } from '@/lib/venues';
import { usePageMeta } from '@/lib/seo/page-meta';
import { seoWord } from '@/lib/seo/venue-seo';
import { siteT } from '@/lib/site-copy';
import InstallPrompt from '@/components/guest/InstallPrompt';
import RecentOrdersRow from '@/components/guest/RecentOrdersRow';
import MenuSearch from '@/components/guest/MenuSearch';
import HomePromotions from '@/components/guest/HomePromotions';
import DailyMenuSection from '@/features/menu-time/DailyMenuSection';
import DishSheet from '@/components/guest/DishSheet';
import { rememberPrices } from '@/lib/promotions';
import type { MenuItemRow } from '@/lib/promotions-api';
import { track } from '@/lib/analytics';
import { useVenue } from '@/hooks/useVenue';
import { DEMO_MODE } from '@/lib/demo-mode';
import { DemoWordmark } from '@/demo/ui/Brand';
import { DEMO_STRINGS } from '@/demo/strings';
import { useMenuOnly } from '@/hooks/useMenuOnly';
import { RistoranteCourses, RistoranteMenuFooter, RistoranteMenuHero } from '@/components/ristorante/RistoranteMenu';
import { brandFor, say } from '@/lib/brand';
import { storageKey } from '@/lib/pack-storage';
import BrandMark from '@/components/BrandMark';
import ReserveLink from '@/components/site/ReserveLink';
import OrderingPausedNotice from '@/components/guest/OrderingPausedNotice';
import type { Database } from '@/integrations/supabase/types';

type CategoryRow = Database['public']['Tables']['categories']['Row'];
type SubcategoryRow = Database['public']['Tables']['subcategories']['Row'];

const GuestMenu = () => {
  const navigate = useNavigate();
  useSessionHeartbeat();
  // Confirms with the server, once per app launch, that a remembered table is
  // still this visit's table. See useSessionGuard for why that matters here.
  const guard = useSessionGuard();
  const [searchParams] = useSearchParams();
  const t = useT();
  const locale = useLanguageStore((s) => s.locale);
  // A venue in the 'ristorante' look has a menu home of its own (src/components/ristorante);
  // its marks, words and category pictures come from its pack (restaurants/<id>/brand.ts).
  const venue = useVenue();
  const ristorante = venue.look === 'ristorante';
  const brand = brandFor(venue.slug);
  // The offline demo's promise is its own words (src/demo/strings.ts).
  const promise = DEMO_MODE ? say(DEMO_STRINGS.halal_promise, locale) : brand.promise && say(brand.promise, locale);
  // Search engines: the same title and description the prerendered page for
  // this address carries (scripts/seo-prerender.ts), in the guest's language.
  usePageMeta({
    title: brand.titles ? say(brand.titles.menuTitle, locale) : seoWord(venue, 'menuTitle', locale),
    description: brand.titles ? say(brand.titles.menuDescription, locale) : seoWord(venue, 'menuDescription', locale),
    path: menuPath(),
    locale,
  });
  // A live session is the store's, not the URL's.
  //
  // The PWA start_url is /menu with no query string, and any reload or shared
  // link drops the params — so deriving "can this guest order?" from the URL
  // alone silently demoted installed-app users to browse-only. The URL is only
  // a convenience for showing the table number.
  const storeSessionId = useCartStore((s) => s.sessionId);
  const storeSessionToken = useCartStore((s) => s.sessionToken);
  const storeTableNumber = useCartStore((s) => s.tableNumber);

  const table = searchParams.get('table') ?? (storeTableNumber ? String(storeTableNumber) : null);
  const token = searchParams.get('token');
  const hasSession = guard === 'active' && !!(storeSessionId && storeSessionToken);
  // "Menu only" (Admin → Service): the menu and nothing else, seated or not.
  const menuOnly = useMenuOnly();
  const seated = hasSession && menuOnly !== true;

  const { data: categories = [], isLoading: categoriesLoading, isError: categoriesFailed, refetch: refetchCategories } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .order('sort_order');
      if (error) throw error;
      return data;
    },
  });

  const { data: subcategories = [] } = useQuery({
    queryKey: ['subcategories-all'],
    queryFn: async () => {
      const { data, error } = await supabase.from('subcategories').select('*').order('sort_order');
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60 * 1000,
  });

  // Just enough of every item to give each section a photo. The full rows are
  // fetched by the category page, so this stays a few kilobytes.
  const { data: thumbs = [], isSuccess: thumbsLoaded } = useQuery({
    queryKey: ['menu-section-thumbs'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('menu_items')
        .select('id, subcategory_id, image_url, is_available, sort_order')
        .order('sort_order');
      if (error) throw error;
      return data;
    },
    staleTime: 5 * 60 * 1000,
  });

  const sectionsByCategory = useMemo(() => {
    // The first photographed item in each section, preferring one that is not sold out.
    const thumbBySub = new Map<string, (typeof thumbs)[number]>();
    for (const it of thumbs) {
      if (!it.image_url) continue;
      const current = thumbBySub.get(it.subcategory_id);
      if (!current || (it.is_available && !current.is_available)) thumbBySub.set(it.subcategory_id, it);
    }
    const map = new Map<string, { sub: SubcategoryRow; thumb?: { id: string; image_url: string | null } }[]>();
    for (const sub of subcategories) {
      const list = map.get(sub.category_id) ?? [];
      list.push({ sub, thumb: thumbBySub.get(sub.id) });
      map.set(sub.category_id, list);
    }
    return map;
  }, [subcategories, thumbs]);

  // A category without its own picture yet shows its dishes' photographs.
  const photosFor = (cat: CategoryRow) =>
    pickShowcase([], subcategories.filter((s) => s.category_id === cat.id).map((s) => s.id), thumbs);
  // "Jump to" only when some category has sections to jump to.
  const jumpable = categories.some((cat) => (sectionsByCategory.get(cat.id)?.length ?? 0) >= 2);
  // A menu with not one photograph yet (a new restaurant's, before its photos
  // are taken): each category is a card of words, not a picture-sized wash of
  // colour, and a section is named without an empty circle where its photo
  // would be. Decided once the dishes have loaded, so a menu with photographs
  // never flashes the cards first.
  const withoutPhotos = thumbsLoaded && !DEMO_MODE && categories.length > 0
    && categories.every((cat) => !brand.categories[cat.name]?.picture)
    && !thumbs.some((it) => it.image_url);

  // Once per visit, and only after the session check has settled. Keying it on
  // `hasSession` sent one event with has_session:false while the guard was
  // still checking and a second with true, and another on every return from a
  // category page.
  React.useEffect(() => {
    if (guard === 'checking') return;
    try {
      if (sessionStorage.getItem(storageKey('menu-viewed'))) return;
      sessionStorage.setItem(storageKey('menu-viewed'), '1');
    } catch { /* storage blocked: an occasional duplicate is acceptable */ }
    track('menu_viewed', { has_session: hasSession, entry: 'home' });
  }, [guard, hasSession]);

  const storedQrToken = useCartStore((s) => s.qrToken);
  const cartCount = useCartStore((s) => s.items.length);
  const [confirmLeave, setConfirmLeave] = useState(false);
  // The URL token is gone after a reload or in the installed app; the one this
  // device scanned is still the venue's code.
  const changeTableHref = () => {
    const tk = token ?? storedQrToken;
    return tk ? `/start?token=${encodeURIComponent(tk)}` : '/start';
  };
  const onChangeTable = () => {
    if (cartCount > 0) setConfirmLeave(true);
    else navigate(changeTableHref());
  };

  // The category page records category_viewed itself (it is also reached
  // straight from printed QR codes); it only needs to know it came from here.
  const openCategory = (categoryName: string, section?: string) => {
    navigate(menuHref(categoryName, { section, table, token }), { state: { from: 'home' } });
  };

  const rtl = locale === 'ar';

  // The dish sheet, opened from a promotion card or a combo in search.
  const [sheetItem, setSheetItem] = useState<MenuItemRow | null>(null);
  const openById = useCallback(async (id: string) => {
    const { data } = await supabase.from('menu_items').select('*').eq('id', id).maybeSingle();
    if (!data) return;
    rememberPrices([data]);
    setSheetItem(data);
  }, []);

  return (
    <div className={`min-h-screen flex flex-col ${ristorante ? '' : 'bg-background'}`}>
      {ristorante ? (
        <RistoranteMenuHero table={table} showTable={seated} onChangeTable={onChangeTable} />
      ) : (
      /* A short brand band, not a full-screen splash: the first thing a guest
          at a table wants is the menu, so the photos sit above the fold. */
      <motion.header
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: duration.base, ease: easeEnter }}
        className="hero-depth relative overflow-hidden px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-9"
        style={{ backgroundColor: 'hsl(var(--hero-sage))' }}
      >
        {/* The drawing from the restaurant's logo, if it has one, as the band's artwork.
            Decorative, and faint enough that the buttons over it stay the thing you see. */}
        {!DEMO_MODE && brand.marks.ornament && (
        <img
          src={brand.marks.ornament.src}
          alt=""
          aria-hidden
          width={brand.marks.ornament.width}
          height={brand.marks.ornament.height}
          className="pointer-events-none select-none absolute -top-10 -end-20 w-64 opacity-[0.18] rtl:-scale-x-100"
        />
        )}
        {/* One centred column on a tablet or a computer, like the menu under it. */}
        <div className="relative z-10 md:max-w-2xl md:mx-auto">
        {/* Row one is the brand and the language, nothing else, so the
            wordmark can be big enough to read across a table. */}
        <div className="relative z-10 flex items-center justify-between gap-3">
          {/* The page's heading — "<restaurant> Menu" to a screen reader. */}
          <h1 dir="ltr" className="min-w-0">
            {DEMO_MODE ? <DemoWordmark className="block text-[28px]" /> : (
            <BrandMark
              venue={venue}
              kind="wordmark"
              on="dark"
              priority
              className="h-7 w-auto drop-shadow-[0_1px_2px_rgba(0,0,0,0.15)]"
              textClassName="block max-w-full truncate text-[28px] drop-shadow-[0_1px_2px_rgba(0,0,0,0.15)]"
            />
            )}
            <span className="block text-[10px] font-sans text-white tracking-[0.34em] uppercase font-semibold mt-2.5 ps-0.5 rtl:tracking-normal rtl:text-xs">{t('menu')}</span>
          </h1>
          <LanguageSelector variant="hero" />
        </div>

        {/* The first question many guests have, answered before they ask it: what the restaurant promises, if it makes a promise. */}
        {promise && (
        <p
          className="relative z-10 mt-3 flex w-fit items-center gap-1.5 rounded-full bg-black/20 px-3 py-1 text-[11px] font-sans font-semibold text-white"
        >
          <BadgeCheck className="w-3.5 h-3.5" aria-hidden /> {promise}
        </p>
        )}

        {/* Row two is the table: where you are, and the one thing you can ask of it. */}
        {(table && seated) && (
          <div className="relative z-10 mt-5 flex items-center justify-between gap-2">
            <motion.button
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: duration.base, ease: easeEnter }}
              onClick={onChangeTable}
              className="min-w-0 overflow-hidden text-ellipsis px-3.5 min-h-[44px] whitespace-nowrap rounded-full border border-white/20 bg-black/20 text-xs font-sans font-medium text-white hover:bg-black/25 transition-colors"
              title={t('not_your_table')}
            >
              {t('table_n', { n: table })} · <span className="underline underline-offset-2">{t('change_table')}</span>
            </motion.button>
            <CallWaiterButton variant="hero" />
          </div>
        )}
        {/* A visitor without a table (from Google or the website) can book one,
            where the seated guest has the table row. Never shown at a table.
            ReserveLink draws nothing unless the restaurant takes requests online. */}
        {guard !== 'checking' && !hasSession && (
          <div className="relative z-10 mt-5 flex empty:hidden">
            <ReserveLink
              venueSlug={venue.slug}
              locale={locale}
              className="inline-flex items-center gap-2 px-4 min-h-[44px] whitespace-nowrap rounded-full border border-white/20 bg-black/20 text-sm font-sans font-medium text-white hover:bg-black/25 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            >
              <CalendarClock className="w-4 h-4" aria-hidden />
            </ReserveLink>
          </div>
        )}
        </div>
      </motion.header>
      )}

      <motion.main
        variants={staggerContainer()}
        initial="hidden"
        animate="show"
        className={`flex-1 px-5 pb-36 space-y-4 relative z-10 md:[&>*]:max-w-2xl md:[&>*]:mx-auto ${ristorante ? 'pt-1' : 'bg-background pt-5 -mt-5 rounded-t-3xl'}`}
      >
        {/* Find-by-name across every category, before anything else —
            it is the first thing a guest looking for one specific thing wants. */}
        {/* Without a session the add buttons simply do not exist, and the
            only explanation used to be hidden inside an item's sheet. Not
            where the restaurant shows its menu only: there is no ordering to
            scan for, and not before this phone knows which it is. */}
        {ristorante && guard !== 'checking' && !hasSession && (
          <div>
          <ReserveLink
            venueSlug={venue.slug}
            locale={locale}
            className="flex w-fit items-center gap-2 px-4 min-h-[44px] rounded-full border border-border bg-card text-sm font-sans font-semibold text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <CalendarClock className="w-4 h-4 text-primary" aria-hidden />
          </ReserveLink>
          </div>
        )}
        {guard !== 'checking' && !hasSession && menuOnly === false && (
          <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-primary/10 border border-primary/20" role="note">
            <QrCode className="w-5 h-5 text-primary shrink-0" aria-hidden />
            <p className="text-sm font-sans text-foreground">{t('browse_scan_banner')}</p>
          </div>
        )}

        {/* No table: the restaurant's take-away, when it has switched it on (src/features/pickup). */}
        {guard !== 'checking' && !hasSession && menuOnly === false && <PickupEntryLink />}
        {seated && <OrderingPausedNotice />}

        <MenuSearch canOrder={seated} onOpenItem={(id) => { void openById(id); }} />

        {seated && <RecentOrdersRow />}

        <DailyMenuSection onOpen={setSheetItem} />

        {/* The ristorante look leads with its courses, as a printed menu does; its specialities follow them. */}
        {!ristorante && <HomePromotions onOpen={setSheetItem} />}

        <div className={withoutPhotos ? 'space-y-3' : 'space-y-8'}>
          {categoriesLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="w-full aspect-[3/2] rounded-xl" />)}
          {categoriesFailed && (
            <div className="p-5 rounded-2xl border border-border bg-card text-center" role="alert">
              <p className="text-sm font-sans text-foreground">{t('load_failed')}</p>
              <button
                onClick={() => void refetchCategories()}
                className="mt-3 inline-flex items-center gap-2 px-4 min-h-[44px] rounded-full bg-primary text-primary-foreground text-sm font-sans font-medium"
              >
                <RefreshCw className="w-4 h-4" aria-hidden /> {t('try_again')}
              </button>
            </div>
          )}
          {ristorante && (
            <RistoranteCourses
              categories={categories}
              photosFor={photosFor}
              onOpen={(name) => openCategory(name)}
              withoutPhotos={withoutPhotos}
              sectionsOf={(cat) => (sectionsByCategory.get(cat.id) ?? []).map(({ sub }) => getLocalizedName(sub, locale))}
            />
          )}
          {/* Each category as its own picture of several of its dishes, with its name under it. */}
          {!ristorante && categories.map((cat, i) => {
            const localizedName = getLocalizedName(cat as CategoryRow, locale);
            const look = brand.categories[cat.name];
            const picture = DEMO_MODE ? undefined : look?.picture;
            if (withoutPhotos) {
              const sections = (sectionsByCategory.get(cat.id) ?? []).map(({ sub }) => getLocalizedName(sub, locale));
              const line = look?.line ? say(look.line, locale) : sections.join(' · ');
              return (
                <motion.button
                  key={cat.id}
                  variants={fadeUp}
                  whileTap={{ scale: PRESS_SCALE }}
                  onClick={() => openCategory(cat.name)}
                  className="group flex w-full items-center gap-4 text-start tap rounded-2xl border border-border/70 bg-card px-5 py-5 shadow-sm transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
                >
                  <span aria-hidden className="w-10 shrink-0 font-serif text-3xl leading-none text-primary tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                  <span className="min-w-0 flex-1">
                    <h2 className="font-serif text-2xl font-semibold text-foreground">{localizedName}</h2>
                    {line && <span className="block text-[13px] leading-snug text-muted-foreground font-sans mt-1">{line}</span>}
                  </span>
                  <span className="shrink-0 w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center transition-colors group-hover:bg-primary/15" aria-hidden>
                    <ChevronRight className={`w-[18px] h-[18px] text-primary ${rtl ? 'rotate-180' : ''}`} />
                  </span>
                </motion.button>
              );
            }
            return (
              <motion.button
                key={cat.id}
                variants={fadeUp}
                whileTap={{ scale: PRESS_SCALE }}
                onClick={() => openCategory(cat.name)}
                className="group block w-full text-start tap rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
              >
                <CategoryShowcase picture={picture} photos={picture ? [] : photosFor(cat as CategoryRow)} radius="rounded-2xl" priority={i === 0} />
                <span className="mt-3 flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <h2 className="font-serif text-2xl font-semibold text-foreground">{localizedName}</h2>
                    {look?.line && (
                      <span className="block text-[13px] text-muted-foreground font-sans mt-0.5">{say(look.line, locale)}</span>
                    )}
                  </span>
                  <span className="shrink-0 w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center transition-colors group-hover:bg-primary/15" aria-hidden>
                    <ChevronRight className={`w-[18px] h-[18px] text-primary ${rtl ? 'rotate-180' : ''}`} />
                  </span>
                </span>
              </motion.button>
            );
          })}
        </div>

        {ristorante && <HomePromotions onOpen={setSheetItem} />}

        {/* Every section of the menu, one tap away. Guests who know they want
            a burger should not have to open Food and then find Burgers.
            The ristorante look's few courses hold a few sections each; it has none. */}
        {jumpable && !ristorante && (
          <motion.nav variants={fadeUp} aria-label={t('menu_sections')} className="pt-3 space-y-4">
            <h2 className="font-serif text-lg font-semibold text-foreground">{t('jump_to')}</h2>
            {categories.map((cat) => {
              const sections = sectionsByCategory.get(cat.id) ?? [];
              if (sections.length < 2) return null;
              return (
                <div key={cat.id}>
                  <p className="text-[11px] font-sans font-semibold uppercase tracking-[0.18em] rtl:tracking-normal text-muted-foreground mb-2">
                    {getLocalizedName(cat as CategoryRow, locale)}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {sections.map(({ sub, thumb }) => {
                      const name = getLocalizedName(sub, locale);
                      return (
                        <button
                          key={sub.id}
                          onClick={() => openCategory(cat.name, sub.name)}
                          className={`inline-flex items-center gap-2 ${withoutPhotos ? 'ps-4 pe-4' : 'ps-1 pe-3.5'} py-1 min-h-[44px] rounded-full bg-card border border-border/70 text-sm font-sans font-medium text-foreground hover:border-primary/40 hover:bg-primary/5 active:scale-[0.97] transition-all`}
                        >
                          {thumb?.image_url ? (
                            <SmartImage src={thumb.image_url} id={thumb.id} alt="" width={36} height={36} sizes="36px" square wrapperClassName="w-9 h-9 rounded-full shrink-0" fallbackText={name} />
                          ) : withoutPhotos ? null : (
                            <span className="w-9 h-9 rounded-full bg-primary/10 shrink-0" aria-hidden />
                          )}
                          {name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </motion.nav>
        )}

        <InstallPrompt />

        {ristorante ? <RistoranteMenuFooter /> : (
        <motion.footer variants={fadeUp} className="pt-4 border-t border-border/60 space-y-1">
          <a href={`tel:${venue.phoneHref}`} className="flex items-center gap-3 py-2.5 text-sm font-sans text-foreground hover:text-primary transition-colors">
            <span className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0"><Phone className="w-4 h-4 text-primary" /></span>
            <span className="min-w-0">
              <span className="block text-[11px] text-muted-foreground">{t('call_us')}</span>
              <span dir="ltr" className="block">{venue.phone}</span>
            </span>
          </a>
          <a href={DEMO_MODE ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${venue.address}, ${venue.city}`)}` : brand.directionsUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 py-2.5 text-sm font-sans text-foreground hover:text-primary transition-colors">
            <span className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0"><MapPin className="w-4 h-4 text-primary" /></span>
            <span className="min-w-0">
              <span className="block text-[11px] text-muted-foreground">{t('find_us')}</span>
              <span className="block">{DEMO_MODE ? `${venue.address}, ${venue.city}` : say(brand.addressLine, locale)}</span>
            </span>
          </a>
          <Link to="/privacy/" className="block text-center text-[11px] text-muted-foreground font-sans hover:text-primary transition-colors pt-3">
            {t('privacy_security')}
          </Link>
        </motion.footer>
        )}
      </motion.main>

      <AnimatePresence>
        {sheetItem && <DishSheet row={sheetItem} canOrder={seated} onClose={() => setSheetItem(null)} />}
      </AnimatePresence>

      {seated && <CartBar />}

      <AlertDialog open={confirmLeave} onOpenChange={setConfirmLeave}>
        <AlertDialogContent className="max-w-sm rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif">{t('leave_table_q')}</AlertDialogTitle>
            <AlertDialogDescription>{t('leave_table_body')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel className="min-h-[44px] rounded-xl">{t('stay')}</AlertDialogCancel>
            <AlertDialogAction className="min-h-[44px] rounded-xl" onClick={() => navigate(changeTableHref())}>{t('leave')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default GuestMenu;
