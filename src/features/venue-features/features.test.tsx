import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import FeaturesPage from './FeaturesPage';
import { SwitchOnButton } from './SwitchOnButton';
import type { FeatureList, FeatureState } from './model';

const rpc = supabase.rpc as unknown as ReturnType<typeof vi.fn>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeAll(() => {
  // Radix measures its switches; jsdom has no ResizeObserver.
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
afterEach(() => { rpc.mockReset(); vi.mocked(toast.success).mockReset(); vi.mocked(toast.error).mockReset(); });

const row = (feature: string, over: Partial<FeatureState> = {}): FeatureState => ({
  feature, enabled: false, default_on: false, locked: false, locked_reason: null, locked_note: null,
  needs: [], in_use: false, usage: {}, updated_at: null, ...over,
});

const LIST: FeatureList = {
  venue_id: 'v', jurisdiction: 'ba-fbih',
  features: [
    row('waiter_ordering', { enabled: true, default_on: true, in_use: true, usage: { orders_30_days: 12 } }),
    row('shared_cart', { enabled: true, default_on: true, usage: { sent_30_days: 0, open_now: 0 } }),
    row('dayparts', { needs: ['menu_time'] }),
    row('stock_86', { enabled: true, in_use: true, usage: { counted: 3, at_zero: 1, held_off: 1 } }),
    row('crm.whatsapp', { needs: ['guest_list', 'whatsapp_number', 'live_sender'] }),
    row('card_tips', { locked: true, locked_reason: 'legal_opinion', locked_note: 'Card tips in Bosnia and Herzegovina wait for a written opinion from the tax administration.' }),
  ],
};

const wrap = (ui: ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <MemoryRouter>{ui}</MemoryRouter>
  </QueryClientProvider>,
);

/** admin_get_features answers LIST; admin_set_feature answers with `answer` (or fails). */
function server(answer: (args: Record<string, unknown>) => { data?: unknown; error?: { message: string } }) {
  rpc.mockImplementation((fn: string, args: Record<string, unknown>) => {
    if (fn === 'admin_get_features') return Promise.resolve({ data: LIST, error: null });
    const r = answer(args);
    return Promise.resolve({ data: r.data ?? null, error: r.error ?? null });
  });
}
const setCalls = () => rpc.mock.calls.filter((c) => c[0] === 'admin_set_feature').map((c) => c[1] as Record<string, unknown>);
const rowOf = (feature: string) => document.querySelector(`[data-feature="${feature}"]`) as HTMLElement;

describe('Setup → Features', () => {
  it('lists the features by group, says what each does and needs, and shows locked ones without a switch', async () => {
    server(() => ({ data: {} }));
    wrap(<FeaturesPage />);
    expect(await screen.findByRole('heading', { name: 'Features', level: 1 })).toBeTruthy();
    await screen.findByRole('heading', { name: 'Ordering', level: 2 });
    for (const title of ['Ordering', 'Menu', 'Payments', 'Guests']) expect(screen.getByRole('heading', { name: title, level: 2 })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Connections', level: 2 })).toBeNull();

    const stock = within(rowOf('stock_86'));
    expect(stock.getByRole('heading', { name: 'Stock counts' })).toBeTruthy();
    expect(stock.getByText(/sells out by itself when its count reaches 0/)).toBeTruthy();
    expect(stock.getByRole('switch', { name: 'Stock counts' }).getAttribute('aria-checked')).toBe('true');

    const dayparts = within(rowOf('dayparts'));
    expect(dayparts.getByText('Add a menu time first:')).toBeTruthy();
    expect(dayparts.getByRole('link', { name: 'Menu → Menu times' }).getAttribute('href')).toBe('/admin/menu-times');

    const wa = within(rowOf('crm.whatsapp'));
    expect(wa.getByText(/Test only for now/)).toBeTruthy();
    expect(wa.getByRole('link', { name: 'Guests → Privacy' }).getAttribute('href')).toBe('/admin/crm?tab=privacy');

    const tips = within(rowOf('card_tips'));
    expect(tips.getByText('Locked')).toBeTruthy();
    expect(tips.getByText(/written opinion from the tax administration/)).toBeTruthy();
    expect(tips.queryByRole('switch')).toBeNull();
    expect(screen.getByText('3 on')).toBeTruthy();
    expect(screen.getByText('1 locked')).toBeTruthy();
  });

  it('switches a feature on at once, with a new key for the tap', async () => {
    server((a) => ({ data: { ...row(String(a._feature)), enabled: a._enabled, changed: true } }));
    wrap(<FeaturesPage />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Menu times' }));
    await waitFor(() => expect(setCalls()).toHaveLength(1));
    expect(setCalls()[0]).toEqual({ _feature: 'dayparts', _enabled: true, _idempotency_key: expect.stringMatching(UUID) });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Switched on: Menu times.'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('switching off something in use asks first, says what changes, and Keep it on sends nothing', async () => {
    server((a) => ({ data: { ...row(String(a._feature)), enabled: a._enabled, changed: true } }));
    wrap(<FeaturesPage />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Stock counts' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Switch off stock counts?')).toBeTruthy();
    expect(within(dialog).getByText(/3 counted dishes stop selling out by their count/)).toBeTruthy();
    expect(within(dialog).getByText(/The dish its count already sold out stays sold out/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep it on' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(setCalls()).toHaveLength(0);

    fireEvent.click(screen.getByRole('switch', { name: 'Stock counts' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Switch off' }));
    await waitFor(() => expect(setCalls()).toHaveLength(1));
    expect(setCalls()[0]).toMatchObject({ _feature: 'stock_86', _enabled: false });
  });

  it('switching off something not in use does not ask', async () => {
    server((a) => ({ data: { ...row(String(a._feature)), enabled: a._enabled, changed: true } }));
    wrap(<FeaturesPage />);
    fireEvent.click(await screen.findByRole('switch', { name: 'One cart per table' }));
    await waitFor(() => expect(setCalls()).toHaveLength(1));
    expect(setCalls()[0]).toMatchObject({ _feature: 'shared_cart', _enabled: false });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('a refusal is said under the row and in a toast; Try again sends the same key; a new tap a new key', async () => {
    let fail = true;
    server((a) => (fail
      ? { error: { message: 'Only a manager of this restaurant can switch its features' } }
      : { data: { ...row(String(a._feature)), enabled: a._enabled, changed: true } }));
    wrap(<FeaturesPage />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Menu times' }));
    const alert = await within(rowOf('dayparts')).findByRole('alert');
    expect(alert.textContent).toMatch(/Could not switch it on: Only a manager of this restaurant can switch its features/);
    expect(toast.error).toHaveBeenCalledWith('Could not switch menu times on: Only a manager of this restaurant can switch its features');
    // The switch shows the server's state again.
    expect(within(rowOf('dayparts')).getByRole('switch').getAttribute('aria-checked')).toBe('false');

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(setCalls()).toHaveLength(2));
    expect(setCalls()[1]._idempotency_key).toBe(setCalls()[0]._idempotency_key);

    fail = false;
    fireEvent.click(within(rowOf('dayparts')).getByRole('switch'));
    await waitFor(() => expect(setCalls()).toHaveLength(3));
    expect(setCalls()[2]._idempotency_key).not.toBe(setCalls()[0]._idempotency_key);
    await waitFor(() => expect(within(rowOf('dayparts')).queryByRole('alert')).toBeNull());
  });

  it('says when the list cannot be loaded, and loads it again on Try again', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Sign in first' } });
    wrap(<FeaturesPage />);
    expect((await screen.findByRole('alert')).textContent).toMatch(/Could not load the features: Sign in first/);
    rpc.mockResolvedValueOnce({ data: LIST, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('switch', { name: 'Stock counts' })).toBeTruthy();
  });
});

describe('SwitchOnButton (the menu-time notices)', () => {
  it('switches the feature on with one key per tap, the same key on Try again, and says why it failed', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Only a manager of this restaurant can switch its features' } });
    wrap(<SwitchOnButton feature="stock_86" />);
    fireEvent.click(screen.getByRole('button', { name: 'Switch on' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Could not switch it on: Only a manager of this restaurant/);

    rpc.mockResolvedValueOnce({ data: { ...row('stock_86'), enabled: true, changed: true }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Switched on: Stock counts.'));
    const calls = setCalls();
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual({ _feature: 'stock_86', _enabled: true, _idempotency_key: expect.stringMatching(UUID) });
    expect(calls[1]._idempotency_key).toBe(calls[0]._idempotency_key);
    expect(screen.queryByRole('alert')).toBeNull();

    rpc.mockResolvedValueOnce({ data: { ...row('stock_86'), enabled: true, changed: false }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Switch on' }));
    await waitFor(() => expect(setCalls()).toHaveLength(3));
    expect(setCalls()[2]._idempotency_key).not.toBe(calls[0]._idempotency_key);
  });
});
