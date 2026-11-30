/**
 * The guest card's state at this table (crm_guest_state), for the guest's phone.
 * Polls every 4 seconds only while the guest is confirming their number on
 * WhatsApp, so the stamp card appears the moment their message arrives.
 */
import { useCallback, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useVenue } from '@/hooks/useVenue';
import { useLanguageStore } from '@/lib/i18n';
import { guestState, type GuestCrmState } from '../api';
import { forgetGuestToken, guestToken, saveGuestToken } from '../guest-model';

export const GUEST_STATE_KEY = (sessionId: string | null) => ['crm', 'guest-state', sessionId] as const;

export function useGuestCrm(sessionId: string | null, sessionToken: string | null) {
  const venue = useVenue();
  const locale = useLanguageStore((s) => s.locale);
  const qc = useQueryClient();
  const [token, setToken] = useState<string | null>(() => guestToken(venue.dbId));

  useEffect(() => { setToken(guestToken(venue.dbId)); }, [venue.dbId]);

  const query = useQuery<GuestCrmState>({
    queryKey: [...GUEST_STATE_KEY(sessionId), token, locale],
    queryFn: () => guestState(sessionId as string, sessionToken as string, token, locale),
    enabled: !!sessionId && !!sessionToken,
    staleTime: 15_000,
    retry: 1,
    refetchInterval: (q) => (q.state.data?.member && !q.state.data.member.verified ? 4000 : false),
  });

  // A token the server no longer knows (the card was deleted): drop it so the join card comes back.
  useEffect(() => {
    if (token && query.data?.enabled && query.data.member === null) {
      forgetGuestToken(venue.dbId);
      setToken(null);
    }
  }, [token, query.data, venue.dbId]);

  const remember = useCallback((t: string) => {
    saveGuestToken(venue.dbId, t);
    setToken(t);
  }, [venue.dbId]);

  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: GUEST_STATE_KEY(sessionId) }), [qc, sessionId]);

  return { state: query.data ?? null, loading: query.isLoading, error: query.error as Error | null, token, remember, refresh, venue };
}
