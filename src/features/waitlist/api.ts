/**
 * Walk-in waitlist calls: typed wrappers over the RPCs of
 * supabase/migrations/20261230000200_waitlist_functions.sql, and react-query hooks.
 *
 * Every staff write takes one idempotency key per user action (phase1.md 2.9), made when the
 * button is pressed and kept across the retries of that press, so an answer lost on the way
 * back is never a second call. The guest's join is idempotent by its token instead.
 *
 * Live: the guest's page and the staff panel hear waitlist_signals (one row per restaurant,
 * "changed at"; no names) and read again; a timed read stays as the floor.
 */
import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { newIdempotencyKey } from '@/contracts/idempotency';
import {
  isGone, isOff, newWaitlistToken, waitlistDevice,
  type WaitlistAdmin, type WaitlistBoard, type WaitlistGuestView, type WaitlistInfo, type WaitlistSettings,
} from './model';

export const WAITLIST_KEYS = {
  all: ['waitlist'] as const,
  info: () => ['waitlist', 'info'] as const,
  status: (token: string) => ['waitlist', 'status', token] as const,
  board: () => ['waitlist', 'board'] as const,
  admin: () => ['waitlist', 'admin'] as const,
};

interface RpcError { message: string; code?: string; details?: string | null; hint?: string | null }

/** Untyped on purpose: the generated types grew past TS's instantiation depth (see rpcJson in guest-api). */
async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const call = supabase.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: RpcError | null }>;
  const { data, error } = await call.call(supabase, fn, args);
  if (error) throw Object.assign(new Error(error.message), error);
  return data as T;
}

/** Hear one restaurant's waitlist signal (no names in it): read again when it fires. */
export function useWaitlistSignal(venueId: string | null | undefined, onSignal: () => void) {
  const latest = useRef(onSignal);
  useEffect(() => { latest.current = onSignal; }, [onSignal]);
  useEffect(() => {
    if (!venueId) return undefined;
    const client = supabase as unknown as { channel?: unknown };
    if (typeof client.channel !== 'function') return undefined;
    let channel: RealtimeChannel | null = null;
    try {
      channel = supabase
        .channel(`waitlist-signal:${venueId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'waitlist_signals', filter: `venue_id=eq.${venueId}` },
          () => latest.current())
        .subscribe();
    } catch {
      channel = null;
    }
    return () => { if (channel) void supabase.removeChannel(channel); };
  }, [venueId]);
}

// ------------------------------------------------------------- guest

export const fetchWaitlistInfo = () => rpc<WaitlistInfo>('guest_get_waitlist');

export function useWaitlistInfo() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: WAITLIST_KEYS.info(),
    queryFn: fetchWaitlistInfo,
    staleTime: 10_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  useWaitlistSignal(q.data?.venue_id, () => { void qc.invalidateQueries({ queryKey: WAITLIST_KEYS.info() }); });
  return q;
}

/** Join: the token is made here, kept by the caller, and sent; the same token again is the same place. */
export const joinWaitlist = (args: { name: string; party: number; token?: string }) => {
  const token = args.token ?? newWaitlistToken();
  return rpc<WaitlistGuestView>('guest_join_waitlist', {
    _name: args.name, _party_size: args.party, _device: waitlistDevice(), _token: token,
  }).then((view) => ({ view, token }));
};

export const fetchWaitlistStatus = (token: string) => rpc<WaitlistGuestView>('guest_waitlist_status', { _token: token });
export const leaveWaitlist = (token: string) => rpc<WaitlistGuestView>('guest_leave_waitlist', { _token: token });

/** The guest's place, live: the signal brings it within a second or two, a read every 15 s is the floor. */
export function useWaitlistStatus(token: string | undefined) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: WAITLIST_KEYS.status(token ?? ''),
    queryFn: () => fetchWaitlistStatus(token!),
    enabled: !!token,
    refetchInterval: (query) => {
      const s = (query.state.data as WaitlistGuestView | undefined)?.status;
      return s === 'seated' || s === 'left' || s === 'no_show' ? false : 15_000;
    },
    refetchOnWindowFocus: true,
    retry: (n, err) => !isGone(err) && !isOff(err) && n < 2,
  });
  useWaitlistSignal(q.data?.venue_id, () => { void qc.invalidateQueries({ queryKey: WAITLIST_KEYS.status(token ?? '') }); });
  return q;
}

// ------------------------------------------------------------- staff

export const fetchWaitlistBoard = () => rpc<WaitlistBoard>('staff_waitlist_board');

export function useWaitlistBoard(enabled = true) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: WAITLIST_KEYS.board(),
    queryFn: fetchWaitlistBoard,
    enabled,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });
  useWaitlistSignal(q.data?.venue_id, () => { void qc.invalidateQueries({ queryKey: WAITLIST_KEYS.board() }); });
  return q;
}

function useStaffWrite<V extends { key?: string }>(fn: (v: V & { key: string }) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => fn({ ...v, key: v.key ?? newIdempotencyKey() }),
    onSettled: () => { void qc.invalidateQueries({ queryKey: WAITLIST_KEYS.all }); },
  });
}

export const useAddParty = () => useStaffWrite<{ name: string; party: number; note: string | null; quote: number | null; key?: string }>((v) =>
  rpc('staff_waitlist_add', { _name: v.name, _party_size: v.party, _note: v.note, _quote_minutes: v.quote, _idempotency_key: v.key }));
export const useCallParty = () => useStaffWrite<{ id: string; key?: string }>((v) =>
  rpc('staff_waitlist_call', { _id: v.id, _idempotency_key: v.key }));
export const useSeatParty = () => useStaffWrite<{ id: string; table: number | null; key?: string }>((v) =>
  rpc('staff_waitlist_seat', { _id: v.id, _table_number: v.table, _idempotency_key: v.key }));
export const useNoShowParty = () => useStaffWrite<{ id: string; key?: string }>((v) =>
  rpc('staff_waitlist_no_show', { _id: v.id, _idempotency_key: v.key }));
export const useRemoveParty = () => useStaffWrite<{ id: string; key?: string }>((v) =>
  rpc('staff_waitlist_remove', { _id: v.id, _idempotency_key: v.key }));
export const useMoveParty = () => useStaffWrite<{ id: string; direction: 'up' | 'down'; key?: string }>((v) =>
  rpc('staff_waitlist_move', { _id: v.id, _direction: v.direction, _idempotency_key: v.key }));
export const useQuoteParty = () => useStaffWrite<{ id: string; minutes: number | null; key?: string }>((v) =>
  rpc('staff_waitlist_quote', { _id: v.id, _minutes: v.minutes, _idempotency_key: v.key }));

/** The table numbers staff can pick when they seat a party (the restaurant's own tables; staff read them under RLS). */
export function useTableNumbers() {
  return useQuery({
    queryKey: ['waitlist', 'tables'],
    staleTime: 60_000,
    queryFn: async () => {
      const from = (supabase.from as unknown as (t: string) => {
        select: (c: string) => { gt: (col: string, v: number) => { order: (col: string) => Promise<{ data: { table_number: number }[] | null; error: RpcError | null }> } };
      }).call(supabase, 'tables');
      const { data, error } = await from.select('table_number').gt('table_number', 0).order('table_number');
      if (error) throw Object.assign(new Error(error.message), error);
      return (data ?? []).map((r) => r.table_number);
    },
  });
}

// ------------------------------------------------------------- admin

export const fetchAdminWaitlist = () => rpc<WaitlistAdmin>('admin_get_waitlist');

export function useAdminWaitlist() {
  return useQuery({ queryKey: WAITLIST_KEYS.admin(), queryFn: fetchAdminWaitlist, refetchInterval: 60_000 });
}

export function useSaveWaitlist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { settings: WaitlistSettings; key?: string }) =>
      rpc<WaitlistAdmin>('admin_save_waitlist', { _settings: v.settings as unknown as Json, _idempotency_key: v.key ?? newIdempotencyKey() }),
    onSuccess: (data) => { qc.setQueryData(WAITLIST_KEYS.admin(), data); },
    onSettled: () => { void qc.invalidateQueries({ queryKey: WAITLIST_KEYS.all }); },
  });
}
