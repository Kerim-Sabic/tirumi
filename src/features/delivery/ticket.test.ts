/**
 * @vitest-environment node
 *
 * A delivery order on the ticket (supabase/functions/_shared/ticket-order.ts and ticket-layout.ts): its channel,
 * the platform's code, the time and the name instead of PICKUP or "TABLE 0", on every print path the cloudprnt function uses.
 */
import { describe, expect, it } from 'vitest';
import { ticketOrderFromRow, TICKET_ORDER_SELECT } from '../../../supabase/functions/_shared/ticket-order.ts';
import { buildTicket, deliveryWhere, ticketToText } from '../../../supabase/functions/_shared/ticket-layout.ts';
import { toTicketOrder } from '../../lib/ticket-export';

const line = { quantity: 2, notes: null, station: 'kitchen', menu_items: { name: 'House Burger', allergens: ['gluten'] }, unit_price: 18.5 };
const base = {
  id: 'o-1', order_code: '052', created_at: '2026-12-04T11:10:00Z', released_to_kitchen_at: '2026-12-04T11:10:05Z', guest_name: 'Frank L',
  notes: null, payment_method: 'cash', payment_status: 'unpaid', total: 37, tip_amount: 0, pickup_orders: null, order_items: [line],
};
const takeawayTable = { assigned_waiter_id: null, tables: { table_number: 0, is_takeaway: true, sections: null } };

const woltRow = {
  ...base, table_sessions: takeawayTable,
  external_orders: { channel: 'wolt', display_code: '4F2A', guest_name: 'Frank L', pickup_eta: '2026-12-04T11:40:00Z' },
};

const text = (row: unknown, options = {}) => ticketToText(buildTicket(ticketOrderFromRow(row, null), { station: 'kitchen', paperWidth: 80, ...options }));

describe('what cloudprnt asks for', () => {
  it('reads the delivery row with the order', () => {
    expect(TICKET_ORDER_SELECT).toContain('external_orders(channel, display_code, guest_name, pickup_eta)');
  });
});

describe('a delivery order', () => {
  it('prints its channel, the platform code, the time on the restaurant\'s clock and the name: never PICKUP or TABLE 0', () => {
    const order = ticketOrderFromRow(woltRow, null);
    expect(order.delivery).toEqual({ channel: 'wolt', code: '4F2A', name: 'Frank L', time: '12:40' });
    expect(order.pickup).toBeNull();
    const out = text(woltRow);
    expect(out).toContain('WOLT #4F2A 12:40 Frank L');
    expect(out).not.toContain('PICKUP');
    expect(out).not.toContain('TABLE 0');
    expect(out).toContain('#052');
  });

  it('says GLOVO, KORPA and PHONE, and DELIVERY for a channel it does not know', () => {
    const where = (channel: string) => deliveryWhere({ channel, code: '9', name: null, time: '' });
    expect([where('glovo'), where('korpa'), where('phone'), where('zapp'), where('bolt')]).toEqual(['GLOVO #9', 'KORPA #9', 'PHONE #9', 'ZAPP #9', 'DELIVERY #9']);
  });

  it('keeps a plain pickup order and a table order exactly as they were', () => {
    const pickup = { ...base, table_sessions: takeawayTable, pickup_orders: { guest_name: 'Amra', pickup_at: '2026-12-04T11:30:00Z', asap: false }, external_orders: null };
    expect(text(pickup)).toContain('PICKUP 12:30 Amra');
    const table = { ...base, table_sessions: { assigned_waiter_id: null, tables: { table_number: 7, is_takeaway: false, sections: null } }, external_orders: null };
    const out = text(table);
    expect(out).toContain('TABLE 7');
    expect(out).not.toMatch(/PICKUP|WOLT|DELIVERY/);
  });

  it('an order on the take-away table with no delivery or pickup row still prints PICKUP (unchanged)', () => {
    expect(text({ ...base, table_sessions: takeawayTable, external_orders: null })).toContain('PICKUP');
  });

  it('the browser ticket (ticket-export) carries the delivery line to the same layout', () => {
    const t = toTicketOrder({
      id: 'o-1', status: 'pending', order_code: '052', created_at: '2026-12-04T11:10:00Z', total: 37, notes: null, table_number: 0, guest_name: 'Frank L', section_name: null,
      delivery: { channel: 'glovo', code: '77', name: 'Ana', time: '13:05' },
      items: [{ quantity: 1, notes: null, menu_item_name: 'Burger' }],
    });
    expect(t.delivery).toEqual({ channel: 'glovo', code: '77', name: 'Ana', time: '13:05' });
    expect(ticketToText(buildTicket(t, { station: 'kitchen', paperWidth: 80 }))).toContain('GLOVO #77 13:05 Ana');
  });
});
