import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, X, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useT, useLanguageStore, getLocalizedName, getLocalizedDescription, useI18n } from '@/lib/i18n';
import { useCartStore } from '@/lib/cart-store';
import SmartImage from '@/components/ui/SmartImage';
import { useVenue } from '@/hooks/useVenue';
import { brandFor, say } from '@/lib/brand';
import { track } from '@/lib/analytics';
import { haptic } from '@/lib/haptics';
import { emitAdd } from '@/lib/cart-fx';
import { PriceTag, SaleBadge } from '@/components/guest/PriceTag';
import { useComboMap } from '@/lib/promotions-api';
import { useItemsNeedingOptions } from '@/features/modifiers/api';
import { knownPrices, saleView } from '@/lib/promotions';
import { useGuestMenuTime } from '@/features/menu-time/useGuestMenuTime';

interface SearchRow {
  id: string;
  name: string;
  name_bs: string | null;
  name_ar: string | null;
  description: string | null;
  description_bs: string | null;
  description_ar: string | null;
  price: number;
  image_url: string | null;
  dietary_tags: string[];
  merchandising_tags: string[];
  is_available: boolean;
  subcategory_id: string;
  category_name: string;
}

interface Props {
  /** Only show the quick-add button when the guest has a table session. */
  canOrder: boolean;
  /** Open a dish's sheet — for a combo, whose parts are chosen there. */
  onOpenItem?: (id: string) => void;
}

/**
 * Global menu search.
 *
 * Category-scoped search already exists inside a category; this is the one a
 * guest actually reaches for — "where is the water?" — from the landing page,
 * across every category and all three languages.
 *
 * Sold-out matches are shown rather than hidden: a guest who searched for a
 * dish deserves to be told it is unavailable instead of concluding the search
 * is broken. They simply cannot be added.
 */
const MenuSearch = ({ canOrder, onOpenItem }: Props) => {
  const t = useT();
  // The restaurant's own hint ("Search dishes and drinks…" where it serves both), else a plain one.
  const hint = brandFor(useVenue().slug).searchHint;
  const { priceBare } = useI18n();
  const locale = useLanguageStore((s) => s.locale);
  const addItem = useCartStore((s) => s.addItem);
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const trimmed = deferred.trim();

  const { data = [], isFetching, isError } = useQuery({
    queryKey: ['menu-search', trimmed, locale],
    queryFn: async (): Promise<SearchRow[]> => {
      const { data: rows, error } = await supabase.rpc('guest_search_menu' as never, {
        _query: trimmed,
        _limit: 20,
      } as never);
      if (error) throw error;
      return ((rows ?? []) as SearchRow[]).map((r) => ({ ...r, price: Number(r.price) }));
    },
    enabled: trimmed.length >= 2,
    staleTime: 60_000,
  });

  // One event per search a guest actually settled on, not one per keystroke:
  // "bu", "bur", "burg" were each counted as a search, and a cache hit or a
  // language change re-counted them.
  const lastTracked = React.useRef('');
  useEffect(() => {
    if (trimmed.length < 2 || isFetching || isError) return;
    const timer = setTimeout(() => {
      if (lastTracked.current === trimmed) return;
      lastTracked.current = trimmed;
      track(data.length === 0 ? 'search_no_results' : 'search_performed', { length: trimmed.length, results: data.length });
    }, 900);
    return () => clearTimeout(timer);
  }, [trimmed, isFetching, isError, data.length]);

  // A result's course in the guest's language: the category row both menu pages
  // have already loaded, else the app's own word for it, else its name as it is.
  const queryClient = useQueryClient();
  const courseName = (name: string) => {
    const row = queryClient.getQueryData<Parameters<typeof getLocalizedName>[0][]>(['categories'])?.find((c) => c.name === name);
    if (row) return getLocalizedName(row, locale);
    const translated = t(name.toLowerCase());
    return translated === name.toLowerCase() ? name : translated;
  };

  // Sold out, "back at 16:00", "Available from 11:30", or left out where the pack hides dishes outside their dayparts (src/features/menu-time).
  const { dish } = useGuestMenuTime();
  const grouped = useMemo(() => data.filter((item) => !dish(item).hidden), [data, dish]);
  const comboMap = useComboMap();
  const needOptions = useItemsNeedingOptions(grouped.map((i) => i.id));
  const active = trimmed.length >= 2;

  return (
    <div className="mb-3">
      <div className="relative">
        <Search className="w-4 h-4 text-muted-foreground absolute top-1/2 -translate-y-1/2 start-4 pointer-events-none" aria-hidden />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={hint ? say(hint, locale) : t('search_placeholder_menu')}
          aria-label={t('search')}
          // 16px: anything smaller and iOS zooms the page in on focus and leaves it zoomed.
          // Our own × clears it, so not the browser's as well.
          className="w-full h-12 rounded-2xl border border-border bg-card ps-11 pe-11 font-sans text-base text-foreground placeholder:text-muted-foreground/70 outline-none focus-visible:ring-2 focus-visible:ring-primary/40 [&::-webkit-search-cancel-button]:appearance-none"
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            aria-label={t('clear_search')}
            className="absolute top-1/2 -translate-y-1/2 end-0.5 w-11 h-11 rounded-full grid place-items-center text-muted-foreground hover:bg-muted transition-colors"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        )}
      </div>

      {active && (
        <div className="mt-2" aria-live="polite">
          {isError ? (
            <p className="py-6 text-center text-sm font-sans text-muted-foreground" role="alert">{t('load_failed')}</p>
          ) : grouped.length === 0 && !isFetching ? (
            <div className="py-8 text-center">
              <p className="font-serif text-base font-semibold text-foreground">{t('search_no_results')}</p>
              <p className="text-sm text-muted-foreground font-sans mt-1">{t('search_no_results_sub')}</p>
            </div>
          ) : (
            <>
            <ul className="space-y-2" data-search-results>
              {grouped.map((item) => {
                const name = getLocalizedName(item, locale);
                const description = getLocalizedDescription(item, locale);
                // Search rows carry no sale columns; the menu reads that did are remembered. A dish on
                // today's daily menu shows its price for the day either way.
                const known = knownPrices(item.id);
                const sale = saleView(known && Number(known.price) === item.price ? known : { id: item.id, price: item.price });
                const isCombo = comboMap.has(item.id);
                const needsOptions = needOptions.has(item.id);
                const unavailable = dish(item).label;
                return (
                  <li key={item.id} className="card-lux p-3 flex items-center gap-3">
                    <SmartImage
                      src={item.image_url || undefined}
                      id={item.id}
                      alt=""
                      width={56}
                      height={56}
                      sizes="56px"
                      square
                      wrapperClassName="w-14 h-14 rounded-xl shrink-0"
                      fallbackText={name}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-serif text-[15px] font-semibold text-foreground leading-tight truncate">{name}</p>
                      <p className="text-xs text-muted-foreground font-sans">{courseName(item.category_name)}</p>
                      {description && (
                        <p className="text-xs text-muted-foreground font-sans truncate">{description}</p>
                      )}
                    </div>
                    <div className="text-end shrink-0 flex flex-col items-end">
                      {sale && <SaleBadge label={known?.sale_label} percentOff={sale.percentOff} day={sale.day} className="mb-0.5" />}
                      <p className="text-sm font-sans font-semibold text-foreground">
                        <PriceTag price={sale ? sale.price : item.price} regular={sale?.regular} />
                      </p>
                      {unavailable ? (
                        <span className="text-xs font-sans font-medium text-muted-foreground">{unavailable}</span>
                      ) : canOrder && isCombo && onOpenItem ? (
                        <button
                          onClick={() => { haptic('tick'); onOpenItem(item.id); }}
                          aria-label={t('combo_choose_for', { name })}
                          className="mt-1 h-11 px-3.5 rounded-full border border-primary text-primary font-sans font-semibold text-xs inline-flex items-center gap-1 hover:bg-primary/5 transition-colors tap-sm"
                        >
                          {t('combo_open')}
                        </button>
                      ) : canOrder && !isCombo ? (
                        <button
                          onClick={(e) => {
                            // A dish with a required option is chosen in its sheet first.
                            if (needsOptions && onOpenItem) { haptic('tick'); onOpenItem(item.id); return; }
                            addItem({ id: item.id, menuItemId: item.id, name: item.name, name_bs: item.name_bs, name_ar: item.name_ar, price: item.price, image_url: item.image_url || undefined });
                            track('item_added', { item_id: item.id, source: 'search' });
                            emitAdd({ id: item.id, imageUrl: item.image_url, from: e.currentTarget.getBoundingClientRect(), name });
                            haptic('add');
                          }}
                          aria-label={`${t('add_to_order')} — ${name}`}
                          className="mt-1 h-11 px-3.5 rounded-full bg-primary text-primary-foreground font-sans font-semibold text-xs inline-flex items-center gap-1 hover:bg-sage-dark transition-colors tap-sm"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden /> {t('add')}
                        </button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
              {/* Prices here are bare ("12,50"); the currency is said once. */}
              <p className="pt-2 px-1 text-xs font-sans text-muted-foreground">{t('prices_in_km')}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default MenuSearch;
