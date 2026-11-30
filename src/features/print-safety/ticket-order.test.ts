/**
 * @vitest-environment node
 *
 * The order a network printer prints, from the row cloudprnt reads (supabase/functions/_shared/ticket-order.ts): a take-away order says
 * PICKUP with its time and the guest's name, and nothing prints "TABLE 0".
 */
import { describe, expect, it } from 'vitest';
import { isTakeawayTable, ticketOrderFromRow, TICKET_ORDER_SELECT } from '../../../supabase/functions/_shared/ticket-order.ts';
import { buildTicket, ticketToText } from '../../../supabase/functions/_shared/ticket-layout.ts';

const line = { quantity: 2, notes: null, station: 'kitchen', menu_items: { name: 'House Burger', allergens: ['gluten'] }, unit_price: 18.5 };

const tableRow = {
  id: 'o-table', order_code: '046', created_at: '2026-12-04T11:10:00Z', released_to_kitchen_at: '2026-12-04T11:10:05Z', guest_name: 'Amina',
  notes: null, payment_method: 'cash', payment_status: 'unpaid', total: 37, tip_amount: 0,
  table_sessions: { assigned_waiter_id: 'w-1', tables: { table_number: 7, is_takeaway: false, sections: { name: 'Terasa' } } },
  pickup_orders: null, order_items: [line],
};

const pickupRow = {
  ...tableRow, id: 'o-pickup', order_code: '047', guest_name: 'Amra',
  table_sessions: { assigned_waiter_id: null, tables: { table_number: 0, is_takeaway: true, sections: null } },
  // 12:30 on the restaurant's clock (UTC+1 in December).
  pickup_orders: { guest_name: 'Amra', pickup_at: '2026-12-04T11:30:00Z', asap: false },
};

const text = (row: unknown, options = {}) => ticketToText(buildTicket(ticketOrderFromRow(row, null), { station: 'kitchen', paperWidth: 80, ...options }));

describe('what cloudprnt asks for', () => {
  it('reads the pickup row and the take-away flag with the order, so a take-away ticket knows what it is', () => {
    expect(TICKET_ORDER_SELECT).toContain('pickup_orders(guest_name, pickup_at, asap)');
    expect(TICKET_ORDER_SELECT).toContain('is_takeaway');
  });
});

describe('a table order', () => {
  it('prints its table, not PICKUP, exactly as before', () => {
    const order = ticketOrderFromRow(tableRow, 'Marko');
    expect(order).toMatchObject({ table_number: 7, pickup: null, section_name: 'Terasa', waiter_name: 'Marko', guest_name: 'Amina' });
    const out = text(tableRow);
    expect(out).toContain('TABLE 7');
    expect(out).not.toContain('PICKUP');
  });
});

describe('a pickup order', () => {
  it('prints PICKUP, the collection time on the restaurant\'s clock and the guest\'s name, instead of a table', () => {
    const out = text(pickupRow);
    expect(out).toContain('PICKUP 12:30 Amra');
    expect(out).toContain('#047');
    expect(out).not.toMatch(/TABLE/);
  });

  it('says ASAP for an as-soon-as-possible order', () => {
    const asap = { ...pickupRow, pickup_orders: { guest_name: 'Amra', pickup_at: '2026-12-04T11:45:00Z', asap: true } };
    expect(ticketOrderFromRow(asap, null).pickup).toEqual({ name: 'Amra', time: '12:45', asap: true });
    expect(text(asap)).toContain('PICKUP ASAP 12:45 Amra');
  });

  it('reads the pickup row whether PostgREST embeds it as an object or as a one-element list', () => {
    const listed = { ...pickupRow, pickup_orders: [pickupRow.pickup_orders] };
    expect(ticketOrderFromRow(listed, null).pickup).toEqual(ticketOrderFromRow(pickupRow, null).pickup);
  });

  it('a name the retention job has cleared leaves the time; no name and no time is still PICKUP, never TABLE 0', () => {
    const noName = { ...pickupRow, guest_name: null, pickup_orders: { guest_name: null, pickup_at: '2026-12-04T11:30:00Z', asap: false } };
    expect(text(noName)).toContain('PICKUP 12:30');
    expect(text(noName)).not.toMatch(/TABLE|Amra/);
    const noRow = { ...pickupRow, pickup_orders: null };
    expect(ticketOrderFromRow(noRow, null).pickup).toEqual({ name: null, time: '', asap: false });
    const out = text(noRow);
    expect(out).toContain('PICKUP');
    expect(out).not.toMatch(/TABLE/);
  });

  it('an order on a table number of 0 or less is a take-away order even when nothing else says so', () => {
    const bare = { ...pickupRow, pickup_orders: null, table_sessions: { tables: { table_number: -1 } } };
    expect(ticketOrderFromRow(bare, null).pickup).not.toBeNull();
    expect(text(bare)).not.toMatch(/TABLE/);
    expect(isTakeawayTable(0)).toBe(true);
    expect(isTakeawayTable(-3)).toBe(true);
    expect(isTakeawayTable(1)).toBe(false);
    expect(isTakeawayTable(null)).toBe(false);
    expect(isTakeawayTable(undefined)).toBe(false);
  });

  it('keeps its lines, notes and the bar\'s part exactly as a table order\'s', () => {
    const out = text({ ...pickupRow, order_items: [line, { ...line, station: 'bar', quantity: 1, menu_items: { name: 'Espresso', allergens: null } }] });
    expect(out).toContain('2 x House Burger');
    expect(out).toContain('ALLERGENS: GLUTEN');
    expect(out).not.toContain('Espresso'); // a kitchen ticket
    expect(text({ ...pickupRow, order_items: [line, { ...line, station: 'bar', quantity: 1, menu_items: { name: 'Espresso', allergens: null } }] }, { station: 'bar' }))
      .toMatch(/PICKUP 12:30 Amra[\s\S]*1 x Espresso/);
  });
});

describe('the shared layout, whatever it is given', () => {
  it('never prints TABLE 0 or TABLE -1: a table number of 0 or less is PICKUP even without details', () => {
    for (const table_number of [0, -1, -4]) {
      const order = { ...ticketOrderFromRow(tableRow, null), table_number, pickup: null };
      const out = ticketToText(buildTicket(order, { station: 'kitchen' }));
      expect(out, String(table_number)).toContain('PICKUP');
      expect(out, String(table_number)).not.toMatch(/TABLE/);
    }
  });

  it('still prints TABLE for a real table, and TABLE ? for a table it could not read', () => {
    expect(ticketToText(buildTicket({ ...ticketOrderFromRow(tableRow, null), table_number: 12 }, { station: 'kitchen' }))).toContain('TABLE 12');
    expect(ticketToText(buildTicket({ ...ticketOrderFromRow(tableRow, null), table_number: '?' }, { station: 'kitchen' }))).toContain('TABLE ?');
  });
});
