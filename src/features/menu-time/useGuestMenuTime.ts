/**
 * The guest menu's one read of workstream D: guest_get_menu_time(), shared by
 * every screen of a menu view (home, category, dish sheet, search) through
 * one react-query cache entry, so a view makes one call however many cards
 * ask.
 *
 * Fresh without hammering the server: read again when the guest comes back
 * to the tab (if older than 30 s), every minute while the page is visible,
 * and just after the next moment the menu changes on its own (a daypart
 * starting, a "sold out until" passing): nextRefreshDelay(). The clock the
 * labels are judged at moves at that moment too, so "Available from 11:30"
 * becomes an Add button at 11:30 without a reload, even before the answer
 * is back.
 *
 * Where the server has no D yet (an older database), the read fails quietly
 * and every dish is judged by its own row, as before.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLanguageStore } from '@/lib/i18n';
import { useVenue } from '@/hooks/useVenue';
import type { OrderableItem } from '@/lib/availability';
import { fetchMenuTime, MENU_TIME_KEYS } from './api';
import { itemStateMap, type ItemTimeState, type MenuTimeState } from './model';
import { dishTime, menuTimeZone, nextRefreshDelay, type DishTime, type OutOfDaypart } from './guest';

/** The query options of the guest read (exported for tests). */
export const guestMenuTimeQuery = {
  queryKey: MENU_TIME_KEYS.guest(),
  queryFn: fetchMenuTime,
  staleTime: 30_000,
  refetchOnWindowFocus: true,
  refetchInterval: (query: { state: { data?: MenuTimeState | null } }) => nextRefreshDelay(query.state.data, new Date()),
  retry: 1,
} as const;

export interface GuestMenuTime {
  state: MenuTimeState | null;
  /** The clock the labels were judged at. */
  now: Date;
  /** D's state of one dish, when D affects it. */
  stateOf: (id: string) => ItemTimeState | undefined;
  /** Label, hidden, "only N left" for a dish row (it needs its id and its availability columns). */
  dish: (item: OrderableItem & { id: string }) => DishTime;
}

export function useGuestMenuTime(enabled = true): GuestMenuTime {
  const { data } = useQuery({ ...guestMenuTimeQuery, enabled });
  const state = data ?? null;
  const locale = useLanguageStore((s) => s.locale);
  const outOfDaypart: OutOfDaypart = useVenue().outOfDaypart ?? 'show';

  // The labels' clock: moved at the next change, and whenever a new answer arrives.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    setNowMs(Date.now());
    if (!state) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      timer = setTimeout(() => { setNowMs(Date.now()); arm(); }, nextRefreshDelay(state, new Date()));
    };
    arm();
    return () => clearTimeout(timer);
  }, [state]);

  const byId = useMemo(() => itemStateMap(state), [state]);
  const stateOf = useCallback((id: string) => byId.get(id), [byId]);
  const timeZone = menuTimeZone(state);
  const dish = useCallback(
    (item: OrderableItem & { id: string }) => dishTime(item, byId.get(item.id), new Date(nowMs), { timeZone, locale, outOfDaypart }),
    [byId, nowMs, timeZone, locale, outOfDaypart],
  );
  return useMemo(() => ({ state, now: new Date(nowMs), stateOf, dish }), [state, nowMs, stateOf, dish]);
}
