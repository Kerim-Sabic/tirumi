/**
 * The menu's live signal (supabase/migrations/20261217000300_menu_time_signal.sql):
 * one row per restaurant, bumped whenever what guests can order may have
 * changed (a dish sold out or back, a count at 0 or low, a daily menu
 * published, a menu time saved, a feature switched). A screen that hears it
 * reads its menu state again, so a sold-out dish shows as sold out on a
 * guest's open menu within a second or two instead of at the next timed read.
 *
 * One channel per restaurant per tab, shared by every component that asks
 * (ref-counted), and its own: the staff screens' channel (src/lib/realtime.ts)
 * is left alone, so this row can never silence the orders feed.
 *
 * A burst of bumps becomes one notice, a moment later and at a slightly
 * different moment on each phone, so a full dining room does not read the
 * menu in the same millisecond. After the connection drops and comes back,
 * listeners hear one notice too: something may have changed meanwhile.
 *
 * The timed reads stay as they were; this only makes them rarely needed.
 * Where there is no live feed (an old client, a test's stub), nothing happens.
 *
 * Who hears it: realtime checks the row against "Anyone reads the menu's
 * signal" as the subscriber, without the x-venue header a page's requests
 * carry. A guest therefore hears the restaurant the database takes as theirs
 * (the default one); a guest of another restaurant on the same project hears
 * nothing and keeps the timed reads.
 */
import { useEffect, useRef } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

export const SIGNAL_TABLE = 'menu_time_signals';
/** Notices reach listeners within this long of the bump (random, per tab). */
export const SIGNAL_SPREAD_MS = 600;

type Listener = () => void;

interface Entry {
  channel: RealtimeChannel | null;
  listeners: Set<Listener>;
  /** Joined once already: a later join is a reconnect. */
  joined: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
}

const entries = new Map<string, Entry>();

function notify(entry: Entry) {
  if (entry.timer !== undefined) return;
  entry.timer = setTimeout(() => {
    entry.timer = undefined;
    entry.listeners.forEach((listener) => {
      try { listener(); } catch { /* one screen's failure is its own */ }
    });
  }, Math.floor(Math.random() * SIGNAL_SPREAD_MS));
}

function open(venueId: string, entry: Entry): RealtimeChannel | null {
  const client = supabase as unknown as { channel?: unknown };
  if (typeof client.channel !== 'function') return null;
  try {
    return supabase
      .channel(`menu-time-signal:${venueId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: SIGNAL_TABLE, filter: `venue_id=eq.${venueId}` }, () => notify(entry))
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        if (entry.joined) notify(entry);
        entry.joined = true;
      });
  } catch {
    return null;
  }
}

/** Hear the restaurant's signal. Returns the function that stops listening. */
export function subscribeMenuTimeSignal(venueId: string, listener: Listener): () => void {
  let entry = entries.get(venueId);
  if (!entry) {
    entry = { channel: null, listeners: new Set(), joined: false, timer: undefined };
    entries.set(venueId, entry);
    entry.channel = open(venueId, entry);
  }
  const own = entry;
  own.listeners.add(listener);
  return () => {
    own.listeners.delete(listener);
    if (own.listeners.size > 0 || entries.get(venueId) !== own) return;
    entries.delete(venueId);
    clearTimeout(own.timer);
    if (own.channel) void supabase.removeChannel(own.channel);
  };
}

/** Run `onSignal` whenever the restaurant's menu may have changed (nothing while `venueId` is unknown). */
export function useMenuTimeSignal(venueId: string | null | undefined, onSignal: () => void): void {
  const latest = useRef(onSignal);
  useEffect(() => { latest.current = onSignal; }, [onSignal]);
  useEffect(() => {
    if (!venueId) return undefined;
    return subscribeMenuTimeSignal(venueId, () => latest.current());
  }, [venueId]);
}
