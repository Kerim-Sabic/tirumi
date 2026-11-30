/**
 * Whether a guest can order this right now.
 *
 * Mirrors `menu_item_orderable()` (redefined in 20261024160000_guest_ordering_safety.sql).
 * The server is the authority — `guest_place_order` re-checks — but the menu has
 * to agree, because an item a guest can tap and then cannot buy is worse than
 * one that was never offered. Both read the restaurant's clock, whatever time
 * zone the guest's phone is set to, and both let a window cross midnight.
 *
 * Two separate reasons an item is not orderable, deliberately distinguished:
 *
 *   `sold_out`   — 86'd by the kitchen. Show it, greyed, so a guest who came
 *                  for it learns that today rather than concluding the
 *                  restaurant stopped making it.
 *   `off_hours`  — outside its window. Say WHEN, so "breakfast until 11:30"
 *                  is information rather than a dead card.
 *
 * Workstream D (dayparts, daily menu, stock): given what guest_get_menu_time()
 * says about the dish (an ItemTimeState, src/features/menu-time/model.ts),
 * the same two answers also cover "sold out until end of service" and stock
 * at 0 (`sold_out`), and dayparts (`off_hours`, labelled "from 12:00").
 * `unavailable_until` on the dish row is honoured on its own. Callers that
 * pass nothing new get exactly the old answers.
 */

import { t } from '@/lib/i18n';
import { TIME_ZONE } from '@/lib/pack-locale';
import type { AvailabilityReason, ItemTimeState } from '@/features/menu-time/model';

export type Unorderable = 'sold_out' | 'off_hours';

export interface OrderableItem {
  is_available?: boolean | null;
  available_from?: string | null;
  available_to?: string | null;
  /** Sold out until then (staff_set_item_availability); past = on again. */
  unavailable_until?: string | null;
}

/** What workstream D knows about the dish now: one entry of guest_get_menu_time().items. */
export type MenuTimeItem = Pick<ItemTimeState, 'orderable' | 'reason' | 'until' | 'available_from'>
  & Partial<Pick<ItemTimeState, 'remaining' | 'low_stock'>>;

/** Why, in detail: D's reasons, or the dish's own `window` (available_from/available_to). */
export interface UnorderableDetail {
  reason: Unorderable;
  cause: AvailabilityReason | 'window';
  /** Sold out until (ISO), for cause 'until'. */
  until: string | null;
  /** Orderable again from (ISO), for cause 'daypart'. */
  from: string | null;
}

const later = (iso: string | null | undefined, at: Date) => !!iso && new Date(iso).getTime() > at.getTime();

/**
 * D's state, judged at `at`: the snapshot is refreshed every minute, so a
 * "sold out until 16:00" or "from 12:00" that has passed counts as over.
 */
function menuTimeCause(state: MenuTimeItem | null | undefined, at: Date): UnorderableDetail | null {
  if (!state || state.orderable || !state.reason) return null;
  if (state.reason === 'until') return later(state.until, at) ? { reason: 'sold_out', cause: 'until', until: state.until, from: null } : null;
  if (state.reason === 'daypart') {
    return !state.available_from || later(state.available_from, at)
      ? { reason: 'off_hours', cause: 'daypart', until: null, from: state.available_from }
      : null;
  }
  return { reason: 'sold_out', cause: state.reason, until: null, from: null };
}

/** Minutes since midnight for an `HH:MM[:SS]` time column. */
const toMinutes = (value: string | null | undefined): number | null => {
  if (!value) return null;
  const [h, m] = value.split(':');
  const hours = Number(h);
  const mins = Number(m ?? 0);
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return null;
  return hours * 60 + mins;
};

const LOCAL_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** Minutes since midnight on the restaurant's wall clock. */
const nowMinutes = (at: Date) => {
  const parts = LOCAL_CLOCK.formatToParts(at);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? at.getHours());
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? at.getMinutes());
  return hour * 60 + minute;
};

/** The dish's own window (available_from/available_to) at `at`. */
function outsideWindow(item: OrderableItem, at: Date): boolean {
  const from = toMinutes(item.available_from);
  const to = toMinutes(item.available_to);
  if (from === null && to === null) return false;

  const now = nowMinutes(at);
  if (from !== null && to !== null && from > to) {
    // Crosses midnight: 22:00–02:00 is open after ten OR before two.
    return !(now >= from || now <= to);
  }
  if (from !== null && now < from) return true;
  if (to !== null && now > to) return true;
  return false;
}

/** Why this cannot be ordered, in detail, or null if it can. `menuTime`: D's state of the dish, when known. */
export function unorderableDetail(item: OrderableItem, at: Date = new Date(), menuTime?: MenuTimeItem | null): UnorderableDetail | null {
  const fromD = menuTimeCause(menuTime, at);
  if (item.is_available === false) return fromD?.reason === 'sold_out' ? fromD : { reason: 'sold_out', cause: 'manual', until: null, from: null };
  if (later(item.unavailable_until, at)) return { reason: 'sold_out', cause: 'until', until: item.unavailable_until ?? null, from: null };
  if (fromD?.reason === 'sold_out') return fromD;
  if (outsideWindow(item, at)) return { reason: 'off_hours', cause: 'window', until: null, from: null };
  return fromD;
}

/** Why this cannot be ordered, or null if it can. `menuTime`: D's state of the dish, when known. */
export function unorderableReason(item: OrderableItem, at: Date = new Date(), menuTime?: MenuTimeItem | null): Unorderable | null {
  return unorderableDetail(item, at, menuTime)?.reason ?? null;
}

export const isOrderable = (item: OrderableItem, at: Date = new Date(), menuTime?: MenuTimeItem | null) =>
  unorderableReason(item, at, menuTime) === null;

const LOCAL_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Portions left to show a guest ("Only 2 left"), or null when not low or not counted. */
export const lowStockLeft = (menuTime: MenuTimeItem | null | undefined): number | null =>
  menuTime?.low_stock && typeof menuTime.remaining === 'number' && menuTime.remaining > 0 ? menuTime.remaining : null;

/**
 * "Available from 07:00", "Available until 11:30", "Available 07:00–11:30" — whichever bounds exist.
 * With D's state of a dish held off by its dayparts: "Available from <its next start>".
 */
export function windowLabel(item: OrderableItem, menuTime?: MenuTimeItem | null, at: Date = new Date()): string | null {
  const fromD = menuTimeCause(menuTime, at);
  if (fromD?.cause === 'daypart' && fromD.from) return t('available_from_x', { time: LOCAL_TIME.format(new Date(fromD.from)) });
  const from = item.available_from?.slice(0, 5);
  const to = item.available_to?.slice(0, 5);
  if (from && to) return t('available_between', { from, to });
  if (from) return t('available_from_x', { time: from });
  if (to) return t('available_until_x', { time: to });
  return null;
}

/** Guest-facing badges. Internal weights like margin_score are never here. */
export const MERCH_LABELS: Record<string, string> = {
  signature: 'Signature',
  chef_pick: "Chef's pick",
  popular: 'Popular',
  new: 'New',
  seasonal: 'Seasonal',
  house_favourite: 'House favourite',
};

/** In the guest's language when a translation exists, English otherwise. */
export const merchBadges = (item: { merchandising_tags?: string[] | null }): string[] =>
  (item.merchandising_tags ?? [])
    .filter((tag) => MERCH_LABELS[tag])
    .map((tag) => {
      const label = t(`badge_${tag}`);
      return label === `badge_${tag}` ? MERCH_LABELS[tag] : label;
    });
