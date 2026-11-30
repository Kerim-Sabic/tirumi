/**
 * The table's shared cart on a guest's phone (slot 'guest.tab.after-orders'): what everybody
 * at the table has put together, who added what, and one button that sends it all as one
 * order. The phone's own lines are the ones in its own cart; the others arrive from the
 * server every few seconds (src/lib/shared-cart.ts).
 */
import { useState } from 'react';
import { Loader2, Send, ShoppingBag, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { SlotProps } from '@/components/slots';
import type { CartItem } from '@/lib/cart-store';
import { getLocalizedName, useI18n } from '@/lib/i18n';
import { removeTableLine, sendTableCart, useSharedCart } from '@/lib/shared-cart';
import LineOptions from '@/features/modifiers/LineOptions';
import { snapshotToCart } from '@/features/modifiers/model';
import { refusedItemIds, type CartViewLine } from './api';
import { shownOptions } from './model';
import { useTableText } from './strings';

/** A cart line as workstream A's LineOptions reads one (it only looks at the names and the options). */
const asCartItem = (l: CartViewLine): CartItem => ({
  id: l.client_line_id, menuItemId: l.menu_item_id, name: l.name ?? '', name_bs: l.name_bs, name_ar: l.name_ar,
  price: (l.unit_price_minor ?? 0) / 100, quantity: l.quantity, modifiers: snapshotToCart(shownOptions(l.modifiers)),
});

export default function TableCart({ lang }: SlotProps['guest.tab.after-orders']) {
  const cart = useSharedCart((s) => s.cart);
  const tt = useTableText();
  const { price, t } = useI18n();
  const [sending, setSending] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  if (!cart || cart.enabled === false || cart.lines.length === 0) return null;
  const blocked = cart.lines.some((l) => l.problem);
  const who = (l: CartViewLine) => (l.mine ? tt('you') : l.by === 'waiter' ? tt('waiter') : l.guest_label || tt('guest'));
  const dish = (l: CartViewLine) => (l.name ? getLocalizedName({ name: l.name, name_bs: l.name_bs, name_ar: l.name_ar }, lang) : t('menu_item_fallback'));

  const send = async () => {
    if (sending) return;
    setSending(true);
    const result = await sendTableCart();
    setSending(false);
    if (result.status === 'placed') {
      const code = result.order.order_code ?? '';
      toast.success(tt(result.order.held ? 'sent_held' : 'sent', { code }));
    } else if (result.status === 'empty') {
      const last = result.order.cart.last_order;
      toast.info(last?.by ? tt('already_sent', { name: last.by, code: last.order_code ?? '' }) : tt('already_sent_anon', { code: last?.order_code ?? '' }));
    } else {
      const ids = refusedItemIds(result.error);
      const names = cart.lines.filter((l) => ids.includes(l.menu_item_id)).map(dish);
      toast.error(names.length > 0 ? tt('not_sent_unavailable', { dish: names.join(', ') }) : tt('not_sent'));
    }
  };

  const remove = async (l: CartViewLine) => {
    setRemoving(l.client_line_id);
    try { await removeTableLine(l.client_line_id); } catch { toast.error(tt('not_sent')); }
    setRemoving(null);
  };

  return (
    <section
      id="table-cart"
      aria-label={tt('table_cart')}
      data-table-cart
      className="mx-4 mt-3 scroll-mt-20 rounded-3xl border border-border/70 bg-card p-4 shadow-[0_1px_2px_rgba(20,30,25,0.04)]"
    >
      <div className="flex items-center gap-2">
        <ShoppingBag className="h-4 w-4 text-primary" aria-hidden />
        <h2 className="font-serif text-lg font-semibold text-foreground">{tt('table_cart')}</h2>
      </div>
      <p className="mt-0.5 text-[13px] font-sans leading-snug text-muted-foreground">{tt('table_cart_hint')}</p>

      <ul className="mt-3 divide-y divide-border/70">
        {cart.lines.map((l) => (
          <li key={l.client_line_id} className="flex items-start gap-2 py-2.5" data-cart-line={l.client_line_id}>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-sans text-foreground">
                <span className="me-1.5 tabular-nums text-muted-foreground">{l.quantity}×</span>
                <span className={l.problem ? 'text-muted-foreground line-through' : ''}>{dish(l)}</span>
              </p>
              <LineOptions item={asCartItem(l)} />
              {l.notes && <p className="text-[13px] font-sans leading-snug text-muted-foreground">{l.notes}</p>}
              {l.problem && <p className="mt-0.5 text-[13px] font-sans text-destructive">{tt(l.problem === 'sold_out' ? 'sold_out_line' : 'options_line')}</p>}
              <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-sans font-semibold ${l.mine ? 'bg-primary/10 text-primary-strong' : 'bg-muted text-foreground'}`}>
                {who(l)}
              </span>
            </div>
            {l.line_total_minor !== null && <span className="shrink-0 pt-0.5 text-sm font-sans tabular-nums text-muted-foreground">{price(l.line_total_minor / 100)}</span>}
            <button
              type="button"
              onClick={() => { void remove(l); }}
              disabled={removing !== null || sending}
              aria-label={tt('remove_line', { dish: dish(l) })}
              className="-me-2 -mt-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-50"
            >
              {removing === l.client_line_id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
            </button>
          </li>
        ))}
      </ul>

      <div className="mt-1 flex items-baseline justify-between border-t border-border/70 pt-3">
        <span className="text-sm font-sans text-muted-foreground">{tt('cart_total')}</span>
        <span className="text-[17px] font-sans font-semibold tabular-nums text-foreground">{price(cart.total_minor / 100)}</span>
      </div>
      <Button
        onClick={() => { void send(); }}
        disabled={sending || blocked}
        className="mt-3 h-14 w-full gap-2 rounded-2xl bg-primary font-sans text-base font-semibold hover:bg-sage-dark"
      >
        {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
        {sending ? tt('sending') : tt('send_table')}
      </Button>
    </section>
  );
}
