/**
 * Print safety: typed calls to print_state(), print_reprint(), print_failure_handle() and print_save_station()
 * (supabase/migrations/20261224000100_print_safety.sql), and their hooks.
 *
 * One idempotency key per tap: the caller makes it when somebody taps and the same key is used again by the automatic
 * retry of a dropped connection, so a Reprint that did reach the server is not queued twice
 * (docs/architecture/phase1.md 2.9). Staff only; settings are the admin's.
 *
 * The state is read every 20 seconds and whenever a ticket changes on the staff channel. Reading it is also what
 * notices a printer that died (the database sweeps on every read), so an open screen finds out by itself.
 */
import { useCallback, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { useStaffTables } from '@/lib/realtime';
import type { PrintState, Station, StationSettings } from './model';

export const PRINT_KEYS = { state: ['print-safety', 'state'] as const };

/** How often an open screen asks. Short enough that a failure is on screen within the minute. */
export const POLL_MS = 20_000;

function check<T>(data: unknown, error: { message: string; code?: string } | null): T {
  if (error) throw Object.assign(new Error(error.message), error);
  return data as T;
}

/** An answer that is not a print state (an error body, nothing) must never be read as "no ticket failed". */
const isPrintState = (d: unknown): d is PrintState => {
  const s = d as Partial<PrintState> | null;
  return !!s && typeof s === 'object' && Array.isArray(s.printers) && Array.isArray(s.failures) && !!s.stations && !!s.counts;
};

export async function fetchPrintState(): Promise<PrintState> {
  const { data, error } = await supabase.rpc('print_state');
  const state = check<unknown>(data, error);
  if (!isPrintState(state)) throw new Error('print_state returned something unexpected');
  return state;
}

export interface ReprintResult { requeued: boolean; state: string; already_in_progress?: boolean; replayed?: boolean; previous_printed_at?: string | null }

export async function reprintTicket(ticketId: string, idempotencyKey: string): Promise<ReprintResult> {
  const { data, error } = await supabase.rpc('print_reprint', { _ticket_id: ticketId, _idempotency_key: idempotencyKey });
  return check<ReprintResult>(data, error);
}

export interface HandleResult { handled: boolean; state: string; replayed?: boolean }

export async function handleFailure(failureId: string, idempotencyKey: string): Promise<HandleResult> {
  const { data, error } = await supabase.rpc('print_failure_handle', { _failure_id: failureId, _idempotency_key: idempotencyKey });
  return check<HandleResult>(data, error);
}

export async function saveStation(station: Station, settings: Partial<StationSettings>, idempotencyKey: string): Promise<StationSettings> {
  const { data, error } = await supabase.rpc('print_save_station', {
    _station: station, _settings: settings as never, _idempotency_key: idempotencyKey,
  });
  return check<StationSettings>(data, error);
}

/**
 * The print state for a staff screen. `enabled` false (a guest, a screen that does not need it) asks nothing.
 * Reloads on a ticket change over the staff channel, on every poll tick, and when the tab comes back to the front.
 */
export function usePrintState(options: { enabled?: boolean; intervalMs?: number } = {}) {
  const { enabled = true, intervalMs = POLL_MS } = options;
  const query = useQuery({
    queryKey: PRINT_KEYS.state,
    queryFn: fetchPrintState,
    enabled,
    refetchInterval: enabled ? intervalMs : false,
    refetchOnWindowFocus: true,
    staleTime: 5_000,
    // A screen that cannot read it keeps the last good state rather than going blank: an alert must not vanish on a bad signal.
    retry: 1,
  });
  const { refetch } = query;
  const reload = useCallback(() => { if (enabled) void refetch(); }, [enabled, refetch]);
  useStaffTables(['order_ticket_events'], reload);
  useEffect(() => {
    if (!enabled) return undefined;
    const onVisible = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [enabled, reload]);
  return query;
}

/** Only a dropped connection is worth repeating; the key makes it safe. */
const retryOnNetwork = (count: number, error: unknown) => count < 2 && /fetch|network|timeout/i.test((error as Error)?.message ?? '');

export function usePrintActions() {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: PRINT_KEYS.state });
  const reprint = useMutation({
    mutationFn: (v: { ticketId: string; idempotencyKey?: string }) => reprintTicket(v.ticketId, v.idempotencyKey ?? newIdempotencyKey()),
    retry: retryOnNetwork,
    onSettled: refresh,
  });
  const handle = useMutation({
    mutationFn: (v: { failureId: string; idempotencyKey?: string }) => handleFailure(v.failureId, v.idempotencyKey ?? newIdempotencyKey()),
    retry: retryOnNetwork,
    onSettled: refresh,
  });
  const save = useMutation({
    mutationFn: (v: { station: Station; settings: Partial<StationSettings>; idempotencyKey?: string }) =>
      saveStation(v.station, v.settings, v.idempotencyKey ?? newIdempotencyKey()),
    retry: retryOnNetwork,
    onSettled: refresh,
  });
  return { reprint, handle, save };
}
