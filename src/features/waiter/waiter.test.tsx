/**
 * Workstream B's modules that are not the pad's rules (model.test.ts) or the sync engine
 * (src/lib/shared-cart.test.ts): the API wrappers' shapes, the menu as the pad lists it, the
 * guest's words in three languages, "another round" into a guest's cart, and the two things a
 * guest sees on the tab (the table's cart and "another round").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc, from: vi.fn() } }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), toasts) }));

import { useCartStore } from '@/lib/cart-store';
import { useLanguageStore } from '@/lib/i18n';
import { __resetSharedCart, useSharedCart } from '@/lib/shared-cart';
import {
  anotherRound, guestCartPlace, openCheck, placeStaffOrder, refusedItemIds, tableTab, WaiterApiError,
  type CartViewLine, type GuestCartView, type Round,
} from './api';
import AnotherRound from './AnotherRound';
import { addRoundToCart } from './round-to-cart';
import { TABLE_STRINGS, tableText } from './strings';
import TableCart from './TableCart';
import { buildPadItems } from './useOrderMenu';

const answer = (data: unknown) => rpc.mockResolvedValueOnce({ data, error: null });
const refuse = (message: string, code = 'P0001', details: string | null = null) => rpc.mockResolvedValueOnce({ data: null, error: { message, code, details } });

beforeEach(() => {
  rpc.mockReset();
  Object.values(toasts).forEach((t) => t.mockReset());
  localStorage.clear();
  __resetSharedCart();
  useLanguageStore.setState({ locale: 'en' });
  useCartStore.setState({ items: [], sessionId: 'S', sessionToken: 'tok', guestName: 'Amina', checkoutKey: null, lastOrderTime: null, unavailableIds: [] });
});
afterEach(cleanup);

describe('the API wrappers', () => {
  it('pass the arguments the functions are declared with', async () => {
    answer({ check_id: 'c1', opened: true });
    await openCheck('table-1', 4, 'key-open-1');
    expect(rpc).toHaveBeenLastCalledWith('staff_open_check', { _table_id: 'table-1', _covers: 4, _idempotency_key: 'key-open-1' });

    answer({ order_id: 'o1' });
    await placeStaffOrder('c1', [{ menu_item_id: 'beer', quantity: 2 }], 'key-order-1', 'Guest 1');
    expect(rpc).toHaveBeenLastCalledWith('staff_place_order', {
      _check_id: 'c1', _items: [{ menu_item_id: 'beer', quantity: 2 }], _idempotency_key: 'key-order-1', _guest_label: 'Guest 1' });

    answer({ status: 'placed' });
    await guestCartPlace({ sessionId: 'S', sessionToken: 'tok', clientId: 'phone', clientTag: 'aaaaaaaa-aaaa' }, 'order-key', 'Amina');
    expect(rpc).toHaveBeenLastCalledWith('guest_cart_place', {
      _session_id: 'S', _session_token: 'tok', _client_id: 'phone', _client_tag: 'aaaaaaaa-aaaa',
      _client_order_id: 'order-key', _guest_name: 'Amina', _payment_method: 'cash' });

    answer({ lines: [] });
    await anotherRound('c1', { sessionToken: 'tok' });
    expect(rpc).toHaveBeenLastCalledWith('another_round', { _check_id: 'c1', _from_order_id: null, _session_token: 'tok' });
    answer({ lines: [] });
    await anotherRound('c1', { fromOrderId: 'o9' });
    expect(rpc).toHaveBeenLastCalledWith('another_round', { _check_id: 'c1', _from_order_id: 'o9', _session_token: null });
  });

  it('raise what the server said, with the dishes it named', async () => {
    refuse('Unavailable: Aperol Spritz', 'P0002', '["spritz-id"]');
    const err = await placeStaffOrder('c1', [], 'key').then(() => null, (e) => e);
    expect(err).toBeInstanceOf(WaiterApiError);
    expect(err.message).toBe('Unavailable: Aperol Spritz');
    expect(refusedItemIds(err)).toEqual(['spritz-id']);
    expect(refusedItemIds({ code: 'P0002', details: 'not json' })).toEqual([]);
    expect(refusedItemIds({ code: 'P0001', details: '["x"]' })).toEqual([]);
    expect(refusedItemIds({ code: 'P0002', details: '{"a":1}' })).toEqual([]);
    expect(refusedItemIds(null)).toEqual([]);
  });

  it('read the tab from a server with or without the new parts', async () => {
    answer({ orders: [{ id: 'o1' }], bill_request: null, members: ['Amina'] });
    expect(await tableTab('S', 'tok')).toEqual({
      orders: [{ id: 'o1' }], bill_request: null, members: ['Amina'], cart: null, payments: [], totals: null, currency: 'BAM', opened_via: 'guest' });
    answer(null);
    expect((await tableTab('S', 'tok')).orders).toEqual([]);
    answer({ orders: [], members: [], cart: { lines: [] }, payments: [{ method: 'cash' }], totals: { due_minor: 5 }, currency: 'EUR', opened_via: 'waiter' });
    expect(await tableTab('S', 'tok')).toMatchObject({ cart: { lines: [] }, payments: [{ method: 'cash' }], totals: { due_minor: 5 }, currency: 'EUR', opened_via: 'waiter' });
  });
});

describe('the menu as the pad lists it', () => {
  const data = {
    categories: [{ id: 'drinks', name: 'Drinks', sort_order: 2 }, { id: 'food', name: 'Food', sort_order: 1 }],
    subcategories: [
      { id: 'coffee', category_id: 'drinks', name: 'Coffee', sort_order: 1 },
      { id: 'burgers', category_id: 'food', name: 'Burgers', sort_order: 1 },
    ],
    items: [
      { id: 'latte', name: 'Latte', name_bs: null, subcategory_id: 'coffee', sort_order: 2, station: 'bar', price: 4.5, is_available: true },
      { id: 'espresso', name: 'Espresso', name_bs: null, subcategory_id: 'coffee', sort_order: 1, station: 'bar', price: 3, is_available: false },
      { id: 'burger', name: 'Burger', name_bs: 'Burger', subcategory_id: 'burgers', sort_order: 1, station: 'kitchen', price: '18.00',
        sale_kind: 'percent', sale_value: 50, is_available: true },
      { id: 'bowl', name: 'Bowl', name_bs: null, subcategory_id: 'burgers', sort_order: 2, price: 12, is_available: true },
      { id: 'deal', name: 'Lunch deal', name_bs: null, subcategory_id: 'burgers', sort_order: 3, price: 15, is_available: true },
      { id: 'gone', name: 'Old dish', name_bs: null, subcategory_id: 'burgers', sort_order: 0, price: 1, is_available: true, deleted_at: '2026-01-01' },
      { id: 'orphan', name: 'No section', name_bs: null, subcategory_id: null, sort_order: 0, price: 1, is_available: true },
    ],
    options: {
      items: { latte: ['size'], bowl: ['protein'] },
      groups: [
        { id: 'size', name: 'Size', name_bs: null, name_ar: null, min_select: 1, max_select: 1, sort_order: 1,
          options: [{ id: 'regular', name: 'Regular', name_bs: null, name_ar: null, price_delta_minor: 0, is_default: true, max_quantity: 1, is_removal: false }] },
        { id: 'protein', name: 'Protein', name_bs: null, name_ar: null, min_select: 1, max_select: 1, sort_order: 2,
          options: [{ id: 'tofu', name: 'Tofu', name_bs: null, name_ar: null, price_delta_minor: 0, is_default: false, max_quantity: 1, is_removal: false }] },
      ],
    },
  };

  it('is in the menu\'s order, with today\'s price, what can be ordered, and which dish asks first', () => {
    const items = buildPadItems(data as never, (id) => id === 'deal');
    expect(items.map((i) => i.id)).toEqual(['burger', 'bowl', 'deal', 'espresso', 'latte']);
    expect(items.map((i) => i.sort)).toEqual([0, 1, 2, 3, 4]);
    const by = Object.fromEntries(items.map((i) => [i.id, i]));
    // On sale at half price.
    expect(by.burger).toMatchObject({ price_minor: 900, category_name: 'Food', station: 'kitchen', has_options: false, must_choose: false, orderable: true });
    // A required group with a default: a tap adds it as it comes; a long press opens the picker.
    expect(by.latte).toMatchObject({ price_minor: 450, station: 'bar', has_options: true, must_choose: false });
    // A required group with no default, and a combo with a choice: a tap opens the sheet.
    expect(by.bowl).toMatchObject({ has_options: true, must_choose: true, station: 'kitchen' });
    expect(by.deal).toMatchObject({ has_options: true, must_choose: true });
    expect(by.espresso.orderable).toBe(false);
  });

  it('shows a dish outside its daypart or out of portions (workstream D) as not available', () => {
    const state = (id: string, reason: 'daypart' | 'stock') => [id, {
      menu_item_id: id, orderable: false, reason, until: null, available_from: reason === 'daypart' ? '2099-01-01T07:00:00Z' : null,
      remaining: reason === 'stock' ? 0 : null, low_stock: false, on_daily_menu: false,
    }] as const;
    const items = buildPadItems(data as never, () => false, new Date(), new Map([state('burger', 'daypart'), state('latte', 'stock')]));
    const by = Object.fromEntries(items.map((i) => [i.id, i.orderable]));
    expect(by).toMatchObject({ burger: false, latte: false, bowl: true });
  });
});

describe('the guest\'s words', () => {
  it('exist in all three languages, with the same placeholders', () => {
    for (const [key, entry] of Object.entries(TABLE_STRINGS)) {
      const marks = (text: string) => (text.match(/\{[a-z]+\}/g) ?? []).sort().join();
      expect(entry.bs, key).toBeTruthy();
      expect(entry.ar, key).toBeTruthy();
      expect(marks(entry.bs), key).toBe(marks(entry.en));
      expect(marks(entry.ar), key).toBe(marks(entry.en));
    }
  });

  it('fill their placeholders', () => {
    expect(tableText('sent', 'en', { code: '042' })).toBe('Sent to the kitchen · order 042');
    expect(tableText('already_sent', 'bs', { name: 'Kenan', code: '042' })).toBe('Već poslano (Kenan) · narudžba 042');
    expect(tableText('pill', 'ar', { n: 3 })).toContain('3');
  });
});

const roundLine = (over: Partial<Round['lines'][number]> & { line: Round['lines'][number]['line']; name: string }): Round['lines'][number] => ({
  name_bs: null, name_ar: null, quantity: 1, unit_price_minor: 400, modifiers: [], components: null, ...over,
});

describe('another round into a guest\'s cart', () => {
  it('adds each drink as many times as it was ordered, with its options, and leaves a combo to be chosen again', () => {
    const { added, skipped } = addRoundToCart({
      lines: [
        roundLine({ line: { menu_item_id: 'beer', quantity: 2 }, name: 'Draught Beer', quantity: 2 }),
        roundLine({ line: { menu_item_id: 'latte', quantity: 1, modifiers: [{ option_id: 'large', quantity: 1 }] }, name: 'Latte', unit_price_minor: 550,
          modifiers: [{ group_id: 'g', group_name: 'Size', option_id: 'large', name: 'Large', name_bs: null, name_ar: null, quantity: 1, price_delta_minor: 100 as never }] }),
        roundLine({ line: { menu_item_id: 'deal', quantity: 1, choices: [{ slot_id: 's', item_id: 'beer' }] }, name: 'Lunch deal' }),
      ],
    });
    expect(added.map((l) => l.name)).toEqual(['Draught Beer', 'Latte']);
    expect(skipped.map((l) => l.name)).toEqual(['Lunch deal']);
    const items = useCartStore.getState().items;
    expect(items.map((i) => [i.name, i.quantity, i.price, i.modifiers?.map((m) => m.name)])).toEqual([
      ['Draught Beer', 2, 4, undefined], ['Latte', 1, 5.5, ['Large']]]);
  });
});

function renderWith(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/tab?table=7']}>{node}</MemoryRouter></QueryClientProvider>);
}

const cartLine = (over: Partial<CartViewLine>): CartViewLine => ({
  client_line_id: 'c1', menu_item_id: 'burger', quantity: 1, notes: null, guest_label: 'Amina', mine: true, by: 'guest',
  name: 'Garden Burger', name_bs: 'Garden burger', name_ar: null, unit_price_minor: 1800, line_total_minor: 1800, modifiers: [], components: null,
  problem: null, line: { menu_item_id: 'burger', quantity: 1, client_line_id: 'c1' }, updated_at: '', ...over,
});
const cartView = (lines: CartViewLine[], over: Partial<GuestCartView> = {}): GuestCartView => ({
  check_id: 'S', rev: 1, lines, count: lines.reduce((n, l) => n + l.quantity, 0), total_minor: lines.reduce((n, l) => n + (l.line_total_minor ?? 0), 0),
  currency: 'BAM', last_order: null, enabled: true, hold: null, ...over,
});
const slotProps = { sessionId: 'S', sessionToken: 'tok', lang: 'en' as const };

describe('the table\'s cart on the guest\'s tab', () => {
  it('shows nothing while the cart is empty, unknown or switched off', () => {
    const { container, rerender } = renderWith(<TableCart {...slotProps} />);
    expect(container.querySelector('[data-table-cart]')).toBeNull();
    useSharedCart.setState({ cart: cartView([]) });
    rerender(<QueryClientProvider client={new QueryClient()}><MemoryRouter><TableCart {...slotProps} /></MemoryRouter></QueryClientProvider>);
    expect(container.querySelector('[data-table-cart]')).toBeNull();
    useSharedCart.setState({ cart: cartView([cartLine({})], { enabled: false }) });
    expect(container.querySelector('[data-table-cart]')).toBeNull();
  });

  it('lists every line with who added it, its options and the total, and sends for the whole table', async () => {
    useSharedCart.setState({ cart: cartView([
      cartLine({}),
      cartLine({ client_line_id: 'c2', menu_item_id: 'latte', name: 'Latte', name_bs: null, quantity: 2, mine: false, guest_label: 'Kenan',
        unit_price_minor: 550, line_total_minor: 1100, notes: 'extra hot',
        modifiers: [
          { group_id: 'g', group_name: 'Size', option_id: 'large', name: 'Large', name_bs: null, name_ar: null, quantity: 1, price_delta_minor: 100 as never },
          { group_id: 'm', group_name: 'Milk', option_id: 'cow', name: 'Cow milk', name_bs: null, name_ar: null, quantity: 1, price_delta_minor: 0 as never, is_default: true } as never,
        ] }),
      cartLine({ client_line_id: 'c3', menu_item_id: 'cola', name: 'Coca-Cola', mine: false, by: 'waiter', guest_label: null, unit_price_minor: 350, line_total_minor: 350 }),
    ]) });
    renderWith(<TableCart {...slotProps} />);
    const panel = screen.getByRole('region', { name: "On the table's cart" });
    expect(within(panel).getByText('Garden Burger')).toBeTruthy();
    expect(within(panel).getByText('You')).toBeTruthy();
    expect(within(panel).getByText('Kenan')).toBeTruthy();
    expect(within(panel).getByText('Your waiter')).toBeTruthy();
    // Workstream A's line: what was picked on purpose; the plain default is left out.
    expect(within(panel).getByText('Large')).toBeTruthy();
    expect(within(panel).queryByText('Cow milk')).toBeNull();
    expect(within(panel).getByText('extra hot')).toBeTruthy();
    expect(within(panel).getByText(/32[.,]50/)).toBeTruthy();

    // Send: this phone has nothing unsent of its own, so one call places the table's cart.
    rpc.mockImplementation(async (fn: string) => {
      if (fn === 'guest_cart_place') return { data: { status: 'placed', order_id: 'o1', order_code: '042', lines: 3, cart: cartView([], { last_order: { order_id: 'o1', order_code: '042', by: 'Amina' } }) }, error: null };
      return { data: cartView([]), error: null };
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'Send for the whole table' }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalledWith('Sent to the kitchen · order 042'));
    expect(rpc.mock.calls.some(([fn, args]) => fn === 'guest_cart_place' && args._session_id === 'S' && /^[0-9a-f]{8}-[0-9a-f]{4}-4/.test(args._client_order_id))).toBe(true);
    await waitFor(() => expect(screen.queryByRole('region', { name: "On the table's cart" })).toBeNull());
  });

  it('says so when somebody else has just sent it, and names a dish that cannot be ordered', async () => {
    useSharedCart.setState({ cart: cartView([cartLine({})]) });
    const view = renderWith(<TableCart {...slotProps} />);
    rpc.mockImplementation(async (fn: string) => (fn === 'guest_cart_place'
      ? { data: { status: 'empty', cart: cartView([], { last_order: { order_id: 'o1', order_code: '042', by: 'Kenan' } }) }, error: null }
      : { data: cartView([cartLine({})]), error: null }));
    fireEvent.click(screen.getByRole('button', { name: 'Send for the whole table' }));
    await waitFor(() => expect(toasts.info).toHaveBeenCalledWith('Already sent by Kenan · order 042'));
    view.unmount();

    // A line that is sold out is marked, and the cart cannot be sent until it is taken off.
    useSharedCart.setState({ cart: cartView([cartLine({}), cartLine({ client_line_id: 'c9', menu_item_id: 'spritz', name: 'Aperol Spritz', mine: false, guest_label: 'Kenan', problem: 'sold_out', unit_price_minor: null, line_total_minor: null })]) });
    renderWith(<TableCart {...slotProps} />);
    expect(screen.getByText('Not available right now')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Send for the whole table' }) as HTMLButtonElement).disabled).toBe(true);
    // Anyone at the table may take it off.
    rpc.mockImplementation(async () => ({ data: cartView([cartLine({})]), error: null }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Aperol Spritz' }));
    await waitFor(() => expect(rpc.mock.calls.some(([fn, args]) => fn === 'guest_cart_remove_line' && args._client_line_id === 'c9')).toBe(true));
    await waitFor(() => expect(screen.queryByText('Aperol Spritz')).toBeNull());
  });

  it('speaks the guest\'s language', () => {
    useLanguageStore.setState({ locale: 'bs' });
    useSharedCart.setState({ cart: cartView([cartLine({})]) });
    renderWith(<TableCart {...slotProps} lang="bs" />);
    expect(screen.getByRole('region', { name: 'U korpi stola' })).toBeTruthy();
    expect(screen.getByText('Garden burger')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pošalji za cijeli sto' })).toBeTruthy();
    expect(screen.getByText('Vi')).toBeTruthy();
  });
});

describe('another round on the guest\'s tab', () => {
  const tabWith = (station: 'bar' | 'kitchen') => ({
    orders: [{ id: 'o1', status: 'served', total: 8, notes: null, guest_name: null, payment_method: null, payment_status: 'unpaid', created_at: '',
      order_items: [{ id: 'l1', quantity: 2, unit_price: 4, notes: null, status: 'served', station, menu_items: { name: 'Draught Beer', name_ar: null, name_bs: null } }] }],
    bill_request: null, members: [],
  });

  it('is offered only once the table has ordered a drink', async () => {
    rpc.mockImplementation(async () => ({ data: tabWith('kitchen'), error: null }));
    const { container } = renderWith(<AnotherRound {...slotProps} />);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('guest_get_tab', { _session_id: 'S', _session_token: 'tok' }));
    expect(container.querySelector('[data-another-round]')).toBeNull();
  });

  it('puts the round in the cart and names what was left out', async () => {
    rpc.mockImplementation(async (fn: string) => (fn === 'another_round'
      ? { data: { from_order_id: 'o1', order_code: '007', drinks_only: true,
          lines: [roundLine({ line: { menu_item_id: 'beer', quantity: 2 }, name: 'Draught Beer', quantity: 2 })],
          unavailable: [{ menu_item_id: 'spritz', name: 'Aperol Spritz', name_bs: null, name_ar: null, quantity: 1, reason: 'sold_out' }] }, error: null }
      : { data: tabWith('bar'), error: null }));
    renderWith(<AnotherRound {...slotProps} />);
    fireEvent.click(await screen.findByRole('button', { name: /Another round/ }));
    await waitFor(() => expect(toasts.success).toHaveBeenCalled());
    const [message, options] = toasts.success.mock.calls[0];
    expect(message).toBe('Added to your cart: 2× Draught Beer');
    expect(options.description).toBe('Not available right now, left out: Aperol Spritz');
    expect(options.action.label).toBe('Open your cart');
    expect(useCartStore.getState().items.map((i) => [i.name, i.quantity])).toEqual([['Draught Beer', 2]]);
    expect(rpc).toHaveBeenCalledWith('another_round', { _check_id: 'S', _from_order_id: null, _session_token: 'tok' });
  });

  it('says so when nothing of the round can be had, and when the round could not be loaded', async () => {
    let fail = false;
    rpc.mockImplementation(async (fn: string) => {
      if (fn !== 'another_round') return { data: tabWith('bar'), error: null };
      if (fail) return { data: null, error: { message: 'Failed to fetch', code: null, details: null } };
      return { data: { from_order_id: 'o1', order_code: '007', drinks_only: true, lines: [],
        unavailable: [{ menu_item_id: 'spritz', name: 'Aperol Spritz', name_bs: null, name_ar: null, quantity: 2, reason: 'sold_out' }] }, error: null };
    });
    renderWith(<AnotherRound {...slotProps} />);
    fireEvent.click(await screen.findByRole('button', { name: /Another round/ }));
    await waitFor(() => expect(toasts.warning).toHaveBeenCalledWith('Nothing from the last round is available right now: 2× Aperol Spritz', expect.anything()));
    expect(useCartStore.getState().items).toEqual([]);
    fail = true;
    await waitFor(() => expect((screen.getByRole('button', { name: /Another round/ }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: /Another round/ }));
    await waitFor(() => expect(toasts.error).toHaveBeenCalledWith('Could not load the last round. Try again.'));
  });
});
