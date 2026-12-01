/**
 * Delivery calls: typed wrappers over the RPCs of supabase/migrations/20261228000100_delivery_intake.sql, and
 * react-query hooks. Staff only: the intake itself (external_order_ingest) is service-side and has no screen.
 *
 * Every write takes one idempotency key per user action (phase1.md 2.9).
 */
import { useEffect, useMemo, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { clock, isChannel, isTakeawayTable, type DeliveryBoard, type DeliveryOrder, type KitchenDelivery } from './model';

export const DELIVERY_KEYS = {
  all: ['delivery'] as const,
  board: () => ['delivery', 'board'] as const,
  info: (ids: string) => ['delivery', 'info', ids] as const,
  dishes: () => ['delivery', 'dishes'] as const,
};

interface RpcError { message: string; code?: string; details?: string | null; hint?: string | null }

/** Untyped on purpose: the generated types grew past TS's instantiation depth (see rpcJson in guest-api). */
async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const call = supabase.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: RpcError | null }>;
  const { data, error } = await call.call(supabase, fn, args);
  if (error) throw Object.assign(new Error(error.message), error);
  return data as T;
}

export const fetchDeliveryBoard = () => rpc<DeliveryBoard>('staff_delivery_board');

/**
 * Hear changes of this restaurant's delivery rows (external_orders is on the realtime publication; staff read it under
 * RLS) and read the list again. Polling stays as the floor: a screen with no realtime still updates.
 */
function useDeliverySignal(venueId: string | null | undefined, onSignal: () => void) {
  const latest = useRef(onSignal);
  useEffect(() => { latest.current = onSignal; }, [onSignal]);
  useEffect(() => {
    if (!venueId) return undefined;
    const client = supabase as unknown as { channel?: unknown };
    if (typeof client.channel !== 'function') return undefined;
    let channel: RealtimeChannel | null = null;
    try {
      channel = supabase
        .channel(`delivery:${venueId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'external_orders', filter: `venue_id=eq.${venueId}` }, () => latest.current())
        .subscribe();
    } catch {
      channel = null;
    }
    return () => { if (channel) void supabase.removeChannel(channel); };
  }, [venueId]);
}

/**
 * The counter list. Quick while delivery is on (or rows are open), slow while it is off so a restaurant that never uses it
 * pays almost nothing for the staff screens that watch it.
 */
export function useDeliveryBoard(enabled = true) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: DELIVERY_KEYS.board(),
    queryFn: fetchDeliveryBoard,
    enabled,
    refetchInterval: (query) => {
      const data = query.state.data as DeliveryBoard | undefined;
      return data && !data.enabled && data.orders.length === 0 ? 120_000 : 15_000;
    },
    refetchOnWindowFocus: true,
    retry: 1,
  });
  useDeliverySignal(q.data?.venue_id, () => { void qc.invalidateQueries({ queryKey: DELIVERY_KEYS.board() }); });
  return q;
}

function useStaffWrite<V extends { key?: string }>(fn: (v: V & { key: string }) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => fn({ ...v, key: v.key ?? newIdempotencyKey() }),
    onSettled: () => { void qc.invalidateQueries({ queryKey: DELIVERY_KEYS.all }); },
  });
}

export const useDeliveryAck = () => useStaffWrite<{ id: string; key?: string }>((v) =>
  rpc<DeliveryOrder>('staff_delivery_ack', { _id: v.id, _idempotency_key: v.key }));
export const useDeliveryRetry = () => useStaffWrite<{ id: string; key?: string }>((v) =>
  rpc<DeliveryOrder>('staff_delivery_retry', { _id: v.id, _idempotency_key: v.key }));
export const useDeliveryHandover = () => useStaffWrite<{ id: string; key?: string }>((v) =>
  rpc<DeliveryOrder>('staff_delivery_handover', { _id: v.id, _idempotency_key: v.key }));
export const useMapItem = () => useStaffWrite<{ channel: string; externalId: string; menuItemId: string; key?: string }>((v) =>
  rpc<{ released: number }>('staff_external_map_item', {
    _channel: v.channel, _external_id: v.externalId, _menu_item_id: v.menuItemId, _idempotency_key: v.key,
  }));

/** The restaurant's dishes, to match a platform's dish to one of them. Staff read menu_items under RLS. */
export interface DishChoice { id: string; name: string }
export function useDishChoices(enabled: boolean) {
  return useQuery({
    queryKey: DELIVERY_KEYS.dishes(),
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const from = (supabase.from as unknown as (t: string) => {
        select: (c: string) => { is: (col: string, v: null) => { order: (col: string) => Promise<{ data: DishChoice[] | null; error: RpcError | null }> } };
      }).call(supabase, 'menu_items');
      const { data, error } = await from.select('id, name').is('deleted_at', null).order('name');
      if (error) throw Object.assign(new Error(error.message), error);
      return data ?? [];
    },
  });
}

// ------------------------------------------------------------- the kitchen

interface InfoRow { order_id: string; channel: string; display_code: string | null; guest_name: string | null; pickup_eta: string | null }

/** Delivery details (channel, code, name, time) of the orders a kitchen screen shows, keyed by order id. Staff read them under RLS. */
export function useDeliveryInfo(orderIds: string[]) {
  const ids = [...orderIds].sort().join(',');
  return useQuery({
    queryKey: DELIVERY_KEYS.info(ids),
    enabled: orderIds.length > 0,
    staleTime: 30_000,
    queryFn: async () => {
      const from = (supabase.from as unknown as (t: string) => {
        select: (c: string) => { in: (col: string, v: string[]) => Promise<{ data: InfoRow[] | null; error: RpcError | null }> };
      }).call(supabase, 'external_orders');
      const { data, error } = await from.select('order_id, channel, display_code, guest_name, pickup_eta').in('order_id', ids.split(','));
      if (error) throw Object.assign(new Error(error.message), error);
      return new Map<string, InfoRow>((data ?? []).map((r) => [r.order_id, r]));
    },
  });
}

/**
 * For a list of kitchen orders: a function giving each its delivery details, null for any other order (or when the
 * details cannot be read), and undefined while they are still being read, so a ticket can wait for them. Only orders on
 * the take-away table are asked about: delivery orders sit there, like pickup orders.
 */
export function useKitchenDeliveries(orders: readonly { id: string; table_number: number }[]) {
  const key = orders.filter((o) => isTakeawayTable(o.table_number)).map((o) => o.id).sort().join(',');
  const ids = useMemo(() => (key ? key.split(',') : []), [key]);
  const { data, isError } = useDeliveryInfo(ids);
  return useMemo(() => (orderId: string): KitchenDelivery | null | undefined => {
    const row = data?.get(orderId);
    if (row && isChannel(row.channel)) {
      return { channel: row.channel, code: row.display_code, name: row.guest_name, time: clock(row.pickup_eta) };
    }
    if (row) return { channel: 'other', code: row.display_code, name: row.guest_name, time: clock(row.pickup_eta) };
    if (!data && !isError && ids.includes(orderId)) return undefined;
    return null;
  }, [data, isError, ids]);
}

