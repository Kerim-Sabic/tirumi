/**
 * The read cache (docs/offline.md section 4), the kitchen board's overlay of waiting taps, and
 * "another round" built from the check a phone kept.
 */
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { hydrateQueries, isPersisted, persistQueries, ReadCache, READ_MAX_AGE_MS } from './read-cache';
import { orderStatusFrom, overlayBoard, servedWaiting, waitingByOrder } from './kitchen';
import { memoryTable } from './store';
import type { Intent } from './model';
import { pendingCheckId, pendingTableOf, roundFromCheck } from '@/features/waiter/offline';
import type { WaiterCheck } from '@/features/waiter/api';
import type { PadItem } from '@/features/waiter/model';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('read cache', () => {
  it('keeps the answers of the screens that must work offline, and nothing else', () => {
    expect(isPersisted(['waiter', 'menu'])).toBe(true);
    expect(isPersisted(['waiter', 'check', 'c7'])).toBe(true);
    expect(isPersisted(['till', 'open-checks'])).toBe(true);
    expect(isPersisted(['menu-time', 'sold-out-board'])).toBe(true);
    expect(isPersisted(['waiter', 'cart', 'c7'])).toBe(false);
    expect(isPersisted(['admin', 'reports'])).toBe(false);
  });

  it('a reload offline gets back the last answers of this owner, and only theirs', async () => {
    const table = memoryTable<{ key: string } & Record<string, unknown>>('key');
    let now = 1_000_000;
    const before = new QueryClient();
    const cache = new ReadCache(table, () => now);
    cache.setOwner('zelena-basta|amra');
    persistQueries(before, cache);
    await before.fetchQuery({ queryKey: ['waiter', 'menu'], queryFn: async () => ({ items: ['Ćevapi'] }) });
    await before.fetchQuery({ queryKey: ['admin', 'secret'], queryFn: async () => 'not kept' });
    await flush();

    const after = new QueryClient();
    const again = new ReadCache(table, () => now);
    again.setOwner('zelena-basta|amra');
    expect(await hydrateQueries(after, again)).toBe(1);
    expect(after.getQueryData(['waiter', 'menu'])).toEqual({ items: ['Ćevapi'] });
    expect(after.getQueryData(['admin', 'secret'])).toBeUndefined();

    const other = new ReadCache(table, () => now);
    other.setOwner('zelena-basta|marko');
    expect(await hydrateQueries(new QueryClient(), other)).toBe(0);

    now += READ_MAX_AGE_MS + 1;
    expect(await hydrateQueries(new QueryClient(), again)).toBe(0);
  });

  it('a screen that already has an answer keeps it', async () => {
    const table = memoryTable<{ key: string } & Record<string, unknown>>('key');
    const cache = new ReadCache(table);
    cache.setOwner('o');
    await cache.put('q:x', 'old', ['till', 'open-checks']);
    const client = new QueryClient();
    client.setQueryData(['till', 'open-checks'], 'fresh');
    await hydrateQueries(client, cache);
    expect(client.getQueryData(['till', 'open-checks'])).toBe('fresh');
  });

  it('sign-out wipes every copy', async () => {
    const table = memoryTable<{ key: string } & Record<string, unknown>>('key');
    const cache = new ReadCache(table);
    cache.setOwner('o');
    await cache.put('waiter:home', { tables: [1] });
    await cache.wipe();
    expect(await table.all()).toEqual([]);
  });
});

const intent = (kind: Intent['kind'], args: Record<string, unknown>, scope: Intent['scope'] = {}, status: Intent['status'] = 'queued'): Intent => ({
  id: Math.random().toString(36), owner: 'o', kind, args, label: '', scope, seq: 1, createdAt: 0, status,
  attempts: 0, nextAt: 0, serverErrors: 0, lastError: null, result: null, conflict: null, notice: null, doneAt: null,
});

describe('the kitchen board while offline', () => {
  const board = [
    { id: 'o1', status: 'pending', items: [{ id: 'a', status: 'pending' }, { id: 'b', status: 'ready' }] },
    { id: 'o2', status: 'ready', items: [{ id: 'c', status: 'ready' }] },
  ];

  it('lays this tablet\'s waiting bumps over the kept board, forward only', () => {
    const out = overlayBoard(board, [intent('kds.bump', { itemIds: ['a', 'b'], status: 'preparing' })]);
    expect(out[0].items).toEqual([{ id: 'a', status: 'preparing' }, { id: 'b', status: 'ready' }]);
    // The ticket moves column with its lines, as the database derives it.
    expect(out[0].status).toBe('preparing');
    expect(overlayBoard(board, [intent('kds.bump', { itemIds: ['a'], status: 'ready' })])[0].status).toBe('ready');
    expect(out[1]).toBe(board[1]);
    // A bump the server already answered changes nothing on screen.
    expect(overlayBoard(board, [intent('kds.bump', { itemIds: ['a'], status: 'ready' }, {}, 'conflict')])[0].items[0].status).toBe('pending');
  });

  it('derives the ticket from its lines, never moving it back', () => {
    expect(orderStatusFrom('pending', [{ id: 'a', status: 'ready' }, { id: 'b', status: 'pending' }])).toBe('preparing');
    expect(orderStatusFrom('pending', [{ id: 'a', status: 'ready' }, { id: 'b', status: 'ready' }])).toBe('ready');
    expect(orderStatusFrom('ready', [{ id: 'a', status: 'preparing' }])).toBe('ready');
    expect(orderStatusFrom('cancelled', [{ id: 'a', status: 'ready' }])).toBe('cancelled');
  });

  it('marks the tickets this tablet changed, with what it did', () => {
    const marks = waitingByOrder(board, [
      intent('kds.bump', { itemIds: ['a'], status: 'preparing' }),
      intent('kds.bump', { itemIds: ['a'], status: 'ready' }),
      intent('order.status', { status: 'served' }, { orderId: 'o2' }),
    ]);
    expect(marks.get('o1')).toBe('Ready · waiting');
    expect(marks.get('o2')).toBe('Served · waiting');
    expect(servedWaiting('o2', [intent('order.status', { status: 'served' }, { orderId: 'o2' })])).toBe(true);
  });
});

describe('the waiter phone while offline', () => {
  it('a table opened offline runs on a check id of its own until it is sent', () => {
    expect(pendingTableOf(pendingCheckId('t8'))).toBe('t8');
    expect(pendingTableOf('2b0c1e1a-0000-4000-8000-000000000001')).toBeNull();
  });

  const line = (o: Record<string, unknown>) => ({
    id: String(o.id), order_id: 'o', check_id: 'c', menu_item_id: String(o.menu_item_id), name: String(o.name), quantity: 1, unit_price_minor: 400,
    line_total_minor: 400, modifiers: [], components: null, station: 'bar', status: 'served', notes: null, guest_label: null, added_via: 'waiter', voided_quantity: 0, ...o,
  });
  const pad = (id: string, orderable = true) => ({ id, name: id, name_bs: null, price_minor: 400, category_id: 'c', category_name: 'C', subcategory_name: 'S', station: 'bar', orderable, sort: 0, has_options: false, must_choose: false }) as unknown as PadItem;

  it('"another round" is the last round\'s drinks as the phone last saw them; a dish out now is said, not dropped', () => {
    const check = {
      orders: [
        { id: 'o1', order_code: '11', status: 'served', lines: [line({ id: 'x', menu_item_id: 'beer', name: 'Draught Beer', quantity: 4 })] },
        { id: 'o2', order_code: '12', status: 'served', lines: [
          line({ id: 'a', menu_item_id: 'beer', name: 'Draught Beer', quantity: 3, voided_quantity: 1 }),
          line({ id: 'b', menu_item_id: 'spritz', name: 'Aperol Spritz' }),
          line({ id: 'c', menu_item_id: 'burger', name: 'Burger', station: 'kitchen' }),
        ] },
      ],
    } as unknown as WaiterCheck;
    const round = roundFromCheck(check, [pad('beer'), pad('spritz', false), pad('burger')]);
    expect(round.from_order_id).toBe('o2');
    expect(round.drinks_only).toBe(true);
    expect(round.lines.map((l) => [l.name, l.quantity])).toEqual([['Draught Beer', 2]]);
    expect(round.unavailable).toEqual([expect.objectContaining({ menu_item_id: 'spritz', reason: 'sold_out', quantity: 1 })]);
  });

  it('nothing ordered yet: no round', () => {
    expect(roundFromCheck({ orders: [] } as unknown as WaiterCheck, []).from_order_id).toBeNull();
  });
});
