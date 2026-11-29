/**
 * A cart line's options, under its name, one per line: "Oat milk (+0,50 KM)", "2 × Extra shot
 * (+2,00 KM)", "No onion". Small and muted like a combo's parts; a removal ("No onion") is set in the ink colour so it is
 * not missed, a price change shows when the option is not free. When the server refused the
 * line for its options (a stale cart), says what to do.
 */
import type { CartItem } from '@/lib/cart-store';
import { useCartStore } from '@/lib/cart-store';
import { getLocalizedName, useLanguageStore } from '@/lib/i18n';
import { guestModifierLines } from './model';
import { modifierText } from './strings';
import { useGuestModifierState } from './guest-state';
import { useDeltaLabel } from './useDeltaLabel';

const LineOptions = ({ item }: { item: CartItem }) => {
  const locale = useLanguageStore((s) => s.locale);
  const deltaLabel = useDeltaLabel();
  const dishId = item.menuItemId ?? item.id;
  const blocked = useCartStore((s) => s.unavailableIds.includes(dishId) || s.unavailableIds.includes(item.id));
  const stale = useGuestModifierState((s) => s.staleDishes.includes(dishId));
  const lines = guestModifierLines(item.modifiers, locale);
  if (lines.length === 0 && !(blocked && stale)) return null;
  return (
    <>
      {lines.length > 0 && (
        <ul
          className="mt-0.5 space-y-0.5 text-[13px] font-sans text-muted-foreground leading-snug"
          aria-label={modifierText('options_of', locale, { name: getLocalizedName(item, locale) })}
          data-line-options
        >
          {lines.map((l, i) => {
            const delta = deltaLabel(l.price_delta_minor * l.quantity);
            // One option per line. The name stays whole while it fits the text column; the price
            // change is one chunk that moves to the next line as a whole when it does not fit beside
            // the name. A name longer than the column wraps inside itself, as the last resort.
            return (
              <li key={item.modifiers![i].option_id} className="flex max-w-full flex-wrap items-baseline gap-x-1.5">
                <span className={l.removal ? 'font-medium text-foreground' : undefined}>{l.text}</span>
                {delta && <span dir="ltr" className="whitespace-nowrap tabular-nums">{delta}</span>}
              </li>
            );
          })}
        </ul>
      )}
      {blocked && stale && (
        <p className="text-[13px] font-sans text-destructive mt-0.5">{modifierText('options_changed_line', locale)}</p>
      )}
    </>
  );
};

export default LineOptions;
