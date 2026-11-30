/**
 * The read of the print state keeps the last good answer when a later read fails: an alert must not vanish on a bad signal
 * (that is exactly when a kitchen is least able to notice a ticket that did not print).
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { failure, state } from './fixtures';

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: h.rpc } }));
vi.mock('@/lib/realtime', () => ({ useStaffTables: () => 'live' }));

import { fetchPrintState, usePrintState } from './api';

const wrapper = (client: QueryClient) => ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });

beforeEach(() => h.rpc.mockReset());
afterEach(() => vi.useRealTimers());

describe('reading the print state', () => {
  it('returns what the server says', async () => {
    h.rpc.mockResolvedValue({ data: state({ failures: [failure()] }), error: null });
    expect((await fetchPrintState()).failures).toHaveLength(1);
    expect(h.rpc).toHaveBeenCalledWith('print_state');
  });

  it('an error is an error, and an answer that is not a print state is refused rather than read as "nothing is wrong"', async () => {
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
    await expect(fetchPrintState()).rejects.toThrow('offline');
    h.rpc.mockResolvedValueOnce({ data: { message: 'offline' }, error: null });
    await expect(fetchPrintState()).rejects.toThrow(/unexpected/);
    h.rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(fetchPrintState()).rejects.toThrow(/unexpected/);
  });

  it('keeps the last good answer, with its alert, while a later read fails; and takes the next good one', async () => {
    const client = newClient();
    h.rpc.mockResolvedValueOnce({ data: state({ failures: [failure()] }), error: null });
    // React Query v5 re-renders only for what a component reads: read the error flag too.
    const { result } = renderHook(() => { const q = usePrintState(); void q.isError; return q; }, { wrapper: wrapper(client) });
    await waitFor(() => expect(result.current.data?.failures).toHaveLength(1));

    h.rpc.mockResolvedValue({ data: { message: 'offline' }, error: null });
    await act(async () => { await result.current.refetch(); });
    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 5_000 });
    expect(result.current.data?.failures).toHaveLength(1); // the alert is still there

    h.rpc.mockResolvedValue({ data: state(), error: null });
    await act(async () => { await result.current.refetch(); });
    await waitFor(() => expect(result.current.data?.failures).toHaveLength(0), { timeout: 5_000 });
  });

  it('asks nothing while it is switched off', async () => {
    renderHook(() => usePrintState({ enabled: false }), { wrapper: wrapper(newClient()) });
    await new Promise((r) => setTimeout(r, 20));
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
