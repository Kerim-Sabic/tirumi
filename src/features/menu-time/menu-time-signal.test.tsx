import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A stand-in for supabase-js' realtime channel: it keeps what the code asked for and lets the test send events. */
interface FakeChannel {
  topic: string;
  binding: Record<string, unknown> | null;
  onChange: (() => void) | null;
  onStatus: ((status: string) => void) | null;
}
const channels: FakeChannel[] = [];
const removed: string[] = [];

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: vi.fn(),
    channel: (topic: string) => {
      const ch: FakeChannel = { topic, binding: null, onChange: null, onStatus: null };
      channels.push(ch);
      const api = {
        on: (_type: string, binding: Record<string, unknown>, cb: () => void) => { ch.binding = binding; ch.onChange = cb; return api; },
        subscribe: (cb: (status: string) => void) => { ch.onStatus = cb; return { topic } as unknown; },
      };
      return api;
    },
    removeChannel: (c: { topic: string }) => { removed.push(c.topic); return Promise.resolve('ok'); },
  },
}));

import { supabase } from '@/integrations/supabase/client';
import { useGuestMenuTime } from './useGuestMenuTime';
import { subscribeMenuTimeSignal, useMenuTimeSignal } from './menu-time-signal';
import type { MenuTimeState } from './model';

const rpc = supabase.rpc as unknown as ReturnType<typeof vi.fn>;

const state = (over: Partial<MenuTimeState> = {}): MenuTimeState => ({
  venue_id: 'venue-a', now: new Date().toISOString(), business_day: '2026-12-04', time_zone: 'Europe/Sarajevo',
  dayparts_enabled: false, stock_enabled: true, dayparts: [], items: [], daily_menu: null, ...over,
});

beforeEach(() => {
  channels.length = 0;
  removed.length = 0;
  // The spread before a notice: none, so the test does not wait.
  vi.spyOn(Math, 'random').mockReturnValue(0);
});
afterEach(() => { rpc.mockReset(); vi.restoreAllMocks(); });

const wrapper = (client: QueryClient) => ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}><MemoryRouter initialEntries={['/menu']}>{children}</MemoryRouter></QueryClientProvider>
);

describe('the guest menu hears the restaurant\'s live signal', () => {
  it('reads the menu state again when the kitchen sells a dish out, and says it as sold out', async () => {
    rpc.mockResolvedValueOnce({ data: state(), error: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useGuestMenuTime(), { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.state?.venue_id).toBe('venue-a'));
    expect(rpc).toHaveBeenCalledTimes(1);

    // Subscribed to the one row of this restaurant, nothing else.
    expect(channels).toHaveLength(1);
    expect(channels[0].topic).toBe('menu-time-signal:venue-a');
    expect(channels[0].binding).toEqual({ event: '*', schema: 'public', table: 'menu_time_signals', filter: 'venue_id=eq.venue-a' });
    act(() => { channels[0].onStatus?.('SUBSCRIBED'); });
    expect(rpc).toHaveBeenCalledTimes(1); // the first join is not news

    // The kitchen 86es the burger: the row is bumped, the menu is read again.
    rpc.mockResolvedValueOnce({
      data: state({ items: [{ menu_item_id: 'burger', orderable: false, reason: 'manual', until: null, available_from: null, remaining: null, low_stock: false, on_daily_menu: false }] }),
      error: null,
    });
    act(() => { channels[0].onChange?.(); });
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(rpc).toHaveBeenLastCalledWith('guest_get_menu_time');
    await waitFor(() => expect(result.current.stateOf('burger')?.orderable).toBe(false));
    expect(result.current.dish({ id: 'burger', is_available: true }).detail).toMatchObject({ reason: 'sold_out', cause: 'manual' });
  });

  it('one channel for every card on the page, one read for a burst of bumps, gone with the last card', async () => {
    rpc.mockResolvedValue({ data: state(), error: null });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const a = renderHook(() => useGuestMenuTime(), { wrapper: wrapper(client) });
    const b = renderHook(() => useGuestMenuTime(), { wrapper: wrapper(client) });
    await waitFor(() => expect(a.result.current.state).not.toBeNull());
    await waitFor(() => expect(b.result.current.state).not.toBeNull());
    expect(channels).toHaveLength(1);
    const before = rpc.mock.calls.length;

    act(() => { channels[0].onChange?.(); channels[0].onChange?.(); channels[0].onChange?.(); });
    await waitFor(() => expect(rpc.mock.calls.length).toBe(before + 1));
    await new Promise((r) => setTimeout(r, 20));
    expect(rpc.mock.calls.length).toBe(before + 1);

    a.unmount();
    expect(removed).toEqual([]);
    b.unmount();
    expect(removed).toEqual(['menu-time-signal:venue-a']);
  });

  it('after a dropped connection comes back, reads again once: something may have changed meanwhile', () => {
    const heard = vi.fn();
    vi.useFakeTimers();
    try {
      const stop = subscribeMenuTimeSignal('venue-b', heard);
      channels[0].onStatus?.('SUBSCRIBED');
      vi.runAllTimers();
      expect(heard).not.toHaveBeenCalled();
      channels[0].onStatus?.('CHANNEL_ERROR');
      channels[0].onStatus?.('SUBSCRIBED');
      vi.runAllTimers();
      expect(heard).toHaveBeenCalledTimes(1);
      stop();
    } finally { vi.useRealTimers(); }
  });

  it('listens to nothing until the restaurant is known', () => {
    const { rerender, unmount } = renderHook(({ venue }: { venue: string | null }) => useMenuTimeSignal(venue, () => {}), { initialProps: { venue: null as string | null } });
    expect(channels).toHaveLength(0);
    rerender({ venue: 'venue-c' });
    expect(channels.map((c) => c.topic)).toEqual(['menu-time-signal:venue-c']);
    unmount();
    expect(removed).toEqual(['menu-time-signal:venue-c']);
  });
});
