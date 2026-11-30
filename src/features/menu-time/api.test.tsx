import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const from = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn(), from: (t: string) => from(t) } }));

import { supabase } from '@/integrations/supabase/client';
import {
  adjustStock, fetchDayparts, fetchMenuTime, fetchPublicDailyMenu, publishDailyMenu, saveDaypart, setItemAvailability, setStock,
  unavailableIds, useSetItemAvailability,
} from './api';

const rpc = supabase.rpc as unknown as ReturnType<typeof vi.fn>;
afterEach(() => { rpc.mockReset(); from.mockReset(); });

/** A PostgREST query builder that resolves to `result` whatever is chained on it. */
const builder = (result: unknown) => {
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'gte', 'lte', 'in']) b[m] = () => b;
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return b;
};

describe('the RPC wrappers', () => {
  it('send the arguments the SQL takes, with the key', async () => {
    rpc.mockResolvedValue({ data: { ok: true }, error: null });
    await saveDaypart({ name: ' Lunch ', days_of_week: [5, 1], starts_at: '11:30', ends_at: '16:00', item_ids: ['a'] }, 'key-1');
    expect(rpc).toHaveBeenLastCalledWith('admin_save_daypart', {
      _daypart: { name: 'Lunch', name_bs: null, name_ar: null, days_of_week: [1, 5], starts_at: '11:30', ends_at: '16:00', priority: 0, is_active: true, item_ids: ['a'] },
      _idempotency_key: 'key-1',
    });
    await setStock({ menuItemId: 'm', remaining: 4 }, 'key-2');
    expect(rpc).toHaveBeenLastCalledWith('admin_set_stock', {
      _menu_item_id: 'm', _remaining: 4, _reset_to: null, _reset_policy: 'none', _low_threshold: null, _idempotency_key: 'key-2',
    });
    await adjustStock('m', -1, 'key-3');
    expect(rpc).toHaveBeenLastCalledWith('staff_adjust_stock', { _menu_item_id: 'm', _delta: -1, _idempotency_key: 'key-3' });
    await setItemAvailability('m', 'service', 'key-4');
    expect(rpc).toHaveBeenLastCalledWith('staff_set_item_availability', { _menu_item_id: 'm', _until: 'service', _idempotency_key: 'key-4' });
    await publishDailyMenu({ day: '2026-12-04' }, 'key-5');
    expect(rpc).toHaveBeenLastCalledWith('admin_publish_daily_menu', { _menu: { day: '2026-12-04' }, _idempotency_key: 'key-5' });
    await fetchMenuTime();
    expect(rpc).toHaveBeenLastCalledWith('guest_get_menu_time');
    await fetchPublicDailyMenu('venue-1');
    expect(rpc).toHaveBeenLastCalledWith('public_get_daily_menu', { _venue: 'venue-1', _day: undefined });
  });

  it('throw the database error, and read the sold-out error\'s dish ids', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'idempotency_conflict', code: '23505' } });
    await expect(adjustStock('m', 1, 'k')).rejects.toMatchObject({ message: 'idempotency_conflict', code: '23505' });
    expect(unavailableIds({ message: 'Unavailable: Lava Cake', details: '["c1"]' })).toEqual(['c1']);
    expect(unavailableIds({ message: 'Unavailable: X', details: 'not json' })).toEqual([]);
    expect(unavailableIds({ message: 'Ordering is paused' })).toEqual([]);
    expect(unavailableIds(null)).toEqual([]);
  });

  it('reads dayparts with their dishes', async () => {
    from.mockImplementation((t: string) => builder(t === 'menu_dayparts'
      ? { data: [{ id: 'd1', venue_id: 'v', name: 'Lunch', name_bs: null, name_ar: null, days_of_week: null, starts_at: '11:30:00', ends_at: '16:00:00', priority: 0, is_active: true }], error: null }
      : { data: [{ menu_item_id: 'b', daypart_id: 'd1' }, { menu_item_id: 'a', daypart_id: 'd1' }, { menu_item_id: 'z', daypart_id: 'd2' }], error: null }));
    expect(await fetchDayparts()).toEqual([
      { id: 'd1', venue_id: 'v', name: 'Lunch', name_bs: null, name_ar: null, days_of_week: null, starts_at: '11:30', ends_at: '16:00', priority: 0, is_active: true, item_ids: ['a', 'b'] },
    ]);
  });
});

describe('mutation hooks', () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
  );

  it('make one key per action and resend it when a dropped connection is retried', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'TypeError: Failed to fetch' } })
      .mockResolvedValueOnce({ data: { available: false }, error: null })
      .mockResolvedValueOnce({ data: { available: true }, error: null });
    const { result } = renderHook(() => useSetItemAvailability(), { wrapper });
    await act(async () => { await result.current.mutateAsync({ menuItemId: 'm', until: 'day' }); });
    const first = rpc.mock.calls[0][1]._idempotency_key;
    expect(rpc.mock.calls[1][1]._idempotency_key).toBe(first);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    await act(async () => { await result.current.mutateAsync({ menuItemId: 'm', until: 'on', idempotencyKey: 'given-key-1' }); });
    expect(rpc.mock.calls[2][1]._idempotency_key).toBe('given-key-1');
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});
