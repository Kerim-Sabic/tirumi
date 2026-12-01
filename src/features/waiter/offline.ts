/**
 * The waiter phone through an internet drop (docs/offline.md):
 *
 *  - A free table opened while offline has no check yet: the pad runs on `new-<table id>` and its
 *    first round is kept as one intent that opens the table and sends the round (the server's
 *    staff_open_check returns the check already open if a guest or a colleague opened it meanwhile).
 *  - "Another round" while offline is built from the table's check as this phone last saw it.
 */
import type { OrderLineInput } from '@/contracts/order';
import type { Round, RoundLine, RoundUnavailable, WaiterCheck } from './api';
import type { PadItem } from './model';

const NEW_CHECK = 'new-';

/** The pad's address for a table opened on this phone while offline. */
export const pendingCheckId = (tableId: string) => `${NEW_CHECK}${tableId}`;

/** The table of a check id the pad got for a table opened offline, or null for a real check. */
export const pendingTableOf = (checkId: string): string | null => (checkId.startsWith(NEW_CHECK) ? checkId.slice(NEW_CHECK.length) || null : null);

/** What the list of waiting actions and the table page show of a round: names and how many. */
export interface RoundDisplayLine extends Record<string, unknown> { name: string; quantity: number; total_minor: number }

/**
 * The table's last round as this phone last saw it, the way another_round() answers it: only the
 * drinks when the round had any, else all of it; units already voided are left out; a dish the
 * kept menu says cannot be ordered now is reported, not dropped; a combo needs its parts chosen
 * again, so it is reported too.
 */
export function roundFromCheck(check: Pick<WaiterCheck, 'orders'> | null | undefined, items: readonly PadItem[]): Round {
  const empty: Round = { from_order_id: null, order_code: null, drinks_only: true, lines: [], unavailable: [] };
  const orders = (check?.orders ?? []).filter((o) => o.status !== 'cancelled' && o.lines.some((l) => l.quantity - l.voided_quantity > 0));
  const last = orders[orders.length - 1];
  if (!last) return empty;
  const live = last.lines.filter((l) => l.quantity - l.voided_quantity > 0);
  const drinks = live.filter((l) => l.station === 'bar');
  const take = drinks.length > 0 ? drinks : live;
  const byId = new Map(items.map((i) => [i.id, i]));
  const lines: RoundLine[] = [];
  const unavailable: RoundUnavailable[] = [];
  for (const l of take) {
    const quantity = l.quantity - l.voided_quantity;
    const item = byId.get(l.menu_item_id);
    const names = { name: l.name, name_bs: item?.name_bs ?? null, name_ar: null };
    if (Array.isArray(l.components) && l.components.length > 0) {
      unavailable.push({ menu_item_id: l.menu_item_id, ...names, quantity, reason: 'options' });
      continue;
    }
    if (!item || !item.orderable) {
      unavailable.push({ menu_item_id: l.menu_item_id, ...names, quantity, reason: 'sold_out' });
      continue;
    }
    const line: OrderLineInput = {
      menu_item_id: l.menu_item_id,
      quantity,
      ...(l.notes ? { notes: l.notes } : {}),
      ...((l.modifiers ?? []).length > 0 ? { modifiers: l.modifiers.map((m) => ({ option_id: m.option_id, quantity: m.quantity })) } : {}),
    };
    lines.push({
      line, name: l.name, name_bs: item.name_bs ?? null, name_ar: null, quantity, station: l.station,
      unit_price_minor: Number(l.unit_price_minor), modifiers: l.modifiers ?? [], components: null,
    });
  }
  return { from_order_id: last.id, order_code: last.order_code ?? null, drinks_only: drinks.length > 0, lines, unavailable };
}
