/**
 * The kitchen and bar display through an internet drop (docs/offline.md): the board the tablet
 * kept, with this tablet's waiting taps laid over it, so a reload offline does not undo a cook's
 * work on screen. Forward only, like the server's offline_bump_items.
 */
import { isWaiting, type Intent } from './model';

const RANK: Record<string, number> = { pending: 10, preparing: 20, ready: 30, served: 40 };

interface BoardItem { id: string; status: string }
interface BoardOrder { id: string; status: string; items: BoardItem[] }

/** The board with this device's waiting bumps applied to its lines (never moving one back). */
export function overlayBoard<T extends BoardOrder>(orders: readonly T[], intents: readonly Intent[]): T[] {
  const target = new Map<string, string>();
  for (const i of intents) {
    if (!isWaiting(i) || i.kind !== 'kds.bump') continue;
    const { itemIds, status } = i.args as { itemIds?: string[]; status?: string };
    for (const id of itemIds ?? []) {
      const was = target.get(id);
      if (status && (!was || (RANK[status] ?? 0) > (RANK[was] ?? 0))) target.set(id, status);
    }
  }
  if (target.size === 0) return [...orders];
  return orders.map((o) => {
    if (!o.items.some((it) => target.has(it.id))) return o;
    const items = o.items.map((it) => {
      const to = target.get(it.id);
      return to && (RANK[to] ?? 0) > (RANK[it.status] ?? 0) ? { ...it, status: to } : it;
    });
    return { ...o, items, status: orderStatusFrom(o.status, items) };
  });
}

const ORDER_RANK: Record<string, number> = { pending: 10, confirmed: 15, preparing: 20, ready: 30, served: 40 };

/**
 * The ticket's column from its lines, the way the database derives an order's status: every line
 * served → served, every line up → ready, any line started → preparing. Never back.
 */
export function orderStatusFrom(current: string, items: readonly BoardItem[]): string {
  if (!(current in ORDER_RANK) || items.length === 0) return current;
  const ranks = items.map((it) => RANK[it.status] ?? 0);
  const derived = ranks.every((r) => r >= RANK.served) ? 'served'
    : ranks.every((r) => r >= RANK.ready) ? 'ready'
      : ranks.some((r) => r >= RANK.preparing) ? 'preparing' : current;
  return (ORDER_RANK[derived] ?? 0) > (ORDER_RANK[current] ?? 0) ? derived : current;
}

const WORD: Record<string, string> = { preparing: 'Started', ready: 'Ready', served: 'Served' };

/** Order id → "Ready · waiting": what this tablet did to the ticket that the server has not confirmed. */
export function waitingByOrder(orders: readonly BoardOrder[], intents: readonly Intent[]): Map<string, string> {
  const byItem = new Map<string, string>();
  for (const o of orders) for (const it of o.items) byItem.set(it.id, o.id);
  const out = new Map<string, { status: string }>();
  const note = (orderId: string, status: string) => {
    const was = out.get(orderId);
    if (!was || (RANK[status] ?? 0) > (RANK[was.status] ?? 0)) out.set(orderId, { status });
  };
  for (const i of intents) {
    if (!isWaiting(i)) continue;
    if (i.kind === 'kds.bump') {
      const { itemIds, status } = i.args as { itemIds?: string[]; status?: string };
      for (const id of itemIds ?? []) { const orderId = byItem.get(id); if (orderId && status) note(orderId, status); }
    } else if (i.kind === 'order.status' && i.scope.orderId) {
      note(i.scope.orderId, String((i.args as { status?: string }).status ?? 'served'));
    }
  }
  return new Map([...out].map(([id, v]) => [id, `${WORD[v.status] ?? 'Changed'} · waiting`]));
}

/** This tablet already said "served" for the order and it is waiting: a second bump would add nothing. */
export const servedWaiting = (orderId: string, intents: readonly Intent[]) =>
  intents.some((i) => isWaiting(i) && i.kind === 'order.status' && i.scope.orderId === orderId && (i.args as { status?: string }).status === 'served');
