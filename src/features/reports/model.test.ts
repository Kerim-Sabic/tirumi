/**
 * @vitest-environment node
 *
 * The pure helpers of the report screens: periods, the busy-hours grid, the sales grouping, and the words.
 */
import { describe, expect, it } from 'vitest';
import {
  addDays, clockOf, signedMoney, dayText, daysBetween, discountText, groupSales, heatGrid, heatLevel, isoWeekday, minutesText, money, periodProblem, periodRange, placeLabel,
  TRADING_HOURS, type HeatCell, type SalesItem,
} from './model';

describe('periods', () => {
  it('counts trading days back from today', () => {
    expect(periodRange('today', '2026-12-09')).toEqual({ from: '2026-12-09', to: '2026-12-09' });
    expect(periodRange('yesterday', '2026-12-09')).toEqual({ from: '2026-12-08', to: '2026-12-08' });
    expect(periodRange('7', '2026-12-09')).toEqual({ from: '2026-12-03', to: '2026-12-09' });
    expect(periodRange('30', '2026-12-09')).toEqual({ from: '2026-11-10', to: '2026-12-09' });
    expect(periodRange('month', '2026-12-09')).toEqual({ from: '2026-12-01', to: '2026-12-09' });
  });

  it('knows last month across a year and in a short month', () => {
    expect(periodRange('last-month', '2027-01-15')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodRange('last-month', '2027-03-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(periodRange('last-month', '2028-03-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it('uses the dates typed for a custom period', () => {
    expect(periodRange('custom', '2026-12-09', { from: '2026-11-01', to: '2026-11-15' })).toEqual({ from: '2026-11-01', to: '2026-11-15' });
  });

  it('adds days over month ends and daylight-saving changes', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30');
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
  });

  it('says what is wrong with a custom period, as the database does', () => {
    expect(periodProblem('2026-12-01', '2026-12-07')).toBeNull();
    expect(periodProblem('', '2026-12-07')).toMatch(/both dates/);
    expect(periodProblem('2026-12-08', '2026-12-07')).toMatch(/before the start/);
    expect(periodProblem('2025-12-31', '2026-12-31')).toBeNull(); // 366 days
    expect(periodProblem('2025-12-30', '2026-12-31')).toMatch(/a year/);
  });

  it('finds the ISO weekday', () => {
    expect(isoWeekday('2026-12-07')).toBe(1);
    expect(isoWeekday('2026-12-13')).toBe(7);
  });
});

describe('the busy-hours grid', () => {
  const cell = (weekday: number, hour: number, orders: number, revenue_minor = orders * 1000): HeatCell => ({ weekday, hour, orders, revenue_minor });
  const days = { '1': 4, '2': 4, '3': 4, '4': 4, '5': 4, '6': 4, '7': 4 };

  it('shows only the hours that had orders, in trading order, so 01:00 comes after 23:00', () => {
    const g = heatGrid({ cells: [cell(5, 12, 8), cell(5, 23, 4), cell(6, 1, 2)], days_per_weekday: days }, 'orders');
    expect(g.hours[0]).toBe(12);
    expect(g.hours.at(-1)).toBe(1);
    expect(g.hours).toEqual([...Array.from({ length: 12 }, (_, i) => i + 12), 0, 1]);
    expect(g.hours.indexOf(1)).toBeGreaterThan(g.hours.indexOf(23));
  });

  it('compares a weekday with the same weekday: it divides by how many of them the window holds', () => {
    const g = heatGrid({ cells: [cell(5, 12, 8), cell(1, 12, 4)], days_per_weekday: { ...days, '5': 4, '1': 2 } }, 'orders');
    const row = g.hours.indexOf(12);
    expect(g.avg[row][4]).toBe(2); // Friday: 8 orders over 4 Fridays
    expect(g.avg[row][0]).toBe(2); // Monday: 4 orders over 2 Mondays
    expect(g.total[row][4]).toBe(8);
    expect(g.peak).toMatchObject({ weekday: 1, hour: 12 }); // ties go to the first found, Friday does not beat Monday
  });

  it('measures revenue when asked, and names the busiest square', () => {
    const g = heatGrid({ cells: [cell(6, 20, 10, 80000), cell(6, 21, 5, 120000)], days_per_weekday: days }, 'revenue');
    expect(g.peak).toMatchObject({ weekday: 6, hour: 21, avg: 30000 });
    expect(g.max).toBe(30000);
  });

  it('is empty without sales, and never divides by zero for a missing weekday count', () => {
    expect(heatGrid({ cells: [], days_per_weekday: days }, 'orders')).toMatchObject({ hours: [], peak: null, max: 0 });
    const g = heatGrid({ cells: [cell(2, 10, 3)], days_per_weekday: {} }, 'orders');
    expect(g.avg[g.hours.indexOf(10)][1]).toBe(3);
  });

  it('gives the colour step: none, then four steps by share of the busiest', () => {
    expect(heatLevel(0, 10)).toBe(0);
    expect(heatLevel(5, 0)).toBe(0);
    expect(heatLevel(2, 10)).toBe(1);
    expect(heatLevel(5, 10)).toBe(2);
    expect(heatLevel(7, 10)).toBe(3);
    expect(heatLevel(10, 10)).toBe(4);
  });

  it('lists the 24 hours once', () => {
    expect(new Set(TRADING_HOURS).size).toBe(24);
  });
});

describe('sales by dish, category and station', () => {
  const item = (over: Partial<SalesItem>): SalesItem => ({
    menu_item_id: 'a', name: 'Cappuccino', name_bs: null, category: 'Coffee', station: 'bar', quantity: 1, gross_minor: 300, price_rule_minor: 0, options_minor: 0,
    net_minor: 300, day_price_qty: 0, deleted: false, ...over,
  });
  const items = [
    item({ menu_item_id: 'a', name: 'Cappuccino', quantity: 10, gross_minor: 3000, net_minor: 3000 }),
    item({ menu_item_id: 'b', name: 'Burger', category: 'Mains', station: 'kitchen', quantity: 4, gross_minor: 5600, price_rule_minor: 400, options_minor: 300, net_minor: 5500, day_price_qty: 2 }),
    item({ menu_item_id: 'c', name: 'Latte', quantity: 5, gross_minor: 1750, net_minor: 1750 }),
  ];

  it('lists dishes biggest first with their share', () => {
    const rows = groupSales(items, 'dish');
    expect(rows.map((r) => r.name)).toEqual(['Burger', 'Cappuccino', 'Latte']);
    expect(rows[0]).toMatchObject({ quantity: 4, net_minor: 5500, day_price_qty: 2, sub: 'Mains · Kitchen' });
    expect(rows.reduce((n, r) => n + r.share_pct, 0)).toBeCloseTo(100, 0);
  });

  it('sums by category and by station', () => {
    const cats = groupSales(items, 'category');
    expect(cats.map((r) => [r.name, r.quantity, r.net_minor])).toEqual([['Mains', 4, 5500], ['Coffee', 15, 4750]]);
    const st = groupSales(items, 'station');
    expect(st.map((r) => [r.name, r.net_minor])).toEqual([['Kitchen', 5500], ['Bar', 4750]]);
  });

  it('keeps what the price was made of through the grouping', () => {
    const [row] = groupSales(items, 'category');
    expect(row).toMatchObject({ gross_minor: 5600, price_rule_minor: 400, options_minor: 300 });
    expect(row.gross_minor - row.price_rule_minor + row.options_minor).toBe(5600 - 400 + 300);
  });

  it('keeps the same dish at two stations as two rows, and does not share by zero', () => {
    const two = groupSales([item({ station: 'bar' }), item({ station: 'kitchen' })], 'dish');
    expect(two).toHaveLength(2);
    expect(groupSales([item({ net_minor: 0, gross_minor: 0 })], 'dish')[0].share_pct).toBe(0);
  });
});

describe('words', () => {
  it('writes money with the currency, minutes as hours, and places', () => {
    expect(money(123456, 'BAM')).toBe('1234.56 KM');
    expect(money(null)).toBe('–');
    expect(signedMoney(-6000)).toBe('−60.00 KM');
    expect(signedMoney(377)).toBe('+3.77 KM');
    expect(signedMoney(0)).toBe('0.00 KM');
    expect(signedMoney(-0)).toBe('0.00 KM');
    expect(signedMoney(null)).toBe('0.00 KM');
    expect(minutesText(40)).toBe('40 min');
    expect(minutesText(85)).toBe('1 h 25 min');
    expect(minutesText(null)).toBe('–');
    expect(placeLabel({ channel: 'table', table_number: 7, order_code: '047' })).toBe('Table 7');
    expect(placeLabel({ channel: 'pickup', table_number: 0, order_code: '047, 048' })).toBe('Pickup #047');
    expect(placeLabel({ channel: 'delivery', table_number: 0, order_code: '051, 052' })).toBe('Delivery #051');
    expect(placeLabel({ channel: 'delivery', table_number: 0, order_code: null })).toBe('Delivery');
    expect(placeLabel({ channel: null, table_number: null, order_code: null })).toBe('–');
  });

  it('puts a discount in words', () => {
    expect(discountText({ adjustment: 'discount_percent', value: 1000, amount_minor: 250 }, 'BAM')).toBe('10% off');
    expect(discountText({ adjustment: 'discount_percent', value: 1250, amount_minor: 250 }, 'BAM')).toBe('12.5% off');
    expect(discountText({ adjustment: 'comp', value: null, amount_minor: 800 }, 'BAM')).toBe('On the house');
    expect(discountText({ adjustment: 'discount_amount', value: 200, amount_minor: 200 }, 'BAM')).toBe('Amount off 2.00 KM');
  });

  it('shows times on the restaurant\'s clock', () => {
    expect(clockOf('2026-12-04T11:15:00Z')).toBe('12:15');
    expect(clockOf(null)).toBe('–');
    expect(dayText('2026-12-04')).toBe('Fri 4 Dec');
  });
});
