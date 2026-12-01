/**
 * One sender per intent kind: the RPC a screen calls online, called with the idempotency key
 * made at the tap (the intent's id). Errors keep the database's code, detail and the HTTP
 * status (RpcError), so the queue can tell a dropped connection from a refusal.
 *
 * The argument shapes are the same as the screens' own wrappers (src/features/waiter/api.ts,
 * src/features/till/api.ts, src/features/menu-time/api.ts); the keyed kitchen and floor
 * wrappers are 20261226000100_offline_replay.sql.
 */
import { supabase } from '@/integrations/supabase/client';
import { RpcError, type AdjustmentArgs, type Intent, type IntentKind, type PaymentArgs, type VoidArgs } from './model';
import type { Sender } from './queue';
import type { OrderLineInput } from '@/contracts/order';

export async function callRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  let response: { data: unknown; error: { message: string; code?: string; details?: string | null } | null; status?: number };
  try {
    response = await supabase.rpc(fn as never, args as never) as unknown as typeof response;
  } catch (error) {
    // supabase-js answers a dropped connection with an error object; a throw is one too.
    throw new RpcError(error instanceof Error ? error.message : String(error), null, null, 0);
  }
  const { data, error, status } = response;
  if (error) throw new RpcError(error.message, error.code || null, error.details ?? null, typeof status === 'number' ? status : null);
  return data as T;
}

const money = (minor: number) => (minor / 100).toFixed(2);

export interface PlaceArgs extends Record<string, unknown> {
  checkId: string;
  items: OrderLineInput[];
  guestLabel: string | null;
  /** What the pad showed for the round: a different total from the server is said, not hidden. */
  expectedTotalMinor: number;
  /** Each line's total as the pad showed it (same order as `items`), to resend part of a round. */
  lineTotalsMinor?: number[];
}

export interface OpenAndPlaceArgs extends Record<string, unknown> {
  tableId: string;
  covers: number | null;
  /** The key of the "open the table" step, made at the same tap. */
  openKey: string;
  items: OrderLineInput[];
  guestLabel: string | null;
  expectedTotalMinor: number;
  lineTotalsMinor?: number[];
  /** Filled in once the table is open (progress), so a reload does not ask again. */
  checkId?: string | null;
}

interface PlaceResult { order_id: string; order_code: string; total_minor: number; check_id: string; replayed?: boolean }

const priceNotice = (intent: Intent, expected: number, result: PlaceResult) => (
  typeof result?.total_minor === 'number' && expected > 0 && result.total_minor !== expected
    ? `Sent as order ${result.order_code}. The price changed: the check says ${money(result.total_minor)}, the pad showed ${money(expected)}.`
    : null);

/** A round with the waiter's course on a line goes through the courses wrapper (same key: still one order). */
const placeRpc = (items: readonly unknown[]): string =>
  (items.some((i) => typeof (i as { course?: unknown })?.course === 'number') ? 'staff_place_order_courses' : 'staff_place_order');

const placeOrder: Sender = async (intent) => {
  const a = intent.args as PlaceArgs;
  const result = await callRpc<PlaceResult>(placeRpc(a.items), {
    _check_id: a.checkId, _items: a.items, _idempotency_key: intent.id, _guest_label: a.guestLabel,
  });
  return { result, notice: priceNotice(intent, a.expectedTotalMinor, result) };
};

const openAndPlace: Sender = async (intent, ctx) => {
  const a = intent.args as OpenAndPlaceArgs;
  let checkId = a.checkId ?? null;
  if (!checkId) {
    const opened = await callRpc<{ check_id: string }>('staff_open_check', { _table_id: a.tableId, _covers: a.covers, _idempotency_key: a.openKey });
    checkId = opened.check_id;
    await ctx.progress({ checkId });
  }
  const result = await callRpc<PlaceResult>(placeRpc(a.items), {
    _check_id: checkId, _items: a.items, _idempotency_key: intent.id, _guest_label: a.guestLabel,
  });
  return { result, notice: priceNotice(intent, a.expectedTotalMinor, result) };
};

const recordPayment: Sender = async (intent) => {
  const a = intent.args as PaymentArgs;
  const result = await callRpc<{ payment_id: string; due_minor: number }>('record_payment', {
    _check_id: a.checkId, _method: a.method, _amount_minor: a.amountMinor, _tip_minor: a.tipMinor ?? 0,
    _allocations: a.allocations && a.allocations.length ? a.allocations : null, _external_ref: null,
    _fiscal_receipt_number: a.fiscalReceiptNumber ?? null, _idempotency_key: intent.id,
  });
  return { result };
};

const voidLine: Sender = async (intent) => {
  const a = intent.args as VoidArgs;
  const result = await callRpc('void_order_line', {
    _order_item_id: a.orderItemId, _quantity: a.quantity, _reason: a.reason, _idempotency_key: intent.id,
  });
  return { result };
};

const applyAdjustment: Sender = async (intent) => {
  const a = intent.args as AdjustmentArgs;
  const result = await callRpc<{ amount_minor: number }>('apply_adjustment', {
    _check_id: a.checkId, _order_item_id: a.orderItemId, _kind: a.kind, _value: a.value, _reason: a.reason,
    _source_ref: null, _idempotency_key: intent.id,
  });
  const notice = typeof result?.amount_minor === 'number' && a.amountMinor > 0 && result.amount_minor !== a.amountMinor
    ? `Discount applied: ${money(result.amount_minor)} (the till had worked out ${money(a.amountMinor)}).`
    : null;
  return { result, notice };
};

export interface BumpArgs extends Record<string, unknown> {
  itemIds: string[];
  status: 'preparing' | 'ready' | 'served';
}

interface BumpResult { items: { id: string; outcome: 'done' | 'already' | 'refused'; status: string | null; reason: string | null }[]; refused: number }

const bump: Sender = async (intent) => {
  const a = intent.args as BumpArgs;
  const result = await callRpc<BumpResult>('offline_bump_items', { _item_ids: a.itemIds, _status: a.status, _idempotency_key: intent.id });
  const refused = (result?.items ?? []).filter((i) => i.outcome === 'refused');
  const table = intent.scope.tableNumber ? `Table ${intent.scope.tableNumber}` : 'A ticket';
  const notice = refused.length === 0 ? null
    : refused.every((i) => i.reason === 'cancelled' || i.reason === 'missing')
      ? `${table}: ${refused.length === 1 ? 'a line was' : `${refused.length} lines were`} cancelled meanwhile.`
      : `${table}: ${refused.length === 1 ? 'a line' : `${refused.length} lines`} could not be moved (${refused[0].reason}).`;
  return { result, notice };
};

export interface OrderStatusArgs extends Record<string, unknown> {
  orderId: string;
  status: 'preparing' | 'ready' | 'served';
}

const orderStatus: Sender = async (intent) => {
  const a = intent.args as OrderStatusArgs;
  const result = await callRpc<{ outcome: string; reason: string | null }>('offline_set_order_status', {
    _order_id: a.orderId, _status: a.status, _idempotency_key: intent.id,
  });
  const table = intent.scope.tableNumber ? `Table ${intent.scope.tableNumber}` : 'The order';
  const notice = result?.outcome === 'refused'
    ? (result.reason === 'cancelled' ? `${table}: the order was cancelled meanwhile.` : `${table}: not changed (${result.reason}).`)
    : null;
  return { result, notice };
};

export interface AlertArgs extends Record<string, unknown> {
  kind: 'call' | 'bill';
  action: 'ack' | 'resolve';
  alertId: string;
}

const alert: Sender = async (intent) => {
  const a = intent.args as AlertArgs;
  const result = await callRpc<{ outcome: string; mine?: boolean; status?: string }>('offline_alert', {
    _kind: a.kind, _action: a.action, _alert_id: a.alertId, _idempotency_key: intent.id,
  });
  const table = intent.scope.tableNumber ? `table ${intent.scope.tableNumber}` : 'that table';
  const notice = a.action === 'ack' && result?.outcome === 'already'
    ? (result.status === 'resolved' ? `Someone already dealt with ${table}.` : `Someone else is already going to ${table}.`)
    : null;
  return { result, notice };
};

export interface AvailabilityArgs extends Record<string, unknown> {
  menuItemId: string;
  until: 'service' | 'day' | 'tomorrow' | 'manual' | 'on';
}

const availability: Sender = async (intent) => {
  const a = intent.args as AvailabilityArgs;
  return { result: await callRpc('staff_set_item_availability', { _menu_item_id: a.menuItemId, _until: a.until, _idempotency_key: intent.id }) };
};

export interface StockArgs extends Record<string, unknown> {
  menuItemId: string;
  delta: number;
}

const stock: Sender = async (intent) => {
  const a = intent.args as StockArgs;
  return { result: await callRpc('staff_adjust_stock', { _menu_item_id: a.menuItemId, _delta: a.delta, _idempotency_key: intent.id }) };
};

export const SENDERS: Record<IntentKind, Sender> = {
  'order.place': placeOrder,
  'order.open_and_place': openAndPlace,
  'payment.record': recordPayment,
  'line.void': voidLine,
  'adjustment.apply': applyAdjustment,
  'kds.bump': bump,
  'order.status': orderStatus,
  alert,
  'menu.availability': availability,
  'menu.stock': stock,
};
