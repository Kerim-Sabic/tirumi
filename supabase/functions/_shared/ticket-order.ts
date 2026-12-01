/**
 * The order a network printer prints, from the row the cloudprnt function reads (public.orders with its table, its lines and, for a
 * take-away order, its pickup_orders row), without the database, so that it is unit-tested
 * (src/features/print-safety/ticket-order.test.ts).
 *
 * A take-away order sits on the restaurant's hidden take-away table (table number 0 or below, tables.is_takeaway). Its ticket says
 * PICKUP, the time and the guest's name instead of a table (ticket-layout.ts): never "TABLE 0". The details are the guest's pickup row
 * (20261223000100_pickup.sql); an order on the take-away table whose row cannot be read still prints PICKUP, with no name or time.
 */
import type { TicketOrder } from './ticket-layout.ts';
import { ticketClock } from './ticket-layout.ts';

const rec = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** PostgREST embeds a one-to-one row as an object, or as a one-element list: either way, the row. */
const firstRow = (value: unknown): Record<string, unknown> => (Array.isArray(value) ? rec(value[0]) : rec(value));

/** The columns the cloudprnt function asks for (kept next to the mapper that reads them). */
export const TICKET_ORDER_SELECT =
  'id, order_code, created_at, released_to_kitchen_at, guest_name, notes, payment_method, payment_status, total, tip_amount, '
  + 'table_sessions(assigned_waiter_id, tables(table_number, is_takeaway, sections(name))), '
  + 'pickup_orders(guest_name, pickup_at, asap), '
  + 'external_orders(channel, display_code, guest_name, pickup_eta), '
  + 'order_items(*, menu_items(name, allergens))';

/** A table number of 0 or below is the take-away table's. */
export const isTakeawayTable = (tableNumber: unknown): boolean => {
  const n = Number(tableNumber);
  return tableNumber !== null && tableNumber !== undefined && Number.isFinite(n) && n <= 0;
};

export function ticketOrderFromRow(data: unknown, waiterName: string | null): TicketOrder {
  const order = rec(data);
  const session = rec(order.table_sessions);
  const table = rec(session.tables);
  const section = rec(table.sections);

  const items = (Array.isArray(order.order_items) ? order.order_items : []).map(rec).map((item) => {
    const menu = rec(item.menu_items);
    return {
      id: typeof item.id === 'string' ? item.id : null,
      quantity: Number(item.quantity ?? 1),
      menu_item_name: String(menu.name ?? 'Item'),
      notes: typeof item.notes === 'string' ? item.notes : null,
      station: typeof item.station === 'string' ? item.station : 'kitchen',
      allergens: Array.isArray(menu.allergens) ? (menu.allergens as string[]) : null,
      components: Array.isArray(item.components) ? (item.components as TicketOrder['items'][number]['components']) : null,
      modifiers: Array.isArray(item.modifiers) ? (item.modifiers as TicketOrder['items'][number]['modifiers']) : null,
      unit_price: item.unit_price == null ? null : Number(item.unit_price),
    };
  });

  const row = firstRow(order.pickup_orders);
  // A delivery order (Wolt, Glovo, Korpa, phone): its channel, code, name and time, never PICKUP or "TABLE 0".
  const ext = firstRow(order.external_orders);
  const delivery: TicketOrder['delivery'] = typeof ext.channel !== 'string' ? null : {
    channel: ext.channel,
    code: typeof ext.display_code === 'string' && ext.display_code.trim() ? ext.display_code.trim() : null,
    name: typeof ext.guest_name === 'string' && ext.guest_name.trim() ? ext.guest_name.trim() : null,
    time: typeof ext.pickup_eta === 'string' ? ticketClock(ext.pickup_eta) : '',
  };
  const isPickup = !delivery && (typeof row.pickup_at === 'string' || table.is_takeaway === true || isTakeawayTable(table.table_number));
  const pickup: TicketOrder['pickup'] = !isPickup ? null : {
    name: typeof row.guest_name === 'string' && row.guest_name.trim() ? row.guest_name.trim() : null,
    time: typeof row.pickup_at === 'string' ? ticketClock(row.pickup_at) : '',
    asap: row.asap === true,
  };

  return {
    id: String(order.id),
    order_code: typeof order.order_code === 'string' ? order.order_code : null,
    table_number: Number(table.table_number ?? 0) || '?',
    created_at: String(order.created_at),
    released_to_kitchen_at: typeof order.released_to_kitchen_at === 'string' ? order.released_to_kitchen_at : null,
    guest_name: typeof order.guest_name === 'string' ? order.guest_name : null,
    section_name: typeof section.name === 'string' ? section.name : null,
    waiter_name: waiterName,
    notes: typeof order.notes === 'string' ? order.notes : null,
    payment_method: typeof order.payment_method === 'string' ? order.payment_method : null,
    payment_status: typeof order.payment_status === 'string' ? order.payment_status : null,
    total: order.total == null ? null : Number(order.total),
    tip_amount: order.tip_amount == null ? null : Number(order.tip_amount),
    pickup,
    delivery,
    items,
  };
}
