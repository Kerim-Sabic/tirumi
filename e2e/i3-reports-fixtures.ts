import type { Page, Route } from '@playwright/test';

/**
 * Detailed reports (supabase/migrations/20261225000100_reports.sql) for the e2e suite: what each report function
 * answers, as src/features/reports/model.ts reads it, and a stand-in that serves it and records every call. The real
 * arithmetic is tested against Postgres (supabase/tests/i3-reports.test.ts); this lets the screens be driven.
 */

export interface ReportCall { fn: string; body: Record<string, unknown> }

export interface ReportsServer {
  calls: ReportCall[];
  /** An error message to answer every report with, as the database does for someone who is not a manager. */
  refuse: string | null;
  jurisdiction: string;
}

export const reportsServer = (over: Partial<ReportsServer> = {}): ReportsServer => ({ calls: [], refuse: null, jurisdiction: 'ba-fbih', ...over });

const cell = (weekday: number, hour: number, orders: number, revenue_minor: number) => ({ weekday, hour, orders, revenue_minor });

export const HEAT = {
  from: '2026-11-02', to: '2026-11-29', weeks: 4, currency: 'BAM', measure: 'net_sales_excl_tips_and_refunds',
  days_per_weekday: { '1': 4, '2': 4, '3': 4, '4': 4, '5': 4, '6': 4, '7': 4 },
  cells: [
    cell(1, 12, 8, 24000), cell(1, 13, 12, 38000), cell(2, 12, 6, 15000), cell(3, 13, 9, 27000),
    cell(5, 12, 20, 61000), cell(5, 19, 28, 104000), cell(5, 20, 36, 152000), cell(5, 21, 24, 98000),
    cell(6, 12, 18, 52000), cell(6, 20, 40, 171000), cell(6, 21, 32, 140000), cell(6, 1, 6, 21000), cell(7, 13, 14, 47000),
  ],
};

const item = (over: Record<string, unknown>) => ({
  menu_item_id: String(over.name), name_bs: null, deleted: false, price_rule_minor: 0, options_minor: 0, day_price_qty: 0, ...over,
});

export const SALES = {
  from: '2026-11-30', to: '2026-12-06', currency: 'BAM',
  items: [
    item({ name: 'Garden Burger', category: 'Mains', station: 'kitchen', quantity: 42, gross_minor: 75600, price_rule_minor: 4200, options_minor: 3150, net_minor: 74550, day_price_qty: 14 }),
    item({ name: 'Cappuccino', category: 'Coffee', station: 'bar', quantity: 120, gross_minor: 36000, net_minor: 36000 }),
    item({ name: 'Caesar Salad', category: 'Starters', station: 'kitchen', quantity: 18, gross_minor: 23400, price_rule_minor: 1800, net_minor: 21600 }),
    item({ name: 'House Lemonade', category: 'Drinks', station: 'bar', quantity: 31, gross_minor: 12400, options_minor: 620, net_minor: 13020 }),
  ],
  options: [
    { name: 'Large', group: 'Size', quantity: 25, revenue_minor: 3750 },
    { name: 'Oat milk', group: 'Milk', quantity: 38, revenue_minor: 1900 },
    { name: 'No onion', group: 'Extras', quantity: 9, revenue_minor: 0 },
  ],
  totals: {
    quantity: 211, orders: 96, gross_minor: 147400, price_rule_minor: 6000, options_minor: 3770, net_minor: 145170,
    discounts_minor: 4500, net_after_discounts_minor: 140670, voided_quantity: 3,
  },
};

export const EXCEPTIONS = {
  from: '2026-11-30', to: '2026-12-06', currency: 'BAM', total_rows: 5, truncated: false,
  rows: [
    { at: '2026-12-05T20:10:00Z', day: '2026-12-05', kind: 'refund', amount_minor: 1800, quantity: null, reason: 'Burger came cold', by: 'Amra', approved_by: null, channel: 'table', table_number: 7, order_code: '047', item: null, method: 'cash', adjustment: null, value: null, voided: false },
    { at: '2026-12-05T19:40:00Z', day: '2026-12-05', kind: 'discount', amount_minor: 1500, quantity: null, reason: 'Regular guest, birthday', by: 'Amra', approved_by: 'Selma (owner)', channel: 'table', table_number: 12, order_code: '044', item: null, method: null, adjustment: 'discount_percent', value: 1000, voided: false },
    { at: '2026-12-04T18:05:00Z', day: '2026-12-04', kind: 'line_void', amount_minor: 600, quantity: 2, reason: 'Wrong dish sent', by: 'Emir', approved_by: null, channel: 'pickup', table_number: 0, order_code: '051', item: 'Cappuccino', method: null, adjustment: null, value: null, voided: false },
    { at: '2026-12-03T17:30:00Z', day: '2026-12-03', kind: 'order_cancel', amount_minor: 2400, quantity: null, reason: null, by: 'Emir', approved_by: null, channel: 'table', table_number: 3, order_code: '039', item: null, method: null, adjustment: null, value: null, voided: false },
    { at: '2026-12-02T16:00:00Z', day: '2026-12-02', kind: 'discount', amount_minor: 3000, quantity: null, reason: 'Entered by mistake', by: 'Emir', approved_by: null, channel: 'table', table_number: 5, order_code: '031', item: null, method: null, adjustment: 'comp', value: null, voided: true },
  ],
  by_kind: [
    { kind: 'discount', count: 1, amount_minor: 1500 }, { kind: 'line_void', count: 1, amount_minor: 600 },
    { kind: 'order_cancel', count: 1, amount_minor: 2400 }, { kind: 'refund', count: 1, amount_minor: 1800 },
  ],
  by_person: [
    { by: 'Emir', count: 2, amount_minor: 3000, by_kind: { line_void: 600, order_cancel: 2400 } },
    { by: 'Amra', count: 2, amount_minor: 3300, by_kind: { refund: 1800, discount: 1500 } },
  ],
};

export const TIPS = {
  from: '2026-11-30', to: '2026-12-06', currency: 'BAM', jurisdiction: 'ba-fbih', card_tips_allowed: false,
  totals: { tips_minor: 6200, cash_minor: 6200, payments: 14, avg_tip_pct: 6.4, payments_in_period: 61 },
  by_method: [{ method: 'cash', tips_minor: 6200, payments: 14 }],
  by_waiter: [
    { waiter: 'Amra', tips_minor: 4000, payments: 9, avg_tip_minor: 444 },
    { waiter: 'Emir', tips_minor: 2200, payments: 5, avg_tip_minor: 440 },
  ],
  by_day: [
    { day: '2026-12-04', tips_minor: 2100, payments: 5 }, { day: '2026-12-05', tips_minor: 2900, payments: 6 }, { day: '2026-12-06', tips_minor: 1200, payments: 3 },
  ],
};

export const TABLES = {
  from: '2026-11-30', to: '2026-12-06', currency: 'BAM',
  summary: {
    checks: 52, turned: 47, left_open: 5, avg_minutes: 74, median_minutes: 68, p90_minutes: 121, avg_spend_minor: 3150, median_spend_minor: 2800,
    spend_minor: 163800, checks_with_guests: 40, guests: 118, spend_per_guest_minor: 1210,
  },
  buckets: [
    { label: 'under_30', checks: 4 }, { label: '30_60', checks: 14 }, { label: '60_90', checks: 17 }, { label: '90_120', checks: 8 }, { label: 'over_120', checks: 4 },
  ],
  by_table: [
    { table_number: 3, checks: 9, avg_minutes: 62, avg_spend_minor: 2700, guests: 21, spend_per_guest_minor: 1150 },
    { table_number: 7, checks: 12, avg_minutes: 88, avg_spend_minor: 4100, guests: 33, spend_per_guest_minor: 1490 },
    { table_number: 12, checks: 7, avg_minutes: 70, avg_spend_minor: 3000, guests: 17, spend_per_guest_minor: 1240 },
  ],
  by_weekday: [
    { weekday: 4, checks: 6, avg_minutes: 61, avg_spend_minor: 2600 }, { weekday: 5, checks: 14, avg_minutes: 79, avg_spend_minor: 3500 }, { weekday: 6, checks: 18, avg_minutes: 83, avg_spend_minor: 3700 },
  ],
};

export const CHANNELS = {
  from: '2026-11-30', to: '2026-12-06', currency: 'BAM',
  channels: [
    { channel: 'table', orders: 84, net_minor: 163800, items: 301, avg_order_minor: 1950, share_pct: 88.4 },
    { channel: 'pickup', orders: 22, net_minor: 21500, items: 41, avg_order_minor: 977, share_pct: 11.6 },
  ],
  by_day: [
    { day: '2026-12-04', table_minor: 41200, pickup_minor: 5200, table_orders: 20, pickup_orders: 5 },
    { day: '2026-12-05', table_minor: 66800, pickup_minor: 8100, table_orders: 33, pickup_orders: 9 },
    { day: '2026-12-06', table_minor: 55800, pickup_minor: 8200, table_orders: 31, pickup_orders: 8 },
  ],
  pickup: { asap: 15, ahead: 7, placed_for_later_day: 3, cancelled: 2, cancelled_minor: 2600 },
};

export const accountantPack = (jurisdiction = 'ba-fbih') => ({
  notice: 'Not a fiscal document.', venue_name: 'Zelena Bašta', currency: 'BAM', jurisdiction, from: '2026-11-30', to: '2026-12-06', generated_at: '2026-12-07T08:00:00Z',
  daily: [
    { day: '2026-12-04', orders: 25, checks: 18, gross_minor: 46400, discounts_minor: 0, net_sales_minor: 46400, vat_minor: 6742, payments: { cash: 30000, pos_terminal: 16400 }, refunds_minor: 0, tips_minor: 2100, cash_tips_minor: 2100, voids_minor: 600, voids_count: 1 },
    { day: '2026-12-05', orders: 42, checks: 31, gross_minor: 76900, discounts_minor: 1500, net_sales_minor: 75400, vat_minor: 10955, payments: { cash: 41000, pos_terminal: 34400 }, refunds_minor: 1800, tips_minor: 2900, cash_tips_minor: 2900, voids_minor: 0, voids_count: 0 },
  ],
  vat: [
    { day: '2026-12-04', rate_bp: 1700, gross_minor: 46400, net_minor: 39658, vat_minor: 6742 },
    { day: '2026-12-05', rate_bp: 1700, gross_minor: 76900, net_minor: 65729, vat_minor: 11171 },
  ],
  payments: [
    { at: '2026-12-04T19:15:00Z', day: '2026-12-04', kind: 'sale', method: 'cash', amount_minor: 2550, tip_minor: 150, channel: 'table', table_number: 7, orders: '047', by: 'Amra', fiscal_receipt_number: null, reason: null },
    { at: '2026-12-05T20:00:00Z', day: '2026-12-05', kind: 'refund', method: 'cash', amount_minor: 1800, tip_minor: 0, channel: 'pickup', table_number: 0, orders: '051', by: 'Emir', fiscal_receipt_number: null, reason: '=SUM(A1)' },
  ],
  payments_total: 2, payments_truncated: false,
  items: SALES.items,
  sales_totals: SALES.totals,
  exceptions: EXCEPTIONS,
});

const reply = (route: Route, body: unknown, status = 200) => route.fulfill({
  status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body),
});

/** Serves the report functions; every other call falls through to the staff stubs. */
export async function installReportStubs(page: Page, server: ReportsServer) {
  await page.route('**/rest/v1/rpc/**', async (route) => {
    const fn = route.request().url().split('/rpc/')[1]?.split('?')[0] ?? '';
    if (!fn.startsWith('reports_')) return route.fallback();
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    // The app sends a page's first request before the restaurant's header is on it, and again with it a moment later: a call counts when it names the restaurant.
    if (route.request().headers()['x-venue']) server.calls.push({ fn, body });
    if (server.refuse) return reply(route, { code: '42501', message: server.refuse, details: null, hint: null }, 403);
    switch (fn) {
      case 'reports_heat': return reply(route, { ...HEAT, weeks: Number(body._weeks ?? 4) });
      case 'reports_sales': return reply(route, { ...SALES, from: body._from, to: body._to });
      case 'reports_exceptions': return reply(route, { ...EXCEPTIONS, from: body._from, to: body._to });
      case 'reports_tips': return reply(route, { ...TIPS, from: body._from, to: body._to, jurisdiction: server.jurisdiction, card_tips_allowed: !server.jurisdiction.startsWith('ba-') });
      case 'reports_tables': return reply(route, { ...TABLES, from: body._from, to: body._to });
      case 'reports_channels': return reply(route, { ...CHANNELS, from: body._from, to: body._to });
      case 'reports_accountant': return reply(route, { ...accountantPack(server.jurisdiction), from: body._from, to: body._to });
      case 'reports_log_export': return reply(route, { logged: true });
      default: return route.fallback();
    }
  });
}
