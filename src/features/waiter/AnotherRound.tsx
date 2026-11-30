/**
 * "Another round" on the guest's tab (slot 'guest.tab.after-orders'): the last round's
 * drinks go into the guest's cart with one tap, from where they are sent as usual. What is
 * sold out is named in the message, never left out without a word. Shown once the table has
 * ordered a drink.
 */
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import type { SlotProps } from '@/components/slots';
import { getLocalizedName, useI18n } from '@/lib/i18n';
import { anotherRound, tableTab } from './api';
import { addRoundToCart } from './round-to-cart';
import { useTableText } from './strings';

export default function AnotherRound({ sessionId, sessionToken, lang }: SlotProps['guest.tab.after-orders']) {
  const tt = useTableText();
  const { list } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  // The tab page's own read (same key): no second request.
  const tab = useQuery({ queryKey: ['guest-tab', sessionId, sessionToken], queryFn: () => tableTab(sessionId, sessionToken), staleTime: 5_000 });
  const hasDrinks = (tab.data?.orders ?? []).some((o) =>
    !['cancelled', 'awaiting_payment', 'payment_failed'].includes(o.status) && o.order_items.some((l) => l.station === 'bar'));
  if (!hasDrinks) return null;

  const openCart = () => {
    const params = new URLSearchParams();
    for (const key of ['table', 'token']) { const v = searchParams.get(key); if (v) params.set(key, v); }
    const qs = params.toString();
    navigate(`/cart${qs ? `?${qs}` : ''}`);
  };

  const again = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const round = await anotherRound(sessionId, { sessionToken });
      const { added, skipped } = addRoundToCart(round);
      const name = (x: { name: string | null; name_bs: string | null; name_ar: string | null; quantity: number }) =>
        `${x.quantity > 1 ? `${x.quantity}× ` : ''}${x.name ? getLocalizedName({ name: x.name, name_bs: x.name_bs, name_ar: x.name_ar }, lang) : ''}`;
      const leftOut = [...round.unavailable, ...skipped].map(name);
      if (added.length === 0 && leftOut.length === 0) toast.info(tt('round_nothing'));
      else if (added.length === 0) toast.warning(tt('round_none_available', { list: list(leftOut) }), { duration: 9000 });
      else {
        toast.success(tt('round_added', { list: list(added.map(name)) }), {
          description: leftOut.length > 0 ? tt('round_left_out', { list: list(leftOut) }) : undefined,
          duration: leftOut.length > 0 ? 9000 : 5000,
          action: { label: tt('open_cart'), onClick: openCart },
        });
      }
    } catch {
      toast.error(tt('round_failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-4 mt-3">
      <button
        type="button"
        onClick={() => { void again(); }}
        disabled={busy}
        data-another-round
        className="flex min-h-[60px] w-full items-center gap-3 rounded-3xl border border-border/70 bg-card px-4 py-3 text-start shadow-[0_1px_2px_rgba(20,30,25,0.04)] transition-colors hover:bg-muted disabled:opacity-70"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary" aria-hidden>
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <RotateCcw className="h-5 w-5 rtl:-scale-x-100" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-sans text-[15px] font-semibold text-foreground">{tt('another_round')}</span>
          <span className="block font-sans text-[13px] text-muted-foreground">{tt('another_round_hint')}</span>
        </span>
      </button>
    </div>
  );
}
