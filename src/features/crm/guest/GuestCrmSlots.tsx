/**
 * What the guest card adds to two guest screens (registered in ../slots.tsx):
 * - under "Order sent" (guest.order-sent.after): the join card, or the guest's own card;
 * - at the end of the tab (guest.tab.footer): the card, a code field and the review ask.
 * Nothing shows when the restaurant has the guest card switched off. Ordering
 * never waits for any of it.
 */
import { useState } from 'react';
import { toast } from 'sonner';
import type { SlotProps } from '@/components/slots';
import { useCartStore } from '@/lib/cart-store';
import { useCrmText } from '../strings';
import JoinCard from './JoinCard';
import StampCard from './StampCard';
import { CodeEntry, ReviewAsk } from './TabExtras';
import { useGuestCrm } from './useGuestCrm';

const DISMISS_KEY = 'tirumi.crm.join-dismissed';

/** "Not now" holds for this table visit only (the session), never for good. */
function useDismissed(sessionId: string | null): [boolean, () => void] {
  const read = () => {
    try { return !!sessionId && sessionStorage.getItem(DISMISS_KEY) === sessionId; } catch { return false; }
  };
  const [dismissed, setDismissed] = useState(read);
  return [dismissed, () => {
    try { if (sessionId) sessionStorage.setItem(DISMISS_KEY, sessionId); } catch { /* this render only */ }
    setDismissed(true);
  }];
}

function GuestCard({ sessionId, sessionToken, compact }: { sessionId: string; sessionToken: string; compact: boolean }) {
  const ct = useCrmText();
  const { state, token, remember, refresh } = useGuestCrm(sessionId, sessionToken);
  const [dismissed, dismiss] = useDismissed(sessionId);
  if (!state?.enabled) return null;
  if (state.member && token) return <StampCard state={state} member={state.member} token={token} compact={compact} />;
  if (state.join_offered && !dismissed) {
    return (
      <JoinCard
        state={state} sessionId={sessionId} sessionToken={sessionToken} onDismiss={dismiss} startCollapsed
        onJoined={(t) => { remember(t); toast.success(ct('joined_toast')); void refresh(); }}
      />
    );
  }
  return null;
}

export function OrderSentGuestCard(_props: SlotProps['guest.order-sent.after']) {
  const { sessionId, sessionToken } = useCartStore();
  if (!sessionId || !sessionToken) return null;
  return (
    <div className="mt-6" data-crm-slot="order-sent">
      <GuestCard sessionId={sessionId} sessionToken={sessionToken} compact />
    </div>
  );
}

export function TabGuestCard({ sessionId, sessionToken }: SlotProps['guest.tab.footer']) {
  const { state, venue } = useGuestCrm(sessionId, sessionToken);
  if (!state?.enabled) return null;
  return (
    <div className="mx-4 mt-3 space-y-3" data-crm-slot="tab">
      <GuestCard sessionId={sessionId} sessionToken={sessionToken} compact={false} />
      {state.codes_enabled && <CodeEntry sessionId={sessionId} sessionToken={sessionToken} currency={state.currency} />}
      {venue.reviewUrl && <ReviewAsk reviewUrl={venue.reviewUrl} venueName={state.venue_name} />}
    </div>
  );
}
