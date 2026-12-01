/**
 * Detailed reports: the shapes the report functions return (supabase/migrations/20261225000100_reports.sql) and
 * the pure helpers the screens share. No React, no client. Money is whole minor units (`*_minor`) with the
 * restaurant's currency beside it.
 *
 * Not fiscal documents: these are tirumi's own totals for the owner and the accountant.
 */
import { formatMoney, type CurrencyCode } from '@/contracts/money';
import { businessDayISO } from '@/lib/reporting';

export const NOT_FISCAL_NOTE = 'Not a fiscal document. Totals from tirumi for your own control and your accountant; the fiscal daily report comes only from your fiscal device.';

// ------------------------------------------------------------------------------------------------ shapes

export interface HeatCell { weekday: number; hour: number; orders: number; revenue_minor: number }
export interface Heat {
  from: string; to: string; weeks: number; currency: string; measure: string;
  days_per_weekday: Record<string, number>; cells: HeatCell[];
}

export interface SalesItem {
  menu_item_id: string | null; name: string; name_bs: string | null; category: string; station: string;
  quantity: number; gross_minor: number; price_rule_minor: number; options_minor: number; net_minor: number;
  day_price_qty: number; deleted: boolean;
}
export interface SalesOption { name: string; group: string | null; quantity: number; revenue_minor: number }
export interface SalesTotals {
  quantity: number; orders: number; gross_minor: number; price_rule_minor: number; options_minor: number; net_minor: number;
  discounts_minor: number; net_after_discounts_minor: number; voided_quantity: number;
}
export interface Sales { from: string; to: string; currency: string; items: SalesItem[]; options: SalesOption[]; totals: SalesTotals }

export type ExceptionKind = 'refund' | 'line_void' | 'order_cancel' | 'payment_void' | 'discount';
export interface ExceptionRow {
  at: string; day: string; kind: ExceptionKind; amount_minor: number; quantity: number | null; reason: string | null;
  by: string | null; approved_by: string | null; channel: 'table' | 'pickup' | 'delivery' | null; table_number: number | null; order_code: string | null;
  item: string | null; method: string | null; adjustment: string | null; value: number | null; voided: boolean;
}
export interface Exceptions {
  from: string; to: string; currency: string; rows: ExceptionRow[]; total_rows: number; truncated: boolean;
  by_kind: { kind: ExceptionKind; count: number; amount_minor: number }[];
  by_person: { by: string; count: number; amount_minor: number; by_kind: Partial<Record<ExceptionKind, number>> }[];
}

export interface Tips {
  from: string; to: string; currency: string; jurisdiction: string; card_tips_allowed: boolean;
  totals: { tips_minor: number; cash_minor: number; payments: number; avg_tip_pct: number; payments_in_period: number };
  by_method: { method: string; tips_minor: number; payments: number }[];
  by_waiter: { waiter: string; tips_minor: number; payments: number; avg_tip_minor: number }[];
  by_day: { day: string; tips_minor: number; payments: number }[];
}

export interface TablesReport {
  from: string; to: string; currency: string;
  summary: {
    checks: number; turned: number; left_open: number; avg_minutes: number | null; median_minutes: number | null; p90_minutes: number | null;
    avg_spend_minor: number | null; median_spend_minor: number | null; spend_minor: number; checks_with_guests: number; guests: number;
    spend_per_guest_minor: number | null;
  };
  buckets: { label: 'under_30' | '30_60' | '60_90' | '90_120' | 'over_120'; checks: number }[];
  by_table: { table_number: number; checks: number; avg_minutes: number | null; avg_spend_minor: number; guests: number; spend_per_guest_minor: number | null }[];
  by_weekday: { weekday: number; checks: number; avg_minutes: number | null; avg_spend_minor: number }[];
}

export interface Channels {
  from: string; to: string; currency: string;
  channels: { channel: 'table' | 'pickup' | 'delivery'; orders: number; net_minor: number; items: number; avg_order_minor: number; share_pct: number }[];
  by_day: { day: string; table_minor: number; pickup_minor: number; table_orders: number; pickup_orders: number; delivery_minor?: number; delivery_orders?: number }[];
  pickup: { asap: number; ahead: number; placed_for_later_day: number; cancelled: number; cancelled_minor: number };
}

/**
 * Delivery orders by channel (reports_delivery): what the platforms owe the restaurant for the products, not money
 * collected. No platform payment or payout is recorded in this version, and this is not a fiscal document.
 */
export interface DeliveryChannelRow {
  channel: 'wolt' | 'glovo' | 'korpa' | 'zapp' | 'phone' | 'other';
  orders: number; items_minor: number; merchant_discount_minor: number; owed_minor: number;
  cancelled: number; cancelled_minor: number; needs_attention: number;
}
export interface DeliveryReport {
  from: string; to: string; currency: string; channels: DeliveryChannelRow[];
  owed_minor: number; settled_tracked: boolean; notice: string;
}

export interface AccountantDaily {
  day: string; orders: number; checks: number; gross_minor: number; discounts_minor: number; net_sales_minor: number; vat_minor: number;
  payments: Record<string, number>; refunds_minor: number; tips_minor: number; cash_tips_minor: number; voids_minor: number; voids_count: number;
}
export interface AccountantPayment {
  at: string; day: string; kind: 'sale' | 'refund'; method: string; amount_minor: number; tip_minor: number; channel: 'table' | 'pickup' | 'delivery';
  table_number: number | null; orders: string | null; by: string | null; fiscal_receipt_number: string | null; reason: string | null;
}
export interface AccountantPack {
  notice: string; venue_name: string; currency: string; jurisdiction: string; from: string; to: string; generated_at: string;
  daily: AccountantDaily[];
  vat: { day: string; rate_bp: number; gross_minor: number; net_minor: number; vat_minor: number }[];
  payments: AccountantPayment[]; payments_total: number; payments_truncated: boolean;
  items: SalesItem[]; sales_totals: SalesTotals; exceptions: Exceptions;
}

// ------------------------------------------------------------------------------------------------ money

export const money = (minor: number | null | undefined, currency = 'BAM'): string =>
  minor === null || minor === undefined ? '–' : formatMoney(Math.round(minor), currency as CurrencyCode, 'en');

/** A change with its sign, once: "+3.00 KM", "−60.00 KM", or "0.00 KM" for nothing. */
export const signedMoney = (minor: number | null | undefined, currency = 'BAM'): string => {
  const m = Math.round(minor ?? 0);
  return m === 0 ? money(0, currency) : `${m > 0 ? '+' : '−'}${money(Math.abs(m), currency)}`;
};

/** "KM 1,234.50" without the currency, for tables whose header already names it. */
export const amount = (minor: number | null | undefined): string =>
  minor === null || minor === undefined ? '–' : (Math.round(minor) / 100).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const whole = (n: number | null | undefined): string => (n === null || n === undefined ? '–' : Math.round(n).toLocaleString('en'));
export const pct = (n: number | null | undefined): string => (n === null || n === undefined ? '–' : `${n.toLocaleString('en', { maximumFractionDigits: 1 })}%`);

/** "1 h 25 min" / "40 min". */
export function minutesText(m: number | null | undefined): string {
  if (m === null || m === undefined) return '–';
  const t = Math.round(m);
  return t < 60 ? `${t} min` : `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, '0')} min`;
}

// ------------------------------------------------------------------------------------------------ periods

export type PeriodId = 'today' | 'yesterday' | '7' | '30' | 'month' | 'last-month' | 'custom';
export const PERIODS: { id: PeriodId; label: string }[] = [
  { id: 'today', label: 'Today' }, { id: 'yesterday', label: 'Yesterday' }, { id: '7', label: 'Last 7 days' }, { id: '30', label: 'Last 30 days' },
  { id: 'month', label: 'This month' }, { id: 'last-month', label: 'Last month' }, { id: 'custom', label: 'Pick dates' },
];

const dayMs = 86_400_000;
const parseDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const fmtDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number): string => fmtDay(parseDay(iso) + n * dayMs);
export const daysBetween = (from: string, to: string): number => Math.round((parseDay(to) - parseDay(from)) / dayMs);

/** A period as trading days (05:00 to 05:00, like the rest of the admin), counted back from `today`. */
export function periodRange(id: PeriodId, today: string = businessDayISO(), custom?: { from: string; to: string }): { from: string; to: string } {
  switch (id) {
    case 'today': return { from: today, to: today };
    case 'yesterday': return { from: addDays(today, -1), to: addDays(today, -1) };
    case '7': return { from: addDays(today, -6), to: today };
    case '30': return { from: addDays(today, -29), to: today };
    case 'month': return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'last-month': {
      const first = `${today.slice(0, 7)}-01`;
      const lastDay = addDays(first, -1);
      return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay };
    }
    default: return custom ?? { from: addDays(today, -6), to: today };
  }
}

/** What is wrong with a custom period, or null. The database refuses more than a year. */
export function periodProblem(from: string, to: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return 'Pick both dates.';
  if (to < from) return 'The end must not be before the start.';
  if (daysBetween(from, to) + 1 > 366) return 'Pick a period of at most a year.';
  return null;
}

// ------------------------------------------------------------------------------------------------ busy hours

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export type HeatMetric = 'orders' | 'revenue';

/** The trading day runs 05:00 to 05:00, so the rows run 05 … 23, 00 … 04. */
export const TRADING_HOURS: number[] = [...Array.from({ length: 19 }, (_, i) => i + 5), 0, 1, 2, 3, 4];
export const hourLabel = (h: number): string => `${String(h).padStart(2, '0')}:00`;

export interface HeatGrid {
  /** Hours shown, in trading order, the quiet ends trimmed. */
  hours: number[];
  /** [hour index][weekday 0-6]: what that weekday-hour took on an average such day, and in total. */
  avg: number[][];
  total: number[][];
  orders: number[][];
  max: number;
  /** The best weekday-hour by the chosen metric, or null with no sales. */
  peak: { weekday: number; hour: number; avg: number; orders: number; revenue_minor: number } | null;
}

/** Cells to a grid. `avg` divides by how many of that weekday the window holds, so a Friday is compared with a Friday. */
export function heatGrid(heat: Pick<Heat, 'cells' | 'days_per_weekday'>, metric: HeatMetric): HeatGrid {
  const days = (wd: number) => Math.max(Number(heat.days_per_weekday?.[String(wd)] ?? 1), 1);
  const val = (c: HeatCell) => (metric === 'orders' ? c.orders : c.revenue_minor);
  const used = new Set(heat.cells.filter((c) => c.orders > 0).map((c) => c.hour));
  const order = TRADING_HOURS;
  const first = order.findIndex((h) => used.has(h));
  const last = order.length - 1 - [...order].reverse().findIndex((h) => used.has(h));
  const hours = used.size === 0 ? [] : order.slice(first, last + 1);
  const grid = (f: (c: HeatCell | undefined, wd: number) => number) => hours.map((h) => Array.from({ length: 7 }, (_, i) => f(heat.cells.find((c) => c.hour === h && c.weekday === i + 1), i + 1)));
  const avg = grid((c, wd) => (c ? val(c) / days(wd) : 0));
  const total = grid((c) => (c ? val(c) : 0));
  const orders = grid((c) => (c ? c.orders : 0));
  let max = 0;
  let peak: HeatGrid['peak'] = null;
  hours.forEach((h, hi) => avg[hi].forEach((v, wi) => {
    if (v > max) {
      max = v;
      const c = heat.cells.find((x) => x.hour === h && x.weekday === wi + 1)!;
      peak = { weekday: wi + 1, hour: h, avg: v, orders: c.orders, revenue_minor: c.revenue_minor };
    }
  }));
  return { hours, avg, total, orders, max, peak };
}

/** 0 to 4: how strong a cell is against the busiest, for the colour steps. */
export const heatLevel = (v: number, max: number): 0 | 1 | 2 | 3 | 4 => {
  if (!(v > 0) || !(max > 0)) return 0;
  const r = v / max;
  return r > 0.75 ? 4 : r > 0.5 ? 3 : r > 0.25 ? 2 : 1;
};

// ------------------------------------------------------------------------------------------------ sales grouping

export type SalesView = 'dish' | 'category' | 'station';
export interface SalesRow {
  key: string; name: string; sub: string | null; quantity: number; gross_minor: number; price_rule_minor: number; options_minor: number;
  net_minor: number; day_price_qty: number; share_pct: number;
}

export const STATION_LABEL: Record<string, string> = { kitchen: 'Kitchen', bar: 'Bar' };
export const stationLabel = (s: string): string => STATION_LABEL[s] ?? s.charAt(0).toUpperCase() + s.slice(1);

/** The dish rows as dishes, categories or stations: summed, biggest first, with each one's share of the net. */
export function groupSales(items: SalesItem[], view: SalesView): SalesRow[] {
  const map = new Map<string, SalesRow>();
  for (const i of items) {
    const key = view === 'dish' ? `${i.menu_item_id ?? i.name}|${i.station}` : view === 'category' ? i.category : i.station;
    const name = view === 'dish' ? i.name : view === 'category' ? i.category : stationLabel(i.station);
    const row = map.get(key) ?? { key, name, sub: view === 'dish' ? `${i.category} · ${stationLabel(i.station)}` : null, quantity: 0, gross_minor: 0, price_rule_minor: 0, options_minor: 0, net_minor: 0, day_price_qty: 0, share_pct: 0 };
    row.quantity += i.quantity; row.gross_minor += i.gross_minor; row.price_rule_minor += i.price_rule_minor;
    row.options_minor += i.options_minor; row.net_minor += i.net_minor; row.day_price_qty += i.day_price_qty;
    map.set(key, row);
  }
  const rows = [...map.values()].sort((a, b) => b.net_minor - a.net_minor || a.name.localeCompare(b.name));
  const total = rows.reduce((n, r) => n + r.net_minor, 0);
  for (const r of rows) r.share_pct = total > 0 ? Math.round((r.net_minor / total) * 1000) / 10 : 0;
  return rows;
}

// ------------------------------------------------------------------------------------------------ exceptions

export const KIND_LABEL: Record<ExceptionKind, string> = {
  refund: 'Refund', line_void: 'Voided item', order_cancel: 'Cancelled order', payment_void: 'Voided payment', discount: 'Discount',
};
export const KIND_ORDER: ExceptionKind[] = ['refund', 'line_void', 'order_cancel', 'payment_void', 'discount'];

export const ADJUSTMENT_LABEL: Record<string, string> = {
  discount_percent: 'Percent off', discount_amount: 'Amount off', comp: 'On the house', loyalty_reward: 'Loyalty reward', code: 'Code',
};

/** "Table 7", "Pickup #047", "Delivery #047" or an empty dash. */
export function placeLabel(r: Pick<ExceptionRow, 'channel' | 'table_number' | 'order_code'>): string {
  if (r.channel === 'delivery') return r.order_code ? `Delivery #${r.order_code.split(',')[0].trim()}` : 'Delivery';
  if (r.channel === 'pickup') return r.order_code ? `Pickup #${r.order_code.split(',')[0].trim()}` : 'Pickup';
  return r.table_number !== null && r.table_number !== undefined ? `Table ${r.table_number}` : '–';
}

/** A discount in words: "10% off", "2.00 KM off", "On the house". */
export function discountText(r: Pick<ExceptionRow, 'adjustment' | 'value' | 'amount_minor'>, currency: string): string {
  if (r.adjustment === 'discount_percent') return `${(Number(r.value ?? 0) / 100).toLocaleString('en', { maximumFractionDigits: 2 })}% off`;
  if (r.adjustment === 'comp') return 'On the house';
  return `${ADJUSTMENT_LABEL[r.adjustment ?? ''] ?? 'Discount'} ${money(r.amount_minor, currency)}`;
}

export const METHOD_LABEL: Record<string, string> = {
  cash: 'Cash', pos_terminal: 'Card terminal', card_online: 'Card online', bank_transfer: 'Bank transfer', voucher: 'Voucher', on_account: 'On account',
};
export const methodLabel = (m: string): string => METHOD_LABEL[m] ?? m;

export const BUCKET_LABEL: Record<TablesReport['buckets'][number]['label'], string> = {
  under_30: 'Under 30 min', '30_60': '30 to 60 min', '60_90': '1 to 1½ h', '90_120': '1½ to 2 h', over_120: 'Over 2 h',
};

export const errorText = (e: unknown): string => {
  const m = (e as { message?: string } | null)?.message ?? 'Something went wrong';
  if (/Only a manager/.test(m)) return 'Only a manager of this restaurant can read these reports.';
  if (/Sign in/.test(m)) return 'Sign in again to read the reports.';
  return m;
};

/** The weekday (1-7, Monday first) of a "YYYY-MM-DD" date. */
export const isoWeekday = (iso: string): number => ((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

// ------------------------------------------------------------------------------------------------ times

const CLOCK = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Sarajevo' });
/** "20:14" on the restaurant's clock, whatever zone the device is in. */
export const clockOf = (iso: string | null | undefined): string => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? CLOCK.format(d) : '–';
};

/** "Fri 4 Dec" for a "YYYY-MM-DD" trading day. */
export const dayText = (iso: string): string =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
