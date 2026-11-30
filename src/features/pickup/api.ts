/**
 * Take-away calls: typed wrappers over the RPCs of
 * supabase/migrations/20261223000100_pickup.sql, and react-query hooks.
 *
 * Writes take one idempotency key per user action (phase1.md 2.9). The guest's
 * checkout key is created once per checkout and reused on every retry, so an
 * answer lost on the way back can never become a second order.
 */
import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { useMenuTimeSignal } from '@/features/menu-time/menu-time-signal';
import type { PickupAdmin, PickupBoard, PickupGuestView, PickupHour, PickupSettings, PickupStaffOrder, PickupState } from './model';

export const PICKUP_KEYS = {
  all: ['pickup'] as const,
  guest: () => ['pickup', 'guest'] as const,
  status: (token: string) => ['pickup', 'status', token] as const,
  board: () => ['pickup', 'board'] as const,
  admin: () => ['pickup', 'admin'] as const,
  info: (ids: string) => ['pickup', 'info', ids] as const,
};

interface RpcError { message: string; code?: string; details?: string | null; hint?: string | null }

/** Untyped on purpose: the generated types grew past TS's instantiation depth (see rpcJson in guest-api). */
async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const call = supabase.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: RpcError | null }>;
  const { data, error } = await call.call(supabase, fn, args);
  if (error) throw Object.assign(new Error(error.message), error);
  return data as T;
}

// ------------------------------------------------------------- guest

export const fetchGuestPickup = () => rpc<PickupState>('guest_get_pickup');

export const placePickupOrder = (args: {
  items: unknown[]; pickupAt: string | null; name: string; phone: string; clientOrderId: string;
}) => rpc<PickupGuestView>('guest_place_pickup_order', {
  _items: args.items as unknown as Json,
  _pickup_at: args.pickupAt,
  _guest_name: args.name,
  _phone: args.phone,
  _client_order_id: args.clientOrderId,
});

export const fetchPickupStatus = (token: string) => rpc<PickupGuestView>('guest_pickup_status', { _token: token });

/** The take-away state, read again when staff pause it or change hours (the menu's live signal) and every minute. */
export function useGuestPickup() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: PICKUP_KEYS.guest(),
    queryFn: fetchGuestPickup,
    staleTime: 20_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  useMenuTimeSignal(q.data?.venue_id ?? null, () => { void qc.invalidateQueries({ queryKey: PICKUP_KEYS.guest() }); });
  return q;
}

/**
 * Hear one pickup order's signal row (pickup_signals): the status page reads
 * again within a second of the kitchen moving it. Polling stays as the floor.
 */
export function usePickupSignal(filter: { column: 'pickup_id' | 'venue_id'; value: string } | null, onSignal: () => void) {
  const latest = useRef(onSignal);
  useEffect(() => { latest.current = onSignal; }, [onSignal]);
  const column = filter?.column;
  const value = filter?.value;
  useEffect(() => {
    if (!column || !value) return undefined;
    const client = supabase as unknown as { channel?: unknown };
    if (typeof client.channel !== 'function') return undefined;
    let channel: RealtimeChannel | null = null;
    try {
      channel = supabase
        .channel(`pickup-signal:${column}:${value}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'pickup_signals', filter: `${column}=eq.${value}` },
          () => latest.current())
        .subscribe();
    } catch {
      channel = null;
    }
    return () => { if (channel) void supabase.removeChannel(channel); };
  }, [column, value]);
}

export function usePickupStatus(token: string | undefined) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: PICKUP_KEYS.status(token ?? ''),
    queryFn: () => fetchPickupStatus(token!),
    enabled: !!token,
    refetchInterval: (query) => {
      const s = (query.state.data as PickupGuestView | undefined)?.status;
      return s === 'collected' || s === 'cancelled' ? false : 15_000;
    },
    refetchOnWindowFocus: true,
    retry: (n, err) => (err as { code?: string })?.code !== 'P0002' && n < 2,
  });
  usePickupSignal(q.data ? { column: 'pickup_id', value: q.data.pickup_id } : null,
    () => { void qc.invalidateQueries({ queryKey: PICKUP_KEYS.status(token ?? '') }); });
  return q;
}

// ------------------------------------------------------------- staff

export const fetchPickupBoard = () => rpc<PickupBoard>('staff_pickup_board');

export function usePickupBoard(enabled = true) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: PICKUP_KEYS.board(),
    queryFn: fetchPickupBoard,
    enabled,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });
  usePickupSignal(q.data?.venue_id ? { column: 'venue_id', value: q.data.venue_id } : null,
    () => { void qc.invalidateQueries({ queryKey: PICKUP_KEYS.board() }); });
  return q;
}

function useStaffWrite<V extends { key?: string }>(fn: (v: V & { key: string }) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => fn({ ...v, key: v.key ?? newIdempotencyKey() }),
    onSettled: () => { void qc.invalidateQueries({ queryKey: PICKUP_KEYS.all }); void qc.invalidateQueries({ queryKey: ['till'] }); },
  });
}

export const usePickupReady = () => useStaffWrite<{ pickupId: string; key?: string }>((v) =>
  rpc<PickupStaffOrder>('staff_pickup_ready', { _pickup_id: v.pickupId, _idempotency_key: v.key }));
export const usePickupCollect = () => useStaffWrite<{ pickupId: string; key?: string }>((v) =>
  rpc<PickupStaffOrder>('staff_pickup_collect', { _pickup_id: v.pickupId, _idempotency_key: v.key }));
export const usePickupCancel = () => useStaffWrite<{ pickupId: string; reason: string; key?: string }>((v) =>
  rpc<PickupStaffOrder>('staff_pickup_cancel', { _pickup_id: v.pickupId, _reason: v.reason, _idempotency_key: v.key }));
export const usePausePickup = () => useStaffWrite<{ minutes: number; key?: string }>((v) =>
  rpc<{ paused_until: string | null }>('staff_pause_pickup', { _minutes: v.minutes, _idempotency_key: v.key }));

/** Pickup details (name, time) of the orders a kitchen screen shows, keyed by order id. Staff read them under RLS. */
export interface PickupInfo { order_id: string; guest_name: string | null; pickup_at: string; asap: boolean }
export function usePickupInfo(orderIds: string[]) {
  const ids = [...orderIds].sort().join(',');
  return useQuery({
    queryKey: PICKUP_KEYS.info(ids),
    enabled: orderIds.length > 0,
    staleTime: 30_000,
    queryFn: async () => {
      const from = (supabase.from as unknown as (t: string) => {
        select: (c: string) => { in: (col: string, v: string[]) => Promise<{ data: PickupInfo[] | null; error: RpcError | null }> };
      }).call(supabase, 'pickup_orders');
      const { data, error } = await from.select('order_id, guest_name, pickup_at, asap').in('order_id', ids.split(','));
      if (error) throw Object.assign(new Error(error.message), error);
      return new Map<string, PickupInfo>((data ?? []).map((r) => [r.order_id, r]));
    },
  });
}

// ------------------------------------------------------------- admin

export const fetchAdminPickup = () => rpc<PickupAdmin>('admin_get_pickup');

export function useAdminPickup() {
  return useQuery({ queryKey: PICKUP_KEYS.admin(), queryFn: fetchAdminPickup, refetchInterval: 60_000 });
}

export function useSavePickup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { settings: PickupSettings; hours: PickupHour[]; key?: string }) =>
      rpc<PickupAdmin>('admin_save_pickup', {
        _settings: v.settings as unknown as Json, _hours: v.hours as unknown as Json, _idempotency_key: v.key ?? newIdempotencyKey(),
      }),
    onSuccess: (data) => { qc.setQueryData(PICKUP_KEYS.admin(), data); },
    onSettled: () => { void qc.invalidateQueries({ queryKey: PICKUP_KEYS.all }); },
  });
}
