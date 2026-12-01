/**
 * The staff screens' offline parts (docs/offline.md): the band's states, the list of waiting
 * actions with each one's state and what a person can do with a refusal, the "Waiting" mark,
 * and the till's pay sheet while offline (cash kept for later, fiscal receipt after the sync).
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: vi.fn(async () => ({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' }, status: 0 })) },
}));

import OfflineBand from './OfflineBand';
import WaitingMark from './WaitingMark';
import { RpcError } from './model';
import { createOfflineRuntime, setOfflineRuntime, type OfflineRuntime } from './runtime';
import { memoryDb } from './store';
import PaySheet from '@/features/till/PaySheet';
import type { TillCheck, TillSettings } from '@/features/till/api';

let online = true;
let rt: OfflineRuntime;
let server: { down: boolean; refuse: Map<string, Error>; sent: string[] };

function goOffline(value: boolean) {
  online = !value;
  act(() => { window.dispatchEvent(new Event(value ? 'offline' : 'online')); });
}

const wrap = (ui: ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>
);

const round = (id: string, table = 7, items = 2) => ({
  id, kind: 'order.place' as const, label: `Table ${table} · ${items} items`,
  args: {
    checkId: `c${table}`, guestLabel: null, expectedTotalMinor: 2400, lineTotalsMinor: [1800, 600],
    items: [{ menu_item_id: 'burger', quantity: 1 }, { menu_item_id: 'cevapi', quantity: 1 }],
  },
  scope: { checkId: `c${table}`, tableNumber: table },
});

beforeEach(() => {
  online = true;
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
  server = { down: false, refuse: new Map(), sent: [] };
  const send = async (intent: { id: string }) => {
    if (server.down) throw new RpcError('TypeError: Failed to fetch', null, null, 0);
    const refusal = server.refuse.get(intent.id);
    if (refusal) throw refusal;
    server.sent.push(intent.id);
    return { result: { ok: true } };
  };
  rt = createOfflineRuntime({ db: Promise.resolve(memoryDb()), senders: { 'order.place': send, 'payment.record': send, 'kds.bump': send }, wireEvents: true });
  setOfflineRuntime(rt);
  rt.queue.setOwner('zelena-basta|amra');
});

afterEach(() => {
  rt.dispose();
  setOfflineRuntime(null);
});

describe('the offline band', () => {
  it('draws nothing while all is well', async () => {
    render(wrap(<OfflineBand device="phone" />));
    await act(async () => { await rt.ready; });
    expect(document.querySelector('[data-offline-band]')).toBeNull();
  });

  it('offline: says so at once, with the last sync and how the phone keeps working', async () => {
    render(wrap(<OfflineBand device="phone" />));
    await act(async () => { await rt.ready; });
    rt.queue.markSynced(new Date(2026, 10, 30, 21, 4).getTime());
    goOffline(true);
    const band = await screen.findByRole('alert');
    expect(band).toHaveTextContent('Offline');
    expect(band).toHaveTextContent('Last sync 21:04.');
    expect(band).toHaveTextContent('kept on this phone and sent in order when the connection is back');
    expect(band.getAttribute('data-offline-band')).toBe('offline');
  });

  it('counts the actions waiting, and lists each one marked "Waiting" until the server has it', async () => {
    render(wrap(<OfflineBand device="till" />));
    goOffline(true);
    await act(async () => {
      await rt.queue.enqueue(round('k1'));
      await rt.queue.enqueue(round('k2', 8, 1));
      await rt.queue.enqueue({ ...round('k3'), kind: 'payment.record', label: 'Table 7 · 24.00 KM cash' });
    });
    expect(await screen.findByText('Offline: 3 actions waiting')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('kept on this till');
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    const list = await screen.findByRole('list', { name: 'Saved actions' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((r) => r.querySelector('p')?.textContent)).toEqual(['Table 7 · 2 items', 'Table 8 · 1 items', 'Table 7 · 24.00 KM cash']);
    for (const row of rows) expect(row).toHaveTextContent('Waiting');
    expect(screen.getByRole('button', { name: 'Sends by itself when the connection is back' })).toBeDisabled();
  });

  it('back online: sends them in order, then goes quiet', async () => {
    render(wrap(<OfflineBand device="phone" />));
    goOffline(true);
    await act(async () => { await rt.queue.enqueue(round('k1')); await rt.queue.enqueue(round('k2')); });
    expect(await screen.findByText('Offline: 2 actions waiting')).toBeInTheDocument();
    goOffline(false);
    await act(async () => { await rt.queue.idle(); });
    await waitFor(() => expect(document.querySelector('[data-offline-band]')).toBeNull());
    expect(server.sent).toEqual(['k1', 'k2']);
  });

  it('the server out of reach while the phone says online: "No connection to the server", trying by itself', async () => {
    server.down = true;
    render(wrap(<OfflineBand device="tablet" />));
    await act(async () => { await rt.queue.enqueue(round('k1')); await rt.queue.idle(); });
    expect(await screen.findByText('No connection to the server: 1 action waiting')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Trying again by itself.');
  });

  it('the server out of reach with nothing waiting still says so, with the last sync (cafe Wi-Fi up, internet down)', async () => {
    render(wrap(<OfflineBand device="till" />));
    await act(async () => { await rt.ready; });
    rt.queue.markSynced(new Date(2026, 10, 30, 20, 58).getTime());
    act(() => { rt.queue.markUnreachable(); });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No connection to the server');
    expect(alert).toHaveTextContent('Last sync 20:58.');
    act(() => { rt.queue.markSynced(); });
    await waitFor(() => expect(document.querySelector('[data-offline-band]')).toBeNull());
  });

  it('a refused action stays until a person decides: the reason, "Send without it", "Discard"', async () => {
    server.refuse.set('k1', new RpcError('Unavailable: Ćevapi', 'P0002', '["cevapi"]', 400));
    render(wrap(<OfflineBand device="phone" />));
    await act(async () => { await rt.queue.enqueue(round('k1')); await rt.queue.idle(); });
    expect(await screen.findByText('1 action needs a look')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    const row = (await screen.findAllByRole('listitem')).find((li) => li.getAttribute('data-offline-intent') === 'conflict')!;
    expect(row).toHaveTextContent('Not sent');
    expect(row).toHaveTextContent('Not sent: Ćevapi is sold out.');
    expect(within(row).getByRole('button', { name: 'Send without it' })).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(rt.queue.getState().items).toEqual([]));
  });

  it('a browser that cannot keep the queue through a reload says so', async () => {
    rt.queue.setDurable(false);
    render(wrap(<OfflineBand device="phone" />));
    goOffline(true);
    await act(async () => { await rt.queue.enqueue(round('k1')); });
    expect(await screen.findByRole('alert')).toHaveTextContent('do not reload until they are sent');
  });
});

describe('the waiting mark', () => {
  it('says "Waiting" in words, with what it means on hover', () => {
    render(<WaitingMark label="Ready · waiting" />);
    const mark = screen.getByText('Ready · waiting');
    expect(mark.closest('[data-offline-waiting]')).toHaveAttribute('title', 'Saved on this device. Sent when the connection is back.');
  });
});

describe('the till\'s pay sheet offline', () => {
  const check = {
    check_id: 'c7', table_id: 't7', table_number: 7, opened_at: '2026-11-30T20:00:00Z', status: 'open', guest_name: null,
    orders: [{ id: 'o1', order_code: '12', status: 'served', created_at: '2026-11-30T20:05:00Z', payment_status: 'unpaid',
      lines: [{ id: 'l1', order_id: 'o1', check_id: 'c7', menu_item_id: 'burger', name: 'House Burger', quantity: 2, unit_price_minor: 1200,
        line_total_minor: 2400, modifiers: [], components: null, station: 'kitchen', status: 'served', notes: null, guest_label: null, added_via: 'waiter', voided_quantity: 0 }] }],
    adjustments: [], payments: [], gross_minor: 2400, adjustments_minor: 0, paid_minor: 0, due_minor: 2400, currency: 'BAM',
  } as unknown as TillCheck;
  const settings = (jurisdiction: TillSettings['jurisdiction']): TillSettings => ({ jurisdiction, requireFiscalNumber: false, currency: 'BAM', cardTips: false, tillOn: false });

  it('keeps a cash payment on the till with the key made at the tap, says the receipt comes after the sync, and owes nothing more here', async () => {
    goOffline(true);
    const paid = vi.fn();
    render(wrap(<PaySheet check={check} settings={settings('hr')} onPaid={paid} />));
    expect(screen.getByText(/only cash can be recorded/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Card' })).toBeDisabled();
    expect(screen.getByText('The fiscal receipt is issued once the payment is recorded, after the sync.')).toBeInTheDocument();
    const save = screen.getByRole('button', { name: /^Save 24\.00\s.*cash · sent when back online$/ });
    await act(async () => { fireEvent.click(save); });
    await waitFor(() => expect(paid).toHaveBeenCalledWith(0));
    const [kept] = rt.queue.getState().items;
    expect(kept).toMatchObject({ kind: 'payment.record', status: 'queued', args: { checkId: 'c7', method: 'cash', amountMinor: 2400, tipMinor: 0 } });
    expect(kept.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('in FBiH the venue\'s fiscal device issues the receipt, with or without the internet', () => {
    goOffline(true);
    render(wrap(<PaySheet check={check} settings={settings('ba-fbih')} onPaid={() => undefined} />));
    expect(screen.getByText('Ring the sale up on the fiscal device as usual: it works without the internet.')).toBeInTheDocument();
  });

  it('with no fiscal path, says the cash is kept and recorded later', () => {
    goOffline(true);
    render(wrap(<PaySheet check={check} settings={settings('none')} onPaid={() => undefined} />));
    expect(screen.getByText('Saved on this till. It is recorded when the connection is back.')).toBeInTheDocument();
  });

  it('counts this device\'s waiting payment: the same money is not offered twice', async () => {
    goOffline(true);
    await act(async () => {
      await rt.queue.enqueue({
        id: 'pay-1', kind: 'payment.record', label: 'Table 7 · 10.00 cash', scope: { checkId: 'c7', tableNumber: 7 },
        args: { checkId: 'c7', method: 'cash', amountMinor: 1000, tipMinor: 0, allocations: null, fiscalReceiptNumber: null },
      });
    });
    render(wrap(<PaySheet check={check} settings={settings('ba-fbih')} onPaid={() => undefined} />));
    expect(await screen.findByRole('button', { name: /^Save 14\.00\s.*cash · sent when back online$/ })).toBeInTheDocument();
  });

  it('online it records as before, straight away', async () => {
    render(wrap(<PaySheet check={check} settings={settings('ba-fbih')} onPaid={() => undefined} />));
    expect(screen.getByRole('button', { name: /^Record 24\.00\s.*Cash$/ })).toBeEnabled();
    expect(screen.queryByText(/only cash can be recorded/)).toBeNull();
  });
});
