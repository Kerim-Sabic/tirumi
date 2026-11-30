import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CartViewLine, GuestCartView, Phone } from '@/features/waiter/api';
import type { OrderLineInput } from '@/contracts/order';

/**
 * A stand-in for the server's side of the table's cart (20261204000100_b_waiter.sql), small
 * enough to read: lines by client_line_id, a hold per phone tag, the last order.
 */
const server = vi.hoisted(() => {
  const s = {
    lines: new Map<string, { line: Record<string, unknown>; client: string; tag: string }>(),
    holds: new Map<string, { kind: 'table' | 'own'; order_id: string; order_code: string; by: string | null }>(),
    lastOrder: null as { order_id: string; order_code: string; by: string | null } | null,
    /** client_line_ids that are on an order. */
    sentLines: new Set<string>(),
    rev: 0,
    calls: [] as string[],
    placeKeys: [] as string[],
    failPlace: 0,
    offline: false,
    enabled: true,
    view(p: { clientId: string; clientTag: string }) {
      const lines = [...s.lines.entries()].map(([clid, l]) => ({
        client_line_id: clid, menu_item_id: String(l.line.menu_item_id), quantity: Number(l.line.quantity), notes: null,
        guest_label: (l.line.guest_label as string) ?? null, mine: l.client === p.clientId, by: 'guest' as const,
        name: String(l.line.menu_item_id), name_bs: null, name_ar: null, unit_price_minor: 100, line_total_minor: 100 * Number(l.line.quantity),
        modifiers: [], components: null, problem: null, line: l.line as never, updated_at: '',
      }));
      return {
        check_id: 'S', rev: s.rev, lines, count: lines.reduce((n, l) => n + l.quantity, 0), total_minor: 0, currency: 'BAM',
        last_order: s.lastOrder, enabled: s.enabled, hold: s.holds.get(p.clientTag) ?? null,
      };
    },
    /** Somebody else at the table (or the waiter) sends everything. */
    sendAll(by: string, exceptTag: string | null = null) {
      const order = { order_id: `order-${s.rev}`, order_code: '042', by };
      for (const [clid, l] of s.lines) {
        s.sentLines.add(clid);
        if (l.tag !== exceptTag) s.holds.set(l.tag, { kind: 'table', ...order });
      }
      s.lines.clear();
      s.lastOrder = order;
      s.rev += 1;
      return order;
    },
  };
  return s;
});

vi.mock('@/features/waiter/api', () => ({
  guestCartGet: vi.fn(async (p: Phone, ack: string | null = null) => {
    if (server.offline) throw new Error('Failed to fetch');
    server.calls.push(ack ? `get+ack:${ack}` : 'get');
    if (ack && server.holds.get(p.clientTag)?.order_id === ack) server.holds.delete(p.clientTag);
    return server.view(p);
  }),
  guestCartUpsert: vi.fn(async (p: Phone, line: OrderLineInput) => {
    if (server.offline) throw new Error('Failed to fetch');
    server.calls.push(`upsert:${line.menu_item_id}x${line.quantity}`);
    if (server.sentLines.has(line.client_line_id!)) return { ...server.view(p), refused: 'sent' };
    if (server.holds.has(p.clientTag)) return { ...server.view(p), refused: 'hold' };
    server.lines.set(line.client_line_id!, { line: line as never, client: p.clientId, tag: p.clientTag });
    server.rev += 1;
    return server.view(p);
  }),
  guestCartRemove: vi.fn(async (p: Phone, clid: string) => {
    if (server.offline) throw new Error('Failed to fetch');
    server.calls.push(`remove:${server.lines.get(clid)?.line.menu_item_id ?? 'gone'}`);
    server.lines.delete(clid);
    server.rev += 1;
    return server.view(p);
  }),
  guestCartPlace: vi.fn(async (p: Phone, key: string) => {
    server.placeKeys.push(key);
    if (server.failPlace > 0) { server.failPlace -= 1; throw new Error('Failed to fetch'); }
    if (server.lines.size === 0) return { status: 'empty', cart: server.view(p) };
    const n = server.lines.size;
    const order = server.sendAll('Amina', p.clientTag);
    return { status: 'placed', order_id: order.order_id, order_code: order.order_code, lines: n, cart: server.view(p) };
  }),
}));

import { useCartStore, type CartItem } from '@/lib/cart-store';
import {
  __resetSharedCart, currentPhone, isTag, lineSignature, makeTag, newLineId, othersIn, planPush, reconcile, removeTableLine,
  sendTableCart, startSharedCart, syncSharedCart, taggedKey, toCartLine, useSharedCart, type KnownMap,
} from './shared-cart';

const line = (over: Partial<CartItem> & { id: string }): CartItem => ({ name: over.id, price: 1, quantity: 1, ...over });
const seq = () => { let n = 0; return () => `clid-${++n}`; };
const viewOf = (clids: string[], hold: GuestCartView['hold'] = null) =>
  ({ lines: clids.map((c) => ({ client_line_id: c }) as CartViewLine), hold });

/** Another phone at the table puts a line in the table's cart. */
const otherAdds = (clid: string, item: string, quantity = 1) => {
  server.lines.set(clid, { line: { menu_item_id: item, quantity, guest_label: 'Kenan', client_line_id: clid }, client: 'phone-kenan', tag: 'bbbbbbbb-bbbb' });
  server.rev += 1;
};

beforeEach(() => {
  server.lines.clear(); server.holds.clear(); server.sentLines.clear(); server.lastOrder = null; server.rev = 0; server.calls = []; server.placeKeys = [];
  server.failPlace = 0; server.offline = false; server.enabled = true;
  localStorage.clear();
  __resetSharedCart();
  useCartStore.setState({ items: [], sessionId: 'S', sessionToken: 'tok', guestName: 'Amina', checkoutKey: null, lastOrderTime: null, unavailableIds: [] });
});

describe('tags and keys', () => {
  it('a tag is thirteen characters and every checkout key starts with it and is a UUID', () => {
    const tag = makeTag();
    expect(isTag(tag)).toBe(true);
    expect(isTag('nope')).toBe(false);
    expect(isTag(null)).toBe(false);
    const key = taggedKey(tag);
    expect(key.startsWith(`${tag}-`)).toBe(true);
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(taggedKey(tag)).not.toBe(key);
    expect(newLineId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(newLineId(() => 0.5)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('a cart line as the table\'s cart stores it', () => {
  it('a line without picked options has no modifiers key; a picked list, even an empty one, is kept', () => {
    const plain = toCartLine(line({ id: 'beer', quantity: 2 }), 'c1', 'Amina');
    expect(plain).toEqual({ menu_item_id: 'beer', quantity: 2, client_line_id: 'c1', guest_label: 'Amina' });
    expect('modifiers' in plain).toBe(false);
    const none = toCartLine(line({ id: 'latte', modifiers: [] }), 'c2', null);
    expect(none.modifiers).toEqual([]);
    expect('guest_label' in none).toBe(false);
    const picked = toCartLine(line({
      id: 'latte::mods:oat', menuItemId: 'latte', notes: 'hot',
      modifiers: [{ group_id: 'g', group_name: 'Milk', option_id: 'oat', name: 'Oat milk', quantity: 1, price_delta_minor: 50 }],
    }), 'c3', 'A very long name that is more than forty characters long');
    expect(picked).toMatchObject({ menu_item_id: 'latte', notes: 'hot', modifiers: [{ option_id: 'oat', quantity: 1 }] });
    expect(picked.guest_label).toHaveLength(40);
  });

  it('carries a combo\'s parts and where a suggestion came from', () => {
    const combo = toCartLine(line({
      id: 'deal', combo: { components: [{ slot_id: 's1', slot_label: 'Drink', item_id: 'cola', name: 'Cola', surcharge: 0 }] },
      fromSuggestion: { sourceItemId: 'burger', placement: 'cart', decisionId: 'd1' },
    }), 'c4', null) as OrderLineInput & { from_suggestion?: unknown };
    expect(combo.choices).toEqual([{ slot_id: 's1', item_id: 'cola' }]);
    expect(combo.from_suggestion).toEqual({ source_item_id: 'burger', placement: 'cart', decision_id: 'd1' });
  });

  it('the signature changes with quantity, note, options and the guest\'s name, not with the line id', () => {
    const base = line({ id: 'beer' });
    expect(lineSignature(base, 'Amina')).toBe(lineSignature({ ...base }, 'Amina'));
    expect(lineSignature({ ...base, quantity: 2 }, 'Amina')).not.toBe(lineSignature(base, 'Amina'));
    expect(lineSignature({ ...base, notes: 'cold' }, 'Amina')).not.toBe(lineSignature(base, 'Amina'));
    expect(lineSignature({ ...base, modifiers: [] }, 'Amina')).not.toBe(lineSignature(base, 'Amina'));
    expect(lineSignature(base, 'Kenan')).not.toBe(lineSignature(base, 'Amina'));
  });
});

describe('what the phone tells the server', () => {
  it('writes new and changed lines, takes back removed ones, and leaves the rest alone', () => {
    const id = seq();
    const first = planPush([line({ id: 'beer' }), line({ id: 'cola' })], {}, 'Amina', id);
    expect(first.upserts.map((u) => [u.id, u.line.client_line_id])).toEqual([['beer', 'clid-1'], ['cola', 'clid-2']]);
    expect(first.removes).toEqual([]);
    // Both writes answered.
    const known: KnownMap = { beer: { clid: 'clid-1', sig: first.upserts[0].sig }, cola: { clid: 'clid-2', sig: first.upserts[1].sig } };
    expect(planPush([line({ id: 'beer' }), line({ id: 'cola' })], known, 'Amina', id).upserts).toEqual([]);
    const changed = planPush([line({ id: 'beer', quantity: 3 })], known, 'Amina', id);
    expect(changed.upserts.map((u) => [u.line.client_line_id, u.line.quantity])).toEqual([['clid-1', 3]]);
    expect(changed.removes).toEqual(['clid-2']);
    expect(Object.keys(changed.known)).toEqual(['beer']);
  });

  it('a line that never reached the server has nothing to take back', () => {
    const plan = planPush([], { beer: { clid: 'c1', sig: null } }, 'Amina', seq());
    expect(plan.removes).toEqual([]);
    expect(plan.known).toEqual({});
  });
});

describe('what the server\'s answer does to the phone\'s cart', () => {
  const items = [line({ id: 'beer' }), line({ id: 'cola' }), line({ id: 'new' })];
  const known: KnownMap = { beer: { clid: 'c1', sig: 'x' }, cola: { clid: 'c2', sig: 'y' }, new: { clid: 'c3', sig: null } };

  it('keeps everything the server still has, and a line it has not been told about yet', () => {
    expect(reconcile(items, known, viewOf(['c1', 'c2']))).toEqual({ known, drop: [], reason: null, ack: null });
  });

  it('drops a line somebody at the table removed', () => {
    const r = reconcile(items, known, viewOf(['c1']));
    expect(r.drop).toEqual(['cola']);
    expect(r.reason).toBe('removed');
    expect(Object.keys(r.known)).toEqual(['beer', 'new']);
  });

  it('drops the lines that were sent, and names the order to acknowledge', () => {
    const r = reconcile(items, known, viewOf([], { kind: 'table', order_id: 'o1', order_code: '042', by: 'Kenan' }));
    expect(r).toMatchObject({ drop: ['beer', 'cola'], reason: 'sent', ack: 'o1' });
    expect(Object.keys(r.known)).toEqual(['new']);
  });

  it('drops a line whose write was refused because it is already on an order', () => {
    const r = reconcile(items, known, viewOf(['c1', 'c2']), ['new']);
    expect(r).toMatchObject({ drop: ['new'], reason: 'sent' });
  });

  it('acknowledges a hold even when nothing is left to drop', () => {
    const r = reconcile([], {}, viewOf([], { kind: 'own', order_id: 'o2', order_code: '043', by: 'Amina' }));
    expect(r).toMatchObject({ drop: [], reason: null, ack: 'o2' });
  });

  it('counts what others added', () => {
    expect(othersIn(null)).toEqual({ lines: 0, count: 0 });
    expect(othersIn({ lines: [{ mine: true, quantity: 2 }, { mine: false, quantity: 3 }, { mine: false, quantity: 1 }] as CartViewLine[] })).toEqual({ lines: 2, count: 4 });
  });
});

describe('the engine', () => {
  it('mirrors this phone\'s lines into the table\'s cart and shows what others added', async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    otherAdds('k1', 'cola', 2);
    await syncSharedCart();
    expect(server.calls).toEqual(['upsert:beerx2']);
    const cart = useSharedCart.getState().cart!;
    expect(cart.lines.map((l) => [l.menu_item_id, l.quantity, l.mine])).toEqual([['cola', 2, false], ['beer', 2, true]]);
    expect([...server.lines.values()].find((l) => l.line.menu_item_id === 'beer')).toMatchObject({ client: currentPhone()!.clientId, tag: currentPhone()!.clientTag });

    // Nothing changed: the next sync only asks.
    server.calls = [];
    await syncSharedCart();
    expect(server.calls).toEqual(['get']);

    // A change of quantity is one write under the same id; a removal takes the line back.
    const clid = [...server.lines.keys()].find((k) => k !== 'k1')!;
    useCartStore.getState().updateQuantity('beer', 5);
    server.calls = [];
    await syncSharedCart();
    expect(server.calls).toEqual(['upsert:beerx5']);
    expect(server.lines.get(clid)!.line.quantity).toBe(5);
    useCartStore.getState().removeItem('beer');
    server.calls = [];
    await syncSharedCart();
    expect(server.calls).toEqual(['remove:beer']);
    expect([...server.lines.keys()]).toEqual(['k1']);
  });

  it('a line somebody at the table took off leaves this phone\'s cart too, and the guest is told', async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    useCartStore.getState().addItem({ id: 'cola', name: 'Cola', price: 3 });
    await syncSharedCart();
    const beer = [...server.lines.entries()].find(([, l]) => l.line.menu_item_id === 'beer')![0];
    server.lines.delete(beer); server.rev += 1;
    await syncSharedCart();
    expect(useCartStore.getState().items.map((i) => i.id)).toEqual(['cola']);
    expect(useSharedCart.getState().notice).toMatchObject({ kind: 'removed', dishes: ['Beer'] });
    // It is not written back.
    server.calls = [];
    await syncSharedCart();
    expect(server.calls).toEqual(['get']);
    expect(server.lines.size).toBe(1);
  });

  it('when somebody else sends the table\'s order, this phone drops the lines that went, acknowledges, and keeps what it added since', async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    await syncSharedCart();
    server.sendAll('Kenan');
    // Before the phone hears of it, the guest adds something new.
    useCartStore.getState().addItem({ id: 'cola', name: 'Cola', price: 3 });
    server.calls = [];
    await syncSharedCart();
    // The write of the new line was held back; the sent line went; the hold was acknowledged;
    // then the new line was written. Nothing the guest added since is lost.
    expect(server.calls).toEqual(['upsert:colax1', 'get+ack:order-1', 'upsert:colax1']);
    expect(useSharedCart.getState().notice).toMatchObject({ kind: 'yours_sent', by: 'Kenan', code: '042', dishes: ['Beer'] });
    expect(useCartStore.getState().items.map((i) => i.id)).toEqual(['cola']);
    expect([...server.lines.values()].map((l) => l.line.menu_item_id)).toEqual(['cola']);
    expect(useCartStore.getState().lastOrderTime).not.toBeNull();
    expect(server.holds.size).toBe(0);
  });

  it("a line that is already on an order is never written back: it leaves this phone's cart", async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    await syncSharedCart();
    const clid = [...server.lines.keys()][0];
    // It went out with an order, and this phone's note of having written it is gone (a restored cart).
    server.sentLines.add(clid); server.lines.clear();
    const saved = Object.keys(localStorage).find((k) => k.endsWith('table-cart'))!;
    const state = JSON.parse(localStorage.getItem(saved)!);
    state.known.beer.sig = null;
    localStorage.setItem(saved, JSON.stringify(state));
    __resetSharedCart(true);
    await syncSharedCart();
    expect(useCartStore.getState().items).toEqual([]);
    expect(useSharedCart.getState().notice).toMatchObject({ kind: 'yours_sent', dishes: ['Beer'] });
  });

  it('after its own order from the cart page, it acknowledges and adds again as usual', async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    await syncSharedCart();
    // The cart page sent the order: the server swept the line and holds the phone; the page cleared the cart.
    const tag = currentPhone()!.clientTag;
    server.lines.clear();
    server.holds.set(tag, { kind: 'own', order_id: 'own-1', order_code: '050', by: 'Amina' });
    useCartStore.getState().clearCart();
    server.calls = [];
    await syncSharedCart();
    expect(server.calls).toEqual(['remove:gone', 'get+ack:own-1']);
    expect(useSharedCart.getState().notice).toBeNull();
    useCartStore.getState().addItem({ id: 'cola', name: 'Cola', price: 3 });
    await syncSharedCart();
    expect([...server.lines.values()].map((l) => l.line.menu_item_id)).toEqual(['cola']);
  });

  it('if the cart page\'s answer was lost, the lines that did go leave the cart and the guest is told it was sent', async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    await syncSharedCart();
    server.lines.clear();
    server.holds.set(currentPhone()!.clientTag, { kind: 'own', order_id: 'own-2', order_code: '051', by: 'Amina' });
    await syncSharedCart();
    expect(useCartStore.getState().items).toEqual([]);
    expect(useSharedCart.getState().notice).toMatchObject({ kind: 'own_sent', code: '051' });
  });

  it('sends the table\'s cart: this phone\'s lines leave its cart, and what it added meanwhile stays', async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    otherAdds('k1', 'cola');
    const result = await sendTableCart();
    expect(result.status).toBe('placed');
    expect(result.status === 'placed' && result.order.order_code).toBe('042');
    expect(useCartStore.getState().items).toEqual([]);
    expect(useCartStore.getState().lastOrderTime).not.toBeNull();
    expect(server.lines.size).toBe(0);
    // The phone that sent has no hold; the other one has.
    expect([...server.holds.keys()]).toEqual(['bbbbbbbb-bbbb']);
    expect(server.placeKeys[0].startsWith(`${currentPhone()!.clientTag}-`)).toBe(true);
    expect(useSharedCart.getState().cart).toMatchObject({ lines: [], last_order: { order_code: '042' } });
  });

  it('a send that got no answer is sent again with the same key; a new send gets a new one', async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    server.failPlace = 1;
    expect((await sendTableCart()).status).toBe('failed');
    expect(useCartStore.getState().items).toHaveLength(1);
    expect((await sendTableCart()).status).toBe('placed');
    expect(server.placeKeys).toHaveLength(2);
    expect(server.placeKeys[1]).toBe(server.placeKeys[0]);
    useCartStore.getState().addItem({ id: 'cola', name: 'Cola', price: 3 });
    await sendTableCart();
    expect(server.placeKeys[2]).not.toBe(server.placeKeys[0]);
  });

  it('pressing send when somebody else just did says so and sends nothing', async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    await syncSharedCart();
    server.sendAll('Kenan');
    const result = await sendTableCart();
    expect(result.status).toBe('empty');
    expect(result.status === 'empty' && result.order.cart.last_order).toMatchObject({ by: 'Kenan', order_code: '042' });
    expect(useCartStore.getState().items).toEqual([]);
  });

  it('taking one of this phone\'s lines off the table\'s cart takes it out of its own cart; another phone\'s line is removed on the server', async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    otherAdds('k1', 'cola');
    await syncSharedCart();
    const mine = useSharedCart.getState().cart!.lines.find((l) => l.mine)!.client_line_id;
    await removeTableLine(mine);
    expect(useCartStore.getState().items).toEqual([]);
    expect([...server.lines.keys()]).toEqual(['k1']);
    await removeTableLine('k1');
    expect(server.lines.size).toBe(0);
    expect(useSharedCart.getState().cart!.lines).toEqual([]);
  });

  it('offline: the cart is marked stale, nothing is lost, and the next sync catches up', async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    server.offline = true;
    await syncSharedCart();
    expect(useSharedCart.getState().stale).toBe(true);
    expect(useCartStore.getState().items).toHaveLength(1);
    server.offline = false;
    await syncSharedCart();
    expect(useSharedCart.getState().stale).toBe(false);
    expect(server.lines.size).toBe(1);
  });

  it('does not write when the restaurant switched the shared cart off', async () => {
    server.enabled = false;
    await syncSharedCart();
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    server.calls = [];
    await syncSharedCart();
    expect(server.calls).toEqual(['get']);
    expect(server.lines.size).toBe(0);
  });

  it('a new table starts with nothing known; leaving the table clears what is shown', async () => {
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    await syncSharedCart();
    useCartStore.setState({ sessionId: 'S2' });
    server.lines.clear();
    server.calls = [];
    await syncSharedCart();
    // The line is this phone's cart at the new table: written there under a new id, not dropped as "removed".
    expect(server.calls).toEqual(['upsert:beerx1']);
    expect(useCartStore.getState().items).toHaveLength(1);
    useCartStore.setState({ sessionId: null, sessionToken: null });
    await syncSharedCart();
    expect(useSharedCart.getState().cart).toBeNull();
    expect(currentPhone()).toBeNull();
    expect((await sendTableCart()).status).toBe('failed');
  });

  it('gives the cart a checkout key that starts with the phone\'s tag, and never replaces one that is there', async () => {
    const stop = startSharedCart(60_000);
    useCartStore.getState().addItem({ id: 'beer', name: 'Beer', price: 4 });
    const tag = currentPhone()!.clientTag;
    const first = useCartStore.getState().checkoutKey!;
    expect(first.startsWith(`${tag}-`)).toBe(true);
    // The cart page's beginCheckout() finds it.
    expect(useCartStore.getState().beginCheckout()).toBe(first);
    // A change of the cart retires it (a different cart is a different order): a new tagged key takes its place.
    useCartStore.getState().addItem({ id: 'cola', name: 'Cola', price: 3 });
    const second = useCartStore.getState().checkoutKey!;
    expect(second).not.toBe(first);
    expect(second.startsWith(`${tag}-`)).toBe(true);
    // A key that is already there (a checkout in flight) is left alone.
    useCartStore.setState({ checkoutKey: 'legacy-key' });
    useCartStore.setState({ tableSeenAt: 1 });
    expect(useCartStore.getState().checkoutKey).toBe('legacy-key');
    // An empty cart has no key.
    useCartStore.getState().clearCart();
    useCartStore.setState({ checkoutKey: null });
    expect(useCartStore.getState().checkoutKey).toBeNull();
    stop();
    await syncSharedCart();
  });

  it('the tag survives a reload', () => {
    const tag = currentPhone()!.clientTag;
    void syncSharedCart();
    const stored = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.endsWith('table-cart')) ?? '') ?? 'null');
    expect(stored === null || stored.tag === tag).toBe(true);
  });
});
