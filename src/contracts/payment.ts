/** The payment record (docs/architecture/phase1.md 2.4). Workstream E's RPCs are the only writers. */
import type { CurrencyCode, Minor } from './money';

export type PaymentMethod = 'cash' | 'pos_terminal' | 'card_online' | 'bank_transfer' | 'voucher' | 'on_account';
export const PAYMENT_METHODS: readonly PaymentMethod[] = ['cash', 'pos_terminal', 'card_online', 'bank_transfer', 'voucher', 'on_account'];

/** Methods whose tip is a card tip (locked behind the card_tips flag; BiH needs a legal opinion). */
export const CARD_METHODS: readonly PaymentMethod[] = ['pos_terminal', 'card_online'];

export type PaymentKind = 'sale' | 'refund';
export type PaymentStatus = 'recorded' | 'voided';

export interface PaymentAllocation {
  order_item_id: string;
  /** Fractional for "split this pizza in three". */
  quantity: number;
  amount_minor: Minor;
}

export interface PaymentView {
  id: string;
  check_id: string;
  kind: PaymentKind;
  method: PaymentMethod;
  /** Always positive; kind says the direction. Includes the tip. */
  amount_minor: Minor;
  tip_minor: Minor;
  currency: CurrencyCode;
  status: PaymentStatus;
  fiscal_receipt_number: string | null;
  external_ref: string | null;
  allocations: PaymentAllocation[];
  recorded_by: string | null;
  created_at: string;
}
