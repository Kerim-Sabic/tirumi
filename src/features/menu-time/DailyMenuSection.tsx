/**
 * Today's published daily menu ("Dnevni meni") at the top of the guest menu
 * home: its title, the restaurant's note, and its dishes as rows in the
 * menu's own card, each opening the dish sheet (where Add lives), the way
 * the home's promotion rows do (src/components/guest/HomePromotions.tsx).
 *
 * Nothing at all when no daily menu is published for today. Prices are what
 * the server charges for the dish: its price for the day when the restaurant
 * gave it one (else its menu price, with a running sale), with the menu price
 * struck through beside it when that is higher, the way a sale looks (model.ts).
 */
import { motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import SmartImage from '@/components/ui/SmartImage';
import { PriceTag } from '@/components/guest/PriceTag';
import { getLocalizedDescription, getLocalizedName, useI18n } from '@/lib/i18n';
import { fadeUp, PRESS_SCALE } from '@/lib/motion';
import { rememberPrices, saleView } from '@/lib/promotions';
import type { MenuItemRow } from '@/lib/promotions-api';
import { useVenue } from '@/hooks/useVenue';
import type { DailyMenuEntry } from './model';
import { dailyMenuNote, dailyMenuTitle } from './guest';
import { useMenuTimeT } from './strings';
import { useGuestMenuTime } from './useGuestMenuTime';

/** The full rows of the daily menu's dishes: the sheet needs every field (allergens above all). */
function useDailyRows(ids: string[]) {
  return useQuery({
    queryKey: ['menu-time', 'daily-rows', ids.join(',')],
    queryFn: async () => {
      const { data, error } = await supabase.from('menu_items').select('*').in('id', ids);
      if (error) throw error;
      const rows = (data ?? []) as MenuItemRow[];
      rememberPrices(rows);
      return rows;
    },
    enabled: ids.length > 0,
    staleTime: 5 * 60_000,
  });
}

const DailyMenuSection = ({ onOpen }: { onOpen: (item: MenuItemRow) => void }) => {
  const { state, dish, now } = useGuestMenuTime();
  const menu = state?.daily_menu ?? null;
  const entries = [...(menu?.entries ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  const { data: rows = [] } = useDailyRows(entries.map((e) => e.menu_item_id));
  const { locale } = useI18n();
  const mt = useMenuTimeT();
  const printed = useVenue().look === 'ristorante';
  if (!menu || entries.length === 0) return null;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const title = dailyMenuTitle(menu, locale);
  const note = dailyMenuNote(menu, locale);

  return (
    <motion.section variants={fadeUp} aria-labelledby="daily-menu-title" data-daily-menu className={printed ? 'pt-8' : undefined}>
      {printed ? (
        <div className="mb-5 flex items-center gap-4">
          <span aria-hidden className="vi-hairline flex-1" />
          <h2 id="daily-menu-title" className="font-serif italic text-[26px] font-normal leading-none text-foreground text-center">{title}</h2>
          <span aria-hidden className="vi-hairline flex-1" />
        </div>
      ) : (
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <h2 id="daily-menu-title" className="font-serif text-lg font-semibold text-foreground">{title}</h2>
          <span className="shrink-0 text-xs font-sans font-medium text-muted-foreground">{mt('today')}</span>
        </div>
      )}
      {note && (
        <p dir="auto" className={`text-[13px] leading-snug font-sans text-muted-foreground mb-3 ${printed ? 'text-center' : ''}`}>{note}</p>
      )}
      <ul className={printed
        ? 'divide-y divide-border'
        : 'rounded-3xl bg-card border border-border/70 shadow-[0_1px_2px_rgba(20,30,25,0.04)] divide-y divide-border/70 overflow-hidden'}
      >
        {entries.map((entry) => (
          <DailyRow key={entry.menu_item_id} entry={entry} row={byId.get(entry.menu_item_id)} now={now.getTime()}
            label={byId.has(entry.menu_item_id) ? dish(byId.get(entry.menu_item_id)!).label : null}
            onOpen={onOpen} printed={printed} />
        ))}
      </ul>
    </motion.section>
  );
};

const DailyRow = ({ entry, row, label, now, onOpen, printed }: {
  entry: DailyMenuEntry; row?: MenuItemRow; label: string | null; now: number; onOpen: (item: MenuItemRow) => void; printed: boolean;
}) => {
  const { locale } = useI18n();
  const named = row ?? { name: entry.name ?? '', name_bs: entry.name_bs ?? null, name_ar: entry.name_ar ?? null };
  const name = getLocalizedName(named, locale);
  const description = row ? getLocalizedDescription(row, locale) : (
    (locale === 'bs' && entry.description_bs) || (locale === 'ar' && entry.description_ar) || entry.description || ''
  );
  // The dish's row knows a sale and, through the day-price book, its price for the day; until the row
  // is in, the entry says what is charged and what the menu price is.
  const sale = row && !label ? saleView(row, now) : null;
  const price = sale ? sale.price : entry.price_minor / 100;
  const regular = label ? null : sale ? sale.regular : entry.regular_price_minor != null ? entry.regular_price_minor / 100 : null;
  const image = row?.image_url ?? entry.image_url;
  return (
    <li>
      <motion.button
        type="button"
        whileTap={{ scale: PRESS_SCALE }}
        disabled={!row}
        onClick={() => row && onOpen(row)}
        // flex-wrap + the name's minimum width: with large text (200 %) the price goes under the name
        // instead of squeezing the name to one letter per line; at normal sizes nothing moves.
        className={`flex flex-wrap w-full min-h-[72px] items-center gap-3 text-start ${printed ? 'py-4' : 'px-4 py-3'} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring`}
      >
        <SmartImage
          src={image || undefined}
          id={entry.menu_item_id}
          alt=""
          width={56}
          height={56}
          sizes="56px"
          square
          wrapperClassName={`w-14 h-14 shrink-0 ${printed ? 'rounded-[3px]' : 'rounded-xl'} ${label ? 'opacity-45 saturate-50' : ''}`}
          fallbackText={name}
        />
        <span className="min-w-[5.5rem] flex-1">
          <span className={`block font-serif text-[15px] font-semibold leading-snug break-words ${label ? 'text-muted-foreground' : 'text-foreground'}`}>{name}</span>
          {label ? (
            <span className="mt-1 inline-flex px-2 py-0.5 rounded-full bg-foreground/80 text-[11px] font-sans font-semibold text-background">{label}</span>
          ) : description ? (
            <span className="block text-xs text-muted-foreground font-sans line-clamp-1">{description}</span>
          ) : null}
        </span>
        <span className={`shrink-0 ms-auto text-sm font-sans font-semibold ${label ? 'text-muted-foreground' : 'text-foreground'}`}>
          {/* On a phone the menu price goes under the price for the day, so the dish's name keeps its width. */}
          <PriceTag price={price} regular={regular} className="flex-col !items-end !gap-0 sm:flex-row sm:!items-baseline sm:!gap-1.5" />
        </span>
        <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
      </motion.button>
    </li>
  );
};

export default DailyMenuSection;
