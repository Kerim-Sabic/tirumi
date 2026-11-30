/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import { buildBatchTicket } from '../../../supabase/functions/_shared/print-batch.ts';
import { buildTicket, ticketToText, type TicketOrder } from '../../../supabase/functions/_shared/ticket-layout.ts';

const order = (n: number, table: number, name: string, over: Partial<TicketOrder> = {}): TicketOrder => ({
  id: `00000000-0000-4000-8000-00000000000${n}`, order_code: `0${40 + n}`, table_number: table,
  created_at: '2026-12-01T12:00:00Z', released_to_kitchen_at: '2026-12-01T12:00:05Z', section_name: 'Terasa', waiter_name: 'Marko', guest_name: null,
  notes: null, payment_method: 'cash', payment_status: 'unpaid', total: 10,
  items: [{ quantity: 1, menu_item_name: name, notes: null, station: 'kitchen', allergens: null }], ...over,
});
const options = { paperWidth: 80, header: 'Zelena Bašta', footer: 'Hvala', showPrices: false, station: 'kitchen' as const, now: new Date('2026-12-01T12:10:00Z') };
const text = (lines: ReturnType<typeof buildBatchTicket>) => ticketToText(lines);

describe('one ticket for the orders of a batching window', () => {
  it('has the header once, the footer once, and one station band with the count', () => {
    const lines = buildBatchTicket([
      { order: order(1, 7, 'House Burger'), reprintOf: null },
      { order: order(2, 5, 'Pizza'), reprintOf: null },
      { order: order(3, 9, 'Soup'), reprintOf: null },
    ], options);
    const out = text(lines);
    expect(out.match(/Zelena Bašta/g)).toHaveLength(1);
    expect(out.match(/Hvala/g)).toHaveLength(1);
    expect(out.match(/KITCHEN ORDER/g)).toHaveLength(1);
    expect(out).toContain('3 ORDERS TOGETHER');
    expect(out).toContain('ORDER 2 OF 3');
    expect(out).toContain('ORDER 3 OF 3');
    expect(lines.filter((l) => l.kind === 'header')).toHaveLength(1);
  });

  it('keeps every order\'s own table, code and lines: two tables never share a line, and the oldest order is first', () => {
    const out = text(buildBatchTicket([
      { order: order(1, 7, 'House Burger'), reprintOf: null },
      { order: order(2, 5, 'Pizza'), reprintOf: null },
    ], options));
    expect(out.indexOf('TABLE 7')).toBeGreaterThan(-1);
    expect(out.indexOf('TABLE 5')).toBeGreaterThan(out.indexOf('TABLE 7'));
    expect(out.indexOf('House Burger')).toBeLessThan(out.indexOf('TABLE 5'));
    expect(out.indexOf('Pizza')).toBeGreaterThan(out.indexOf('TABLE 5'));
    expect(out).toContain('#041');
    expect(out).toContain('#042');
  });

  it('an order that is a reprint keeps its own REPRINT band, and the others do not get one', () => {
    const out = text(buildBatchTicket([
      { order: order(1, 7, 'House Burger'), reprintOf: null },
      { order: order(2, 5, 'Pizza'), reprintOf: '2026-12-01T11:50:00Z' },
    ], options));
    expect(out.match(/\*\*\* REPRINT \*\*\*/g)).toHaveLength(1);
    expect(out.indexOf('REPRINT')).toBeGreaterThan(out.indexOf('TABLE 7'));
  });

  it('one order is exactly the ordinary ticket plus the count band, and nothing for no orders', () => {
    const single = buildBatchTicket([{ order: order(1, 7, 'House Burger'), reprintOf: null }], options);
    const plain = buildTicket(order(1, 7, 'House Burger'), { ...options, reprintOf: null });
    expect(single.filter((l) => !/ORDERS TOGETHER/.test(l.text))).toEqual(plain);
    expect(buildBatchTicket([], options)).toEqual([]);
  });

  it('fits the paper: no line is wider than the paper, on 58 mm too', () => {
    const lines = buildBatchTicket([
      { order: order(1, 7, 'House Burger'), reprintOf: null },
      { order: order(2, 5, 'Pizza'), reprintOf: null },
    ], { ...options, paperWidth: 58 });
    for (const l of lines.filter((x) => (x.size ?? 1) === 1)) expect(l.text.length, l.text).toBeLessThanOrEqual(32);
  });
});
