/**
 * Order, check, line and modifier shapes (docs/architecture/phase1.md 2.3).
 * The check is a table session: check_id = table_sessions.id.
 */
import type { CurrencyCode, Minor } from './money';
import type { PaymentView } from './payment';

/** The JSON every placement RPC accepts (guest_place_order, staff_place_order, connector_post_order). */
export interface OrderLineInput {
  menu_item_id: string;
  /** 1..50, clamped by the server. */
  quantity: number;
  /** ≤ 200 characters. */
  notes?: string;
  /** Combos (existing). */
  choices?: { slot_id: string; item_id: string }[];
  /** Workstream A; quantity defaults to 1. */
  modifiers?: ModifierSelection[];
  /** For idempotent merges of shared-cart lines. */
  client_line_id?: string;
  /** ≤ 40: who the line is for (split by guest). */
  guest_label?: string;
}

export interface ModifierSelection {
  option_id: string;
  quantity?: number;
}

/** order_items.modifiers: the options as they were when ordered. */
export interface ModifierSnapshot {
  group_id: string;
  group_name: string;
  option_id: string;
  name: string;
  name_bs: string | null;
  name_ar: string | null;
  quantity: number;
  price_delta_minor: Minor;
}

export type LineSource = 'guest' | 'waiter' | 'till' | 'connector';
export const LINE_SOURCES: readonly LineSource[] = ['guest', 'waiter', 'till', 'connector'];

export type Station = 'kitchen' | 'bar';
export type LineStatus = 'pending' | 'preparing' | 'ready' | 'served';

export interface OrderLineView {
  id: string;
  order_id: string;
  check_id: string;
  menu_item_id: string;
  /** From menu_items, in the reader's locale. */
  name: string;
  quantity: number;
  /** Includes modifier deltas and combo surcharges. */
  unit_price_minor: Minor;
  line_total_minor: Minor;
  modifiers: ModifierSnapshot[];
  /** Combo contents, existing shape. */
  components: unknown | null;
  station: Station;
  status: LineStatus;
  notes: string | null;
  guest_label: string | null;
  added_via: LineSource;
  /** 0 unless workstream E voided some. */
  voided_quantity: number;
}

export type CheckStatus = 'open' | 'settling' | 'closed';

export type AdjustmentKind = 'discount_percent' | 'discount_amount' | 'comp' | 'loyalty_reward' | 'code';
export const ADJUSTMENT_KINDS: readonly AdjustmentKind[] = ['discount_percent', 'discount_amount', 'comp', 'loyalty_reward', 'code'];

/** check_adjustments row as check_view() returns it (2.5). No surcharge kind exists, by design. */
export interface AdjustmentView {
  id: string;
  check_id: string;
  order_item_id: string | null;
  kind: AdjustmentKind;
  /** Basis points for discount_percent, minor units otherwise. */
  value: number;
  amount_minor: Minor;
  source_ref: string | null;
  reason: string;
  created_by: string | null;
  approved_by: string | null;
  voided_at: string | null;
  voided_by: string | null;
  created_at: string;
}

/** public.check_view(_check_id): one table session and everything on it. */
export interface CheckView {
  check_id: string;
  table_id: string;
  table_number: number;
  opened_at: string;
  status: CheckStatus;
  orders: { id: string; order_code: string | null; status: string; lines: OrderLineView[] }[];
  adjustments: AdjustmentView[];
  payments: PaymentView[];
  gross_minor: Minor;
  adjustments_minor: Minor;
  paid_minor: Minor;
  due_minor: Minor;
  currency: CurrencyCode;
}

/** Same item + options + combo choices = the same cart line (A owns the cart's use of it). */
export function lineIdentity(line: Pick<OrderLineInput, 'menu_item_id' | 'choices' | 'modifiers' | 'notes'>): string {
  const mods = [...(line.modifiers ?? [])]
    .map((m) => `${m.option_id}x${m.quantity ?? 1}`)
    .sort()
    .join(',');
  const choices = [...(line.choices ?? [])]
    .map((c) => `${c.slot_id}=${c.item_id}`)
    .sort()
    .join(',');
  return [line.menu_item_id, choices, mods, (line.notes ?? '').trim()].join('|');
}
