/**
 * The offline queue (docs/offline.md section 2) against a fake server that keeps idempotency
 * keys the way idem_begin does: the same key twice is one effect.
 */
import { describe, expect, it, vi } from 'vitest';
import { RpcError, backoffDelay, classifyError, conflictFor, projectedDue, type Intent } from './model';
import { OfflineQueue, type Sender } from './queue';
import { resolutionsFor } from './resolutions';
import { memoryTable } from './store';

const OWNER = 'zelena-basta|amra';

/** A server: applies each key once, remembers the answer, and can be "down". */
function fakeServer() {
  const effects: { key: string; kind: string; args: unknown }[] = [];
  const answers = new Map<string, unknown>();
  const calls: string[] = [];
  let down = false;
  let loseNextAnswer = false;
  const refuse = new Map<string, Error>();
  const send: Sender = async (intent) => {
    calls.push(intent.id);
    if (down) throw new RpcError('TypeError: Failed to fetch', null, null, 0);
    const refusal = refuse.get(intent.id);
    if (refusal) throw refusal;
    if (!answers.has(intent.id)) {
      effects.push({ key: intent.id, kind: intent.kind, args: intent.args });
      answers.set(intent.id, { n: effects.length });
    }
    if (loseNextAnswer) {
      loseNextAnswer = false;
      // Applied on the server, but the answer never reached the phone.
      throw new RpcError('TypeError: Failed to fetch', null, null, 0);
    }
    return { result: answers.get(intent.id) };
  };
  return {
    effects, calls, refuse, send,
    setDown: (v: boolean) => { down = v; },
    loseNext: () => { loseNextAnswer = true; },
  };
}

function setup(opts: { table?: ReturnType<typeof memoryTable>; server?: ReturnType<typeof fakeServer>; online?: () => boolean; lock?: <T>(fn: () => Promise<T>) => Promise<T> } = {}) {
  let now = 1_000_000;
  const table = opts.table ?? memoryTable<{ id: string } & Record<string, unknown>>('id');
  const server = opts.server ?? fakeServer();
  const timers: { fn: () => void; at: number }[] = [];
  const queue = new OfflineQueue({
    store: table as never,
    senders: { 'order.place': server.send, 'payment.record': server.send, 'kds.bump': server.send, 'line.void': server.send },
    now: () => now,
    random: () => 0.5,
    isOnline: opts.online ?? (() => true),
    lock: opts.lock ?? ((fn) => fn()),
    setTimer: (fn, ms) => { const t = { fn, at: now + ms }; timers.push(t); return t; },
    clearTimer: (t) => { const i = timers.indexOf(t as never); if (i >= 0) timers.splice(i, 1); },
  });
  queue.setOwner(OWNER);
  return {
    queue, table, server, timers,
    /** Keep a tap and let the send it starts finish. */
    enqueue: async (input: Parameters<OfflineQueue['enqueue']>[0]) => { const i = await queue.enqueue(input); await queue.idle(); return i; },
    tick: (ms: number) => { now += ms; },
    now: () => now,
  };
}

const round = (id: string, table = 7) => ({
  id, kind: 'order.place' as const, label: `Table ${table} · 2 items`,
  args: { checkId: `check-${table}`, items: [{ menu_item_id: 'burger', quantity: 2 }], guestLabel: null, expectedTotalMinor: 3600, lineTotalsMinor: [3600] },
  scope: { checkId: `check-${table}`, tableNumber: table },
});

describe('order', () => {
  it('sends the intents in the order they were tapped, once each', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue(round('k1'));
    await t.enqueue(round('k2', 8));
    await t.enqueue({ ...round('k3'), kind: 'payment.record', label: 'Table 7 · 36.00 cash' });
    await t.queue.flush();
    expect(t.queue.getState().waiting).toBe(3);
    t.server.setDown(false);
    await t.queue.flush({ force: true });
    expect(t.server.effects.map((e) => e.key)).toEqual(['k1', 'k2', 'k3']);
    expect(t.queue.getState().items).toEqual([]);
  });

  it('a dropped connection stops the pass: nothing overtakes the intent that failed', async () => {
    const t = setup();
    await t.enqueue(round('k1'));
    t.server.effects.length = 0;
    t.server.setDown(true);
    await t.enqueue(round('k2'));
    await t.enqueue(round('k3'));
    await t.queue.flush({ force: true });
    // k2 was tried and failed; k3 was not tried at all.
    expect(t.server.calls.filter((c) => c === 'k3')).toEqual([]);
  });

  it('a refusal does not stop the pass: the next intent is sent, the refused one waits for a person', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue(round('k1'));
    await t.enqueue(round('k2'));
    t.server.refuse.set('k1', new RpcError('Unavailable: Ćevapi', 'P0002', '["cevapi"]', 400));
    t.server.setDown(false);
    await t.queue.flush({ force: true });
    expect(t.server.effects.map((e) => e.key)).toEqual(['k2']);
    const [refused] = t.queue.getState().items;
    expect(refused.status).toBe('conflict');
    expect(refused.conflict).toMatchObject({ code: 'sold_out', refusedItemIds: ['cevapi'] });
    expect(refused.conflict?.message).toBe('Not sent: Ćevapi is sold out.');
  });
});

describe('backoff', () => {
  it('waits 1, 2, 4, 8, 16, 30 s, then 60 s between tries of a dropped connection', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue(round('k1'));
    await t.queue.flush();
    const waits: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      const intent = t.queue.getState().items[0];
      waits.push(intent.nextAt - t.now());
      t.tick(intent.nextAt - t.now());
      await t.queue.flush();
    }
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 60000, 60000]);
  });

  it('jitters each wait by up to 20 % either way', () => {
    expect(backoffDelay(1, () => 0)).toBe(800);
    expect(backoffDelay(1, () => 0.9999)).toBe(1200);
    expect(backoffDelay(9, () => 0.5)).toBe(60000);
  });

  it('does not send before its time unless the connection just came back', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue(round('k1'));
    await t.queue.flush();
    t.server.setDown(false);
    await t.queue.flush();
    expect(t.server.effects).toEqual([]);
    t.queue.connectionChanged();
    await t.queue.flush();
    expect(t.server.effects.map((e) => e.key)).toEqual(['k1']);
  });

  it('a server error is tried 5 times, then waits for a person', async () => {
    const t = setup();
    t.server.refuse.set('k1', new RpcError('Internal Server Error', null, null, 500));
    await t.enqueue(round('k1'));
    for (let i = 0; i < 6; i += 1) { t.tick(120_000); await t.queue.flush(); }
    const [intent] = t.queue.getState().items;
    expect(intent.status).toBe('failed');
    expect(intent.serverErrors).toBe(5);
    expect(resolutionsFor(intent, t.queue).map((r) => r.id)).toEqual(['retry', 'discard']);
  });
});

describe('reload and restart', () => {
  it('survives a reload: a new page reads the queue back and sends it once', async () => {
    const table = memoryTable<{ id: string } & Record<string, unknown>>('id');
    const server = fakeServer();
    const before = setup({ table, server });
    server.setDown(true);
    await before.enqueue(round('k1'));
    await before.enqueue(round('k2'));
    // The page is reloaded: everything in memory is gone, the store is not.
    const after = setup({ table, server });
    await after.queue.load();
    expect(after.queue.getState().items.map((i) => i.id)).toEqual(['k1', 'k2']);
    server.setDown(false);
    await after.queue.flush({ force: true });
    expect(server.effects.map((e) => e.key)).toEqual(['k1', 'k2']);
  });

  it('an intent is stored before the first request leaves (write-ahead)', async () => {
    const t = setup();
    let storedWhenSent: unknown = null;
    const queue = new OfflineQueue({
      store: t.table as never,
      senders: { 'order.place': async (intent) => { storedWhenSent = await t.table.get(intent.id); return { result: {} }; } },
      lock: (fn) => fn(),
    });
    queue.setOwner(OWNER);
    await queue.enqueue(round('k1'));
    await queue.flush();
    expect(storedWhenSent).toMatchObject({ id: 'k1', status: 'sending' });
  });

  it('a reload in the middle of a request sends it again with the same key: one effect', async () => {
    const table = memoryTable<{ id: string } & Record<string, unknown>>('id');
    const server = fakeServer();
    const before = setup({ table, server });
    // The request reaches the server, the page is gone before the answer arrives.
    server.loseNext();
    await before.enqueue(round('k1'));
    await before.queue.flush();
    expect(server.effects).toHaveLength(1);
    const after = setup({ table, server });
    await after.queue.flush({ force: true });
    expect(server.calls).toEqual(['k1', 'k1']);
    expect(server.effects).toHaveLength(1);
    expect(after.queue.getState().items).toEqual([]);
  });

  it('an answer lost in the outage is the same intent sent again: one order', async () => {
    const t = setup();
    t.server.loseNext();
    await t.enqueue(round('k1'));
    expect(t.queue.getState().items[0].status).toBe('queued');
    t.tick(5_000);
    await t.queue.flush();
    expect(t.server.calls).toEqual(['k1', 'k1']);
    expect(t.server.effects).toHaveLength(1);
  });

  it('a two-step intent keeps its progress, so a reload does not repeat the first step', async () => {
    const table = memoryTable<{ id: string } & Record<string, unknown>>('id');
    const opened: string[] = [];
    let failPlace = true;
    const make = () => {
      const q = new OfflineQueue({
        store: table as never,
        lock: (fn) => fn(),
        senders: {
          'order.open_and_place': async (intent, ctx) => {
            if (!intent.args.checkId) { opened.push(String(intent.args.openKey)); await ctx.progress({ checkId: 'check-8' }); }
            if (failPlace) throw new RpcError('Failed to fetch', null, null, 0);
            return { result: { check: intent.args.checkId } };
          },
        },
      });
      q.setOwner(OWNER);
      return q;
    };
    const before = make();
    await before.enqueue({ id: 'place-1', kind: 'order.open_and_place', label: 'Table 8 · 1 item', args: { tableId: 't8', openKey: 'open-1', items: [] } });
    await before.idle();
    failPlace = false;
    const after = make();
    await after.flush({ force: true });
    expect(opened).toEqual(['open-1']);
    expect(after.getState().items).toEqual([]);
  });
});

describe('one sender per device', () => {
  it('two tabs flushing at once send each intent once (the lock)', async () => {
    const table = memoryTable<{ id: string } & Record<string, unknown>>('id');
    const server = fakeServer();
    let held: Promise<unknown> = Promise.resolve();
    const lock = <T,>(fn: () => Promise<T>) => { const run = held.then(fn); held = run.catch(() => undefined); return run; };
    let online = false;
    const a = setup({ table, server, lock, online: () => online });
    const b = setup({ table, server, lock, online: () => online });
    await a.enqueue(round('k1'));
    await a.enqueue(round('k2'));
    expect(server.calls).toEqual([]);
    online = true;
    await Promise.all([a.queue.flush({ force: true }), b.queue.flush({ force: true })]);
    expect(server.calls).toEqual(['k1', 'k2']);
    expect(server.effects.map((e) => e.key)).toEqual(['k1', 'k2']);
  });

  it('the same key enqueued twice is one intent', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue(round('k1'));
    await t.enqueue(round('k1'));
    expect(t.queue.getState().items).toHaveLength(1);
  });
});

describe('owners and sign-out', () => {
  it('only the signed-in owner\'s intents are sent', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue(round('amra-1'));
    t.queue.setOwner('zelena-basta|marko');
    t.server.setDown(false);
    await t.queue.flush({ force: true });
    expect(t.server.effects).toEqual([]);
    expect(t.queue.getState().items).toEqual([]);
    t.queue.setOwner(OWNER);
    await t.queue.flush({ force: true });
    expect(t.server.effects.map((e) => e.key)).toEqual(['amra-1']);
  });

  it('sign-out wipes every intent on the device, of every owner', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue(round('k1'));
    t.queue.setOwner('zelena-basta|marko');
    await t.enqueue(round('k2'));
    await t.queue.wipe();
    expect(await t.table.all()).toEqual([]);
    t.queue.setOwner(OWNER);
    expect(t.queue.getState().items).toEqual([]);
  });

  it('a sign-out while a request is on its way writes nothing back', async () => {
    const table = memoryTable<{ id: string } & Record<string, unknown>>('id');
    let release: () => void = () => undefined;
    const queue = new OfflineQueue({
      store: table as never, lock: (fn) => fn(),
      senders: { 'order.place': () => new Promise((resolve) => { release = () => resolve({ result: {}, notice: 'note' }); }) },
    });
    queue.setOwner(OWNER);
    await queue.enqueue(round('k1'));
    await new Promise((r) => setTimeout(r, 0));
    await queue.wipe();
    release();
    await queue.idle();
    expect(await table.all()).toEqual([]);
    expect(queue.getState().items).toEqual([]);
  });

  it('nothing is tried while the browser says there is no connection', async () => {
    let online = false;
    const t = setup({ online: () => online });
    await t.enqueue(round('k1'));
    await t.queue.flush({ force: true });
    expect(t.server.calls).toEqual([]);
    online = true;
    t.queue.connectionChanged();
    await t.queue.idle();
    expect(t.server.effects.map((e) => e.key)).toEqual(['k1']);
  });

  it('nobody signed in: nothing can be queued', async () => {
    const t = setup();
    t.queue.setOwner(null);
    await expect(t.queue.enqueue(round('k1'))).rejects.toThrow(/signed in/);
  });
});

describe('what comes back', () => {
  it('an intent older than a day is not sent by itself', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue(round('k1'));
    t.tick(25 * 3_600_000);
    t.server.setDown(false);
    await t.queue.flush({ force: true });
    const [intent] = t.queue.getState().items;
    expect(intent.conflict).toMatchObject({ code: 'stale' });
    expect(t.server.effects).toEqual([]);
    await t.queue.retry('k1');
    await t.queue.flush({ force: true });
    expect(t.server.effects.map((e) => e.key)).toEqual(['k1']);
  });

  it('a note from the server stays until it is read', async () => {
    const t = setup();
    const queue = new OfflineQueue({
      store: t.table as never, lock: (fn) => fn(),
      senders: { 'order.place': async () => ({ result: { total_minor: 3800 }, notice: 'The price changed' }) },
    });
    queue.setOwner(OWNER);
    await queue.enqueue(round('k1'));
    await queue.flush();
    const [intent] = queue.getState().items;
    expect(intent).toMatchObject({ status: 'done', notice: 'The price changed' });
    expect(queue.getState().attention).toBe(1);
    await resolutionsFor(intent, queue)[0].run();
    expect(queue.getState().items).toEqual([]);
  });

  it('"Send without it" sends the rest of a round as a new intent with a new key', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue({
      ...round('k1'),
      args: {
        checkId: 'check-7', guestLabel: null, expectedTotalMinor: 2400, lineTotalsMinor: [1800, 600],
        items: [{ menu_item_id: 'burger', quantity: 1 }, { menu_item_id: 'cevapi', quantity: 1 }],
      },
    });
    t.server.refuse.set('k1', new RpcError('Unavailable: Ćevapi', 'P0002', '["cevapi"]', 400));
    t.server.setDown(false);
    await t.queue.flush({ force: true });
    const [refused] = t.queue.getState().items;
    const without = resolutionsFor(refused, t.queue).find((r) => r.id === 'without')!;
    expect(without.label).toBe('Send without it');
    await without.run();
    await t.queue.flush({ force: true });
    expect(t.queue.getState().items).toEqual([]);
    const sent = t.server.effects[0];
    expect(sent.key).not.toBe('k1');
    expect(sent.args).toMatchObject({ items: [{ menu_item_id: 'burger', quantity: 1 }], expectedTotalMinor: 1800 });
  });

  it('a payment another device already took is refused, and can be recorded for what is left', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue({
      id: 'pay-1', kind: 'payment.record', label: 'Table 7 · 36.00 cash', scope: { checkId: 'check-7', tableNumber: 7 },
      args: { checkId: 'check-7', method: 'cash', amountMinor: 3600, tipMinor: 0, allocations: null, fiscalReceiptNumber: null },
    });
    t.server.refuse.set('pay-1', new RpcError('The check owes only 4.00 — give the rest back as change', '23514', null, 400));
    t.server.setDown(false);
    await t.queue.flush({ force: true });
    const [refused] = t.queue.getState().items;
    expect(refused.conflict).toMatchObject({ code: 'overpay', dueMinor: 400 });
    const options = resolutionsFor(refused, t.queue);
    expect(options.map((o) => o.label)).toEqual(['Record 4.00 cash instead', 'Discard: give the money back']);
    await options[0].run();
    await t.queue.flush({ force: true });
    expect(t.server.effects[0].args).toMatchObject({ amountMinor: 400, tipMinor: 0, allocations: null });
  });

  it('dismissing a waiting kitchen bump takes it back before it is sent (undo offline)', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue({ id: 'b1', kind: 'kds.bump', label: 'Table 7 · start 2', args: { itemIds: ['l1', 'l2'], status: 'preparing' }, scope: { itemIds: ['l1', 'l2'] } });
    expect(await t.queue.dismiss('b1')).toBe(true);
    t.server.setDown(false);
    await t.queue.flush({ force: true });
    expect(t.server.effects).toEqual([]);
  });
});

describe('is the server there', () => {
  it('a read answered while the server is out of reach proves nothing (the service worker may have answered it)', () => {
    const t = setup();
    t.queue.noteAnswer(1_000);
    expect(t.queue.getState()).toMatchObject({ reachable: true, lastSyncAt: 1_000 });
    t.queue.markUnreachable();
    t.queue.noteAnswer(2_000);
    expect(t.queue.getState()).toMatchObject({ reachable: false, lastSyncAt: 1_000 });
    t.queue.markSynced(3_000);
    expect(t.queue.getState()).toMatchObject({ reachable: true, lastSyncAt: 3_000 });
  });

  it('a dropped connection on a send marks the server out of reach; an answer marks it back', async () => {
    const t = setup();
    t.server.setDown(true);
    await t.enqueue(round('k1'));
    expect(t.queue.getState().reachable).toBe(false);
    t.server.setDown(false);
    await t.queue.flush({ force: true });
    expect(t.queue.getState().reachable).toBe(true);
  });
});

describe('reading errors', () => {
  it('tells a dropped connection from a refusal', () => {
    expect(classifyError(new RpcError('TypeError: Failed to fetch', null, null, 0))).toBe('network');
    expect(classifyError(new TypeError('Load failed'))).toBe('network');
    expect(classifyError(new Error('idempotency_in_progress'))).toBe('busy');
    expect(classifyError(new RpcError('JWT expired', 'PGRST301', null, 401))).toBe('auth');
    expect(classifyError(new RpcError('Bad Gateway', null, null, 502))).toBe('server');
    expect(classifyError(new RpcError('Unavailable: Ćevapi', 'P0002', '[]', 400))).toBe('refused');
    expect(classifyError(new RpcError('idempotency_conflict', '23505', null, 409))).toBe('refused');
  });

  it('turns each refusal into a sentence', () => {
    const scope = { tableNumber: 7 };
    expect(conflictFor({ kind: 'order.place', scope }, new Error('This table has been freed: open it again to order')).message).toBe('Not sent: table 7 was freed.');
    expect(conflictFor({ kind: 'payment.record', scope }, new Error('This check is already closed')).code).toBe('closed');
    expect(conflictFor({ kind: 'line.void', scope }, new RpcError('You are not allowed to do this (line.void): ask a manager', '42501')).message).toBe('Not allowed: ask a manager.');
    expect(conflictFor({ kind: 'order.place', scope }, new Error('idempotency_conflict')).code).toBe('key_conflict');
  });
});

describe('the till while offline', () => {
  const intent = (kind: Intent['kind'], args: Record<string, unknown>, status: Intent['status'] = 'queued'): Intent => ({
    id: Math.random().toString(36), owner: OWNER, kind, args, label: '', scope: { checkId: 'c7' }, seq: 1, createdAt: 0, status,
    attempts: 0, nextAt: 0, serverErrors: 0, lastError: null, result: null, conflict: null, notice: null, doneAt: null,
  });

  it('owes the last known amount less this device\'s waiting payments (without tip), voids and discounts', () => {
    const waiting = [
      intent('payment.record', { amountMinor: 1200, tipMinor: 200 }),
      intent('line.void', { unitMinor: 350, quantity: 2 }),
      intent('adjustment.apply', { amountMinor: 300 }),
      intent('payment.record', { amountMinor: 9999, tipMinor: 0 }, 'conflict'),
    ];
    expect(projectedDue(5000, 'c7', waiting)).toBe(5000 - 1000 - 700 - 300);
    expect(projectedDue(5000, 'other', waiting)).toBe(5000);
    expect(projectedDue(500, 'c7', waiting)).toBe(0);
  });
});

vi.restoreAllMocks();
