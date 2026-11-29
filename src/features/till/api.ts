/**
 * The till's calls (supabase/migrations/20261207000200_e_till_functions.sql).
 * Every write takes an idempotency key the caller keeps for one intent, so a
 * retry after a dropped connection records nothing twice.
 */
import { supabase } from '@/integrations/supabase/client';
import type { CheckView } from '@/contracts/order';
import type { PaymentMethod } from '@/contracts/payment';
import type { FiscalJurisdiction } from '@/contracts/fiscal';

const call = async <T>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) throw new Error(error.message);
  return data as T;
};

export interface OpenCheck {
  check_id: string;
  table_id: string;
  table_number: number;
  guest_name: string | null;
  opened_at: string;
  gross_minor: number;
  paid_minor: number;
  due_minor: number;
  bill_requested: boolean;
  waiter: string | null;
}

export type TillCheck = Omit<CheckView, 'orders'> & {
  guest_name: string | null;
  orders: (CheckView['orders'][number] & { created_at: string; payment_status: string })[];
};

export interface Shift {
  id: string;
  register_name: string;
  opened_at: string;
  opening_float_minor: number;
  status: 'open' | 'closed';
  closed_at: string | null;
  expected_cash_minor: number | null;
  counted_cash_minor: number | null;
  difference_minor: number | null;
}

export interface Totals {
  currency: string;
  sales: { gross_minor: number; orders: number; checks: number };
  vat: { rate_bp: number; gross_minor: number; net_minor: number; vat_minor: number }[];
  voids: { count: number; amount_minor: number };
  discounts: { count: number; amount_minor: number; by_kind: Record<string, number> };
  net_sales_minor: number;
  payments: Partial<Record<PaymentMethod, number>>;
  refunds_minor: number;
  tips_minor: number;
  cash: { opening_float_minor: number; movements: { pay_in: number; pay_out: number; drop: number }; cash_tips_minor: number; expected_minor: number };
  waiters: { waiter: string; payments_minor: number; count: number }[];
}
export type XReport = Totals & { kind: 'X'; shift_id: string; register: string; opened_at: string; closed_at: string | null; status: string; counted_cash_minor: number | null; difference_minor: number | null };
export interface ZReport { id: string; business_day: string; z_number: number; totals: Totals & { title: string }; created_at: string }

export interface TillSettings {
  jurisdiction: FiscalJurisdiction;
  requireFiscalNumber: boolean;
  currency: string;
  cardTips: boolean;
  tillOn: boolean;
}

export const openChecks = async (): Promise<OpenCheck[]> => (await call<OpenCheck[] | null>('till_open_checks')) ?? [];
export const checkView = (checkId: string) => call<TillCheck>('check_view', { _check_id: checkId });

export const recordPayment = (a: {
  checkId: string; method: PaymentMethod; amountMinor: number; tipMinor?: number;
  allocations?: { order_item_id: string; quantity: number }[] | null; externalRef?: string | null;
  fiscalReceiptNumber?: string | null; key: string;
}) => call<{ payment_id: string; due_minor: number; replayed?: boolean }>('record_payment', {
  _check_id: a.checkId, _method: a.method, _amount_minor: a.amountMinor, _tip_minor: a.tipMinor ?? 0,
  _allocations: a.allocations && a.allocations.length ? a.allocations : null, _external_ref: a.externalRef ?? null,
  _fiscal_receipt_number: a.fiscalReceiptNumber ?? null, _idempotency_key: a.key,
});
export const voidPayment = (paymentId: string, reason: string, key: string) =>
  call('void_payment', { _payment_id: paymentId, _reason: reason, _idempotency_key: key });
export const recordRefund = (paymentId: string, amountMinor: number, reason: string, key: string,
  allocations: { order_item_id: string; quantity: number }[] | null = null) =>
  call('record_refund', { _payment_id: paymentId, _amount_minor: amountMinor, _allocations: allocations, _reason: reason, _idempotency_key: key });
export const voidLine = (orderItemId: string, quantity: number, reason: string, key: string) =>
  call<{ order_cancelled: boolean }>('void_order_line', { _order_item_id: orderItemId, _quantity: quantity, _reason: reason, _idempotency_key: key });
export const applyAdjustment = (a: { checkId: string; orderItemId: string | null; kind: 'discount_percent' | 'discount_amount' | 'comp'; value: number; reason: string; key: string }) =>
  call<{ amount_minor: number }>('apply_adjustment', {
    _check_id: a.checkId, _order_item_id: a.orderItemId, _kind: a.kind, _value: a.value, _reason: a.reason,
    _source_ref: null, _idempotency_key: a.key,
  });
export const voidAdjustment = (id: string, reason: string, key: string) =>
  call('void_adjustment', { _adjustment_id: id, _reason: reason, _idempotency_key: key });
export const transferLines = (from: string, to: string, lineIds: string[], key: string) =>
  call('transfer_lines', { _from_check: from, _to_check: to, _order_item_ids: lineIds, _idempotency_key: key });
export const mergeChecks = (from: string, to: string, key: string) =>
  call('merge_checks', { _from_check: from, _to_check: to, _idempotency_key: key });
export const closeCheck = (checkId: string) =>
  call<{ closed: boolean; outstanding: number }>('staff_close_session', { _session_id: checkId });

export const openShift = (floatMinor: number, key: string, register = 'main') =>
  call<{ shift_id: string }>('open_shift', { _register_name: register, _opening_float_minor: floatMinor, _idempotency_key: key });
export const moveCash = (shiftId: string, kind: 'pay_in' | 'pay_out' | 'drop', amountMinor: number, reason: string, key: string) =>
  call('move_cash', { _shift_id: shiftId, _kind: kind, _amount_minor: amountMinor, _reason: reason, _idempotency_key: key });
export const xReport = (shiftId: string) => call<XReport>('x_report', { _shift_id: shiftId });
export const closeShift = (shiftId: string, countedMinor: number, note: string | null, key: string) =>
  call<{ expected_cash_minor: number; counted_cash_minor: number; difference_minor: number }>('close_shift_v2', {
    _shift_id: shiftId, _counted_cash_minor: countedMinor, _note: note, _idempotency_key: key,
  });
export const closeDay = (day: string | null, key: string) =>
  call<{ z_number: number; business_day: string; totals: Totals }>('close_day', { _day: day, _idempotency_key: key });
export const accountingExport = (from: string, to: string, format: 'csv_daily' | 'csv_lines') =>
  call<string>('accounting_export', { _from: from, _to: to, _format: format });

export async function currentShift(): Promise<Shift | null> {
  const { data, error } = await supabase.from('shifts' as never).select('*').eq('status', 'open').order('opened_at', { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as Shift[])[0] ?? null;
}

export async function zReports(limit = 14): Promise<ZReport[]> {
  const { data, error } = await supabase.from('z_reports' as never).select('id, business_day, z_number, totals, created_at')
    .order('business_day', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as ZReport[];
}

export async function tillSettings(): Promise<TillSettings> {
  const [{ data: s }, { data: f }] = await Promise.all([
    supabase.from('restaurant_settings').select('fiscal_jurisdiction, require_fiscal_number, currency').limit(1).maybeSingle(),
    supabase.from('venue_features' as never).select('feature, enabled'),
  ]);
  const flags = new Map(((f ?? []) as unknown as { feature: string; enabled: boolean }[]).map((x) => [x.feature, x.enabled]));
  const row = s as { fiscal_jurisdiction?: string; require_fiscal_number?: boolean; currency?: string } | null;
  return {
    jurisdiction: (row?.fiscal_jurisdiction ?? 'ba-fbih') as FiscalJurisdiction,
    requireFiscalNumber: !!row?.require_fiscal_number,
    currency: row?.currency ?? 'BAM',
    cardTips: flags.get('card_tips') === true,
    tillOn: flags.get('till') === true,
  };
}

/** The message a database refusal carries, cleaned for a toast. */
export const reason = (e: unknown): string => (e instanceof Error ? e.message : String(e));
