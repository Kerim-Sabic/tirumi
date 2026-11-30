/**
 * Workstream B's calls (supabase/migrations/20261204000100_b_waiter.sql).
 *
 * Staff writes take an idempotency key the caller keeps for one intent, so a retry after a
 * dropped connection opens no second check and sends no second round (contract 2.9).
 * Payments are never written here: the pay sheet is workstream E's (src/features/till).
 */
import { supabase } from '@/integrations/supabase/client';
import { diningTables } from '@/lib/dining-tables';
import type { CheckView, ModifierSnapshot, OrderLineInput } from '@/contracts/order';

/** What the RPCs raise, with the fields the screens read (code P0002 + DETAIL = the dishes refused). */
export class WaiterApiError extends Error {
  code: string | null;
  details: string | null;
  constructor(message: string, code: string | null = null, details: string | null = null) {
    super(message);
    this.name = 'WaiterApiError';
    this.code = code;
    this.details = details;
  }
}

const call = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new WaiterApiError(error.message, error.code ?? null, error.details ?? null);
  return data as T;
};

/** The dishes a refusal names in its DETAIL (a JSON array of ids), or none. */
export function refusedItemIds(err: unknown): string[] {
  const e = err as { code?: string | null; details?: string | null } | null;
  if (!e || e.code !== 'P0002' || !e.details) return [];
  try {
    const ids = JSON.parse(e.details);
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

// ------------------------------------------------------------- the cart

/** One line of the table's shared cart, as b_cart_view returns it. */
export interface CartViewLine {
  client_line_id: string;
  menu_item_id: string;
  quantity: number;
  notes: string | null;
  /** Who the line is for: the name of the guest who added it. */
  guest_label: string | null;
  /** Added by the phone that asked. */
  mine: boolean;
  by: 'guest' | 'waiter';
  name: string | null;
  name_bs: string | null;
  name_ar: string | null;
  /** Today's unit price with options; null when the line cannot be ordered right now. */
  unit_price_minor: number | null;
  line_total_minor: number | null;
  modifiers: ModifierSnapshot[];
  components: unknown | null;
  /** Why it cannot be ordered right now, if it cannot. */
  problem: 'sold_out' | 'options' | null;
  /** The line as a placement RPC takes it. */
  line: OrderLineInput;
  updated_at: string;
}

export interface CartOrderRef {
  order_id: string;
  order_code: string | null;
  by: string | null;
  at?: string;
}

export interface CartView {
  check_id: string;
  /** Moves with every change to the cart. */
  rev: number;
  lines: CartViewLine[];
  /** Portions, not lines. */
  count: number;
  total_minor: number;
  currency: string;
  /** The last order the cart (or a phone's part of it) was sent as. */
  last_order: CartOrderRef | null;
}

/** The cart as a phone at the table gets it. */
export interface GuestCartView extends CartView {
  /** False when the restaurant switched the shared cart off. */
  enabled: boolean;
  /** This phone's lines have just been sent ('table': by somebody else, 'own': from its own cart page). */
  hold: (CartOrderRef & { kind: 'table' | 'own' }) | null;
  /**
   * Set when a write was not taken. 'sent': that line is already on an order. 'hold': the phone
   * has to drop its sent lines first (the hold), then it may write again.
   */
  refused?: 'sent' | 'hold';
}

export interface Phone {
  sessionId: string;
  sessionToken: string;
  clientId: string;
  /** The first 13 characters of this phone's checkout keys (src/lib/shared-cart.ts). */
  clientTag: string;
}

const phoneArgs = (p: Phone) => ({ _session_id: p.sessionId, _session_token: p.sessionToken, _client_id: p.clientId, _client_tag: p.clientTag });

export const guestCartGet = (p: Phone, ackOrder: string | null = null) =>
  call<GuestCartView>('guest_cart_get', { ...phoneArgs(p), _ack_order: ackOrder });

export const guestCartUpsert = (p: Phone, line: OrderLineInput) =>
  call<GuestCartView>('guest_cart_upsert_line', { ...phoneArgs(p), _line: line });

export const guestCartRemove = (p: Phone, clientLineId: string) =>
  call<GuestCartView>('guest_cart_remove_line', { ...phoneArgs(p), _client_line_id: clientLineId });

export interface CartPlaceResult {
  /** 'empty': somebody else sent it a moment ago (see cart.last_order). */
  status: 'placed' | 'empty';
  replayed?: boolean;
  order_id?: string;
  order_code?: string;
  held?: boolean;
  lines?: number;
  cart: CartView;
}

/** Send the table's whole cart as one order. `clientOrderId`: one per press of Send, kept across its retries. */
export const guestCartPlace = (p: Phone, clientOrderId: string, guestName: string | null, paymentMethod: 'cash' | 'pos_terminal' = 'cash') =>
  call<CartPlaceResult>('guest_cart_place', {
    ...phoneArgs(p), _client_order_id: clientOrderId, _guest_name: guestName, _payment_method: paymentMethod,
  });

// --------------------------------------------------------------- the tab

/** One line of an order on the guest's tab (guest_get_tab, as workstream B returns it). */
export interface TabLine {
  id: string;
  menu_item_id?: string;
  quantity: number;
  unit_price: number;
  notes: string | null;
  status: string;
  components?: unknown;
  /** The options it was ordered with (the snapshot). */
  modifiers?: ModifierSnapshot[];
  /** Who it is for. */
  guest_label?: string | null;
  added_via?: 'guest' | 'waiter' | 'till' | 'connector';
  station?: 'kitchen' | 'bar';
  voided_quantity?: number;
  menu_items: { name: string | null; name_ar: string | null; name_bs: string | null } | null;
}

export interface TabOrder {
  id: string;
  order_code?: string | null;
  status: string;
  total: number;
  notes: string | null;
  guest_name: string | null;
  payment_method: string | null;
  payment_status: string | null;
  created_at: string;
  held?: boolean;
  order_items: TabLine[];
}

export interface TableTab {
  orders: TabOrder[];
  bill_request: { id: string; status: string; created_at: string } | null;
  members: string[];
  /** The table's shared cart. */
  cart: CartView | null;
  /** What the till has recorded for the table. */
  payments: { kind: 'sale' | 'refund'; method: string; amount_minor: number; tip_minor: number; created_at: string }[];
  /** The ledger's arithmetic (workstream E); null on a database without it. */
  totals: { gross_minor: number; adjustments_minor: number; paid_minor: number; due_minor: number } | null;
  currency: string;
  opened_via: 'guest' | 'waiter' | 'till';
}

/** The guest's tab with everything workstream B added to it. Older servers leave the new parts out. */
export async function tableTab(sessionId: string, sessionToken: string): Promise<TableTab> {
  const raw = (await call<Partial<TableTab> | null>('guest_get_tab', { _session_id: sessionId, _session_token: sessionToken })) ?? {};
  return {
    orders: Array.isArray(raw.orders) ? raw.orders : [],
    bill_request: raw.bill_request ?? null,
    members: Array.isArray(raw.members) ? raw.members : [],
    cart: raw.cart ?? null,
    payments: Array.isArray(raw.payments) ? raw.payments : [],
    totals: raw.totals ?? null,
    currency: raw.currency ?? 'BAM',
    opened_via: raw.opened_via ?? 'guest',
  };
}

// -------------------------------------------------------- another round

export interface RoundLine {
  line: OrderLineInput;
  name: string;
  name_bs: string | null;
  name_ar: string | null;
  quantity: number;
  station?: 'kitchen' | 'bar';
  unit_price_minor: number;
  modifiers: ModifierSnapshot[];
  components: unknown | null;
}

export interface RoundUnavailable {
  menu_item_id: string;
  name: string | null;
  name_bs: string | null;
  name_ar: string | null;
  quantity: number;
  /** 'sold_out': off the menu or out for now. 'options': the options it was ordered with changed. */
  reason: 'sold_out' | 'options';
}

export interface Round {
  /** Null when the table has not ordered anything yet. */
  from_order_id: string | null;
  order_code: string | null;
  /** Only the drinks of that order (the default); false when a whole order was asked for. */
  drinks_only: boolean;
  lines: RoundLine[];
  unavailable: RoundUnavailable[];
}

/** The last round's drinks (or one order's lines) as cart lines. A guest passes the table's token; staff do not. */
export const anotherRound = (checkId: string, opts: { fromOrderId?: string | null; sessionToken?: string | null } = {}) =>
  call<Round>('another_round', {
    _check_id: checkId, _from_order_id: opts.fromOrderId ?? null, _session_token: opts.sessionToken ?? null,
  });

// ------------------------------------------------------------ the waiter

export interface OpenCheckResult {
  check_id: string;
  table_id: string;
  table_number: number;
  /** True when this call opened it; false when the table was already open. */
  opened: boolean;
  opened_via: 'guest' | 'waiter' | 'till';
  replayed?: boolean;
}

export const openCheck = (tableId: string, covers: number | null, idempotencyKey: string) =>
  call<OpenCheckResult>('staff_open_check', { _table_id: tableId, _covers: covers, _idempotency_key: idempotencyKey });

export interface StaffOrderResult {
  order_id: string;
  order_code: string;
  check_id: string;
  status: string;
  total_minor: number;
  currency: string;
  lines: number;
  replayed?: boolean;
}

export const placeStaffOrder = (checkId: string, items: OrderLineInput[], idempotencyKey: string, guestLabel: string | null = null) =>
  call<StaffOrderResult>('staff_place_order', {
    _check_id: checkId, _items: items, _idempotency_key: idempotencyKey, _guest_label: guestLabel,
  });

export const staffCartView = (checkId: string) => call<CartView>('staff_cart_view', { _check_id: checkId });

export interface QuickKey {
  menu_item_id: string;
  units: number;
}

export const quickKeys = (limit = 12) => call<QuickKey[]>('staff_quick_keys', { _limit: limit });

/** check_view as workstream E returns it (ledger-aware): the fields the waiter's check screen reads. */
export type WaiterCheck = Omit<CheckView, 'orders'> & {
  guest_name?: string | null;
  orders: (CheckView['orders'][number] & { created_at?: string; payment_status?: string })[];
};

export const waiterCheck = (checkId: string) => call<WaiterCheck>('check_view', { _check_id: checkId });

export interface FloorTable {
  id: string;
  table_number: number;
  /** The open check on it, if any. */
  check_id: string | null;
  opened_at: string | null;
  /** The waiter the open check belongs to, if any. */
  waiter_id: string | null;
}

/** Every table of the restaurant with its open check, for the table picker. */
export async function floorTables(): Promise<FloorTable[]> {
  const [tables, sessions] = await Promise.all([
    diningTables('id, table_number').order('table_number'),
    supabase.from('table_sessions').select('id, table_id, opened_at, assigned_waiter_id').eq('is_active', true),
  ]);
  if (tables.error) throw new WaiterApiError(tables.error.message, tables.error.code);
  if (sessions.error) throw new WaiterApiError(sessions.error.message, sessions.error.code);
  const open = new Map((sessions.data ?? []).map((s) => [s.table_id, s]));
  return (tables.data ?? []).map((t) => {
    const s = open.get(t.id);
    return {
      id: t.id, table_number: t.table_number,
      check_id: s?.id ?? null, opened_at: s?.opened_at ?? null, waiter_id: s?.assigned_waiter_id ?? null,
    };
  });
}

export const WAITER_KEYS = {
  menu: ['waiter', 'menu'] as const,
  quick: ['waiter', 'quick-keys'] as const,
  floor: ['waiter', 'floor'] as const,
  check: (checkId: string) => ['waiter', 'check', checkId] as const,
  cart: (checkId: string) => ['waiter', 'cart', checkId] as const,
  round: (checkId: string) => ['waiter', 'round', checkId] as const,
};
