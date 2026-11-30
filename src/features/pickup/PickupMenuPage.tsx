/**
 * /pickup: the take-away menu. The guest has no table: they pick dishes (the
 * same dish sheet as at the table, so options, combos, menu times, sold-out and
 * prices for the day all apply), then go to the checkout to pick a time.
 *
 * The cart is the app's one cart (src/lib/cart-store): what the dish sheet adds
 * lands there, and the take-away checkout sends it to guest_place_pickup_order.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Clock3, PauseCircle, Plus, ShoppingBag } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { getLocalizedName, useLanguageStore } from '@/lib/i18n';
import { rememberPrices } from '@/lib/promotions';
import type { MenuItemRow } from '@/lib/promotions-api';
import { useCartStore } from '@/lib/cart-store';
import { usePageMeta } from '@/lib/seo/page-meta';
import SmartImage from '@/components/ui/SmartImage';
import DishSheet from '@/components/guest/DishSheet';
import LanguageSelector from '@/components/guest/LanguageSelector';
import { PriceTag } from '@/components/guest/PriceTag';
import { useGuestMenuTime } from '@/features/menu-time/useGuestMenuTime';
import { useGuestPickup } from './api';
import { clock, minutesUntil, PICKUP_CHECKOUT_PATH, PICKUP_PATH, whenText } from './model';
import { usePickupT } from './strings';

type Row = MenuItemRow;
interface Cat { id: string; name: string; name_bs: string | null; name_ar: string | null; sort_order: number }
interface Sub { id: string; category_id: string; name: string; name_bs: string | null; name_ar: string | null; sort_order: number }

async function fetchMenu() {
  const [cats, subs, items] = await Promise.all([
    supabase.from('categories').select('*').order('sort_order'),
    supabase.from('subcategories').select('*').order('sort_order'),
    supabase.from('menu_items').select('*').order('sort_order'),
  ]);
  const error = cats.error ?? subs.error ?? items.error;
  if (error) throw error;
  const rows = (items.data ?? []) as unknown as Row[];
  // Whatever the dish sheet adds is added at this price (the cart's price book).
  rememberPrices(rows);
  return { categories: (cats.data ?? []) as unknown as Cat[], subcategories: (subs.data ?? []) as unknown as Sub[], items: rows };
}

export default function PickupMenuPage() {
  const say = usePickupT();
  const locale = useLanguageStore((s) => s.locale);
  const navigate = useNavigate();
  const pickup = useGuestPickup();
  const menu = useQuery({ queryKey: ['pickup', 'menu'], queryFn: fetchMenu, staleTime: 5 * 60_000 });
  const menuTime = useGuestMenuTime();
  const items = useCartStore((s) => s.items);
  const count = items.reduce((n, i) => n + i.quantity, 0);
  const total = items.reduce((n, i) => n + i.price * i.quantity, 0);
  const [sheet, setSheet] = useState<Row | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const sectionRefs = useRef(new Map<string, HTMLElement>());

  usePageMeta({ title: `${say('title')} · ${pickup.data?.venue_name ?? ''}`, description: say('intro'), path: PICKUP_PATH, locale, alternates: null });

  const state = pickup.data;
  const tz = state?.time_zone ?? 'Europe/Sarajevo';
  const paused = !!state?.paused_until;
  // Today's first free time, else (when the restaurant takes orders ahead) the first free time of a coming day.
  const nextSlot = state?.slots?.find((s) => s.available) ?? state?.days?.flatMap((d) => d.slots).find((s) => s.available) ?? null;
  const canOrder = !!state?.enabled && !paused && state.ordering_enabled !== false && (!!state.asap?.available || !!nextSlot);

  const sections = useMemo(() => {
    const d = menu.data;
    if (!d) return [];
    const bySub = new Map<string, Row[]>();
    for (const it of d.items) {
      if ((it as { deleted_at?: string | null }).deleted_at) continue;
      const list = bySub.get(it.subcategory_id) ?? [];
      list.push(it);
      bySub.set(it.subcategory_id, list);
    }
    return d.categories.map((c) => ({
      cat: c,
      subs: d.subcategories.filter((s) => s.category_id === c.id).map((s) => ({ sub: s, rows: bySub.get(s.id) ?? [] }))
        .filter((s) => s.rows.length > 0),
    })).filter((c) => c.subs.length > 0);
  }, [menu.data]);

  useEffect(() => { if (!active && sections[0]) setActive(sections[0].cat.id); }, [sections, active]);

  const jump = (id: string) => {
    setActive(id);
    const el = sectionRefs.current.get(id);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 120, behavior: 'smooth' });
  };

  const banner = (() => {
    if (!state) return null;
    if (!state.enabled) return { tone: 'muted', icon: Clock3, text: say('off') };
    if (paused) return { tone: 'accent', icon: PauseCircle, text: say('paused', { time: clock(state.paused_until, tz) }) };
    if (state.asap?.available) return { tone: 'primary', icon: Clock3, text: say('ready_in', { n: Math.max(5, minutesUntil(state.asap.ready_by, new Date(state.now ?? Date.now()))) }) };
    if (nextSlot) return { tone: 'primary', icon: Clock3, text: say('next_time', { time: whenText(nextSlot.start, tz, state.now, locale, { today: say('day_today'), tomorrow: say('day_tomorrow') }) }) };
    return { tone: 'muted', icon: Clock3, text: say('closed_today') };
  })();

  return (
    <div className="min-h-screen bg-background pb-32" data-testid="pickup-menu">
      <header className="sticky top-0 z-30 glass">
        <div className="flex items-center gap-3 px-4 pt-4 pb-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-sans font-medium uppercase tracking-[0.14em] text-muted-foreground">{state?.venue_name ?? ' '}</p>
            <h1 className="font-serif text-[24px] font-semibold leading-tight tracking-tight text-foreground">{say('title')}</h1>
          </div>
          <LanguageSelector />
        </div>
        {sections.length > 1 && (
          <nav aria-label={say('all_dishes')} className="flex gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none]">
            {sections.map(({ cat }) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => jump(cat.id)}
                aria-current={active === cat.id ? 'true' : undefined}
                className={`min-h-[40px] shrink-0 rounded-full border px-4 text-sm font-sans font-medium transition-colors ${
                  active === cat.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/40'}`}
              >
                {getLocalizedName(cat, locale)}
              </button>
            ))}
          </nav>
        )}
        <div className="h-px bg-gradient-to-r from-transparent via-primary/20 to-transparent" />
      </header>

      <p className="px-4 pt-4 text-sm font-sans text-muted-foreground">{say('intro')}</p>
      {banner && (
        <div
          role="status"
          data-testid="pickup-banner"
          className={`mx-4 mt-3 flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-sans ${
            banner.tone === 'primary' ? 'border-primary/25 bg-primary/5 text-foreground'
              : banner.tone === 'accent' ? 'border-accent/40 bg-accent/10 text-foreground' : 'border-border bg-muted/40 text-muted-foreground'}`}
        >
          <banner.icon className={`h-4 w-4 shrink-0 ${banner.tone === 'primary' ? 'text-primary' : banner.tone === 'accent' ? 'text-accent' : ''}`} aria-hidden />
          <span>{banner.text}</span>
        </div>
      )}

      {menu.isLoading && (
        <div className="space-y-3 px-4 pt-6" aria-hidden>
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-[92px] animate-pulse rounded-2xl bg-muted/60" />)}
        </div>
      )}

      {sections.map(({ cat, subs }) => (
        <section
          key={cat.id}
          ref={(el) => { if (el) sectionRefs.current.set(cat.id, el); }}
          aria-labelledby={`cat-${cat.id}`}
          className="px-4 pt-6"
        >
          <h2 id={`cat-${cat.id}`} className="font-serif text-xl font-semibold text-foreground">{getLocalizedName(cat, locale)}</h2>
          {subs.map(({ sub, rows }) => (
            <div key={sub.id} className="mt-3">
              {subs.length > 1 && (
                <h3 className="mb-2 text-xs font-sans font-semibold uppercase tracking-[0.12em] text-muted-foreground">{getLocalizedName(sub, locale)}</h3>
              )}
              <ul className="divide-y divide-border/70 overflow-hidden rounded-3xl border border-border/70 bg-card">
                {rows.map((row) => {
                  const time = menuTime.dish(row);
                  if (time.hidden) return null;
                  const off = !row.is_available || !!time.label;
                  const name = getLocalizedName(row, locale);
                  const desc = locale === 'bs' ? row.description_bs || row.description : locale === 'ar' ? row.description_ar || row.description : row.description;
                  return (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => setSheet(row)}
                        className={`flex w-full items-center gap-3.5 px-3.5 py-3 text-start transition-colors hover:bg-muted/40 ${off ? 'opacity-60' : ''}`}
                        data-testid="pickup-dish"
                      >
                        {row.image_url ? (
                          <SmartImage src={row.image_url} id={row.id} alt="" width={72} height={72} square sizes="72px"
                            wrapperClassName="h-[72px] w-[72px] shrink-0 rounded-2xl" />
                        ) : <div className="h-[72px] w-[72px] shrink-0 rounded-2xl bg-muted" aria-hidden />}
                        <span className="min-w-0 flex-1">
                          <span className="block font-sans text-[15px] font-semibold leading-snug text-foreground">{name}</span>
                          {desc && <span className="mt-0.5 line-clamp-2 block text-[13px] font-sans leading-snug text-muted-foreground">{desc}</span>}
                          <span className="mt-1 flex items-center gap-2 text-sm font-sans font-semibold text-foreground">
                            <PriceTag price={Number(row.price)} />
                            {off && <span className="text-xs font-medium text-muted-foreground">{time.label ?? say('sold_out')}</span>}
                          </span>
                        </span>
                        {!off && canOrder && (
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-primary/30 text-primary" aria-label={`${say('add')} ${name}`}>
                            <Plus className="h-5 w-5" aria-hidden />
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      ))}

      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 bg-gradient-to-t from-background via-background/95 to-transparent">
          <button
            type="button"
            onClick={() => navigate(PICKUP_CHECKOUT_PATH)}
            data-testid="pickup-view-order"
            className="mx-auto flex min-h-[56px] w-full max-w-xl items-center gap-3 rounded-full bg-primary px-5 text-primary-foreground shadow-lg shadow-primary/20"
          >
            <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-primary-foreground/15 px-2 text-sm font-sans font-semibold tabular-nums">{count}</span>
            <span className="flex-1 text-start font-sans text-[15px] font-semibold">{say('view_order')}</span>
            <PriceTag price={total} bare={false} className="font-sans text-[15px] font-semibold" saleClassName="" />
            <ChevronRight className="h-5 w-5 rtl:rotate-180" aria-hidden />
          </button>
        </div>
      )}

      {sheet && <DishSheet row={sheet} canOrder={canOrder} onClose={() => setSheet(null)} />}
      {!menu.isLoading && sections.length === 0 && (
        <div className="flex flex-col items-center px-6 py-20 text-center">
          <ShoppingBag className="h-8 w-8 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-sans text-sm text-muted-foreground">{say('empty')}</p>
          <Link to="/menu" className="mt-4 text-sm font-sans text-primary underline">{say('back_to_menu')}</Link>
        </div>
      )}
    </div>
  );
}
