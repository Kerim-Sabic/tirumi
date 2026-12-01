import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useLanguageStore } from '@/lib/i18n';
import type { DeliveryBoard, DeliveryOrder } from './model';

const api = vi.hoisted(() => ({
  board: null as DeliveryBoard | null,
  ack: vi.fn(),
  retry: vi.fn(),
  handover: vi.fn(),
  map: vi.fn(),
}));

vi.mock('./api', () => ({
  DELIVERY_KEYS: { all: ['delivery'], board: () => ['delivery', 'board'] },
  useDeliveryBoard: () => ({ data: api.board, isLoading: false, isFetching: false, error: null }),
  useDeliveryAck: () => ({ mutateAsync: api.ack, isPending: false }),
  useDeliveryRetry: () => ({ mutateAsync: api.retry, isPending: false }),
  useDeliveryHandover: () => ({ mutateAsync: api.handover, isPending: false }),
  useMapItem: () => ({ mutateAsync: api.map, isPending: false }),
  useDishChoices: () => ({ data: [{ id: 'd-burger', name: 'House Burger' }, { id: 'd-soup', name: 'Lentil Soup' }] }),
}));
vi.mock('@/lib/kitchen-sounds', () => ({ playWaiterCallAlert: vi.fn(), useReminderChime: vi.fn(), vibrate: vi.fn() }));
vi.mock('@/lib/staff-sound', () => ({ useStaffSound: () => ({ soundOn: false }) }));

const { DeliveryCounter } = await import('./DeliveryCounter');
const { default: DeliveryAlarmBar } = await import('./DeliveryAlarmBar');
const { default: DeliveryWaiterLink } = await import('./DeliveryWaiterLink');
const { DeliveryKitchenLabel } = await import('./kitchen');

const order = (over: Partial<DeliveryOrder> = {}): DeliveryOrder => ({
  id: 'e-1', channel: 'wolt', external_order_id: 'w-1', display_code: '4F2A', state: 'ordered_in_kitchen', attention_reason: null, attention_detail: null,
  attention_since: null, acknowledged_at: null, order_type: 'instant', pickup_eta: '2026-12-04T11:40:00Z', fire_at: null, order_id: 'o-1', check_id: 'c-1',
  order_code: '052', order_status: 'pending', own_delivery: false, guest_name: 'Frank L', guest_phone: null, delivery_address: null, currency: 'BAM',
  items_minor: 3700, merchant_discount_minor: 300, owed_minor: 3400, platform_discount_minor: 0, fee_minor: 0, tip_minor: 0,
  lines: [{ name: 'House Burger', quantity: 2, unit_price_minor: 1850, notes: null, mapped: true, external_id: null }],
  platform_status: null, received_at: '2026-12-04T11:00:00Z', ready_at: null, handed_over_at: null, created_at: '2026-12-04T11:00:00Z', ...over,
});

const board = (orders: DeliveryOrder[], over: Partial<DeliveryBoard> = {}): DeliveryBoard => ({
  enabled: true, venue_id: 'v', now: '2026-12-04T11:00:00Z', attention: orders.filter((o) => o.attention_reason && !o.acknowledged_at).length, orders, ...over,
});

function wrap(node: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}><MemoryRouter initialEntries={['/waiter']}>{node}</MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  useLanguageStore.setState({ locale: 'en' });
  api.ack.mockReset().mockResolvedValue({});
  api.retry.mockReset().mockResolvedValue({});
  api.handover.mockReset().mockResolvedValue({});
  api.map.mockReset().mockResolvedValue({ released: 1 });
});
afterEach(cleanup);

describe('the counter list', () => {
  it('groups by channel, puts what needs a person first, and says what happened in one sentence', () => {
    api.board = board([
      order({ id: 'a', display_code: 'A1' }),
      order({ id: 'b', display_code: 'B2', state: 'needs_attention', attention_reason: 'unavailable', attention_detail: { unavailable: [{ name: 'Lentil Soup' }] } }),
      order({ id: 'c', channel: 'phone', display_code: 'P3', guest_name: 'Ana' }),
    ]);
    wrap(<DeliveryCounter />);
    const wolt = screen.getByTestId('delivery-section-wolt');
    const cards = within(wolt).getAllByTestId('delivery-order');
    expect(cards.map((c) => c.getAttribute('data-code'))).toEqual(['B2', 'A1']);
    expect(cards[0].getAttribute('data-alarm')).toBe('true');
    expect(within(cards[0]).getByTestId('delivery-alarm-text').textContent).toContain('Lentil Soup is sold out or short. The order is in the kitchen anyway.');
    expect(within(screen.getByTestId('delivery-section-phone')).getByText('PHONE', { selector: '[data-testid="delivery-channel"]' })).toBeTruthy();
    expect(screen.getByTestId('delivery-attention').textContent).toContain('1 delivery order needs you');
  });

  it('"Got it" acknowledges the row, and the order itself is not touched', async () => {
    api.board = board([order({ id: 'b', state: 'needs_attention', attention_reason: 'cancelled_by_platform' })]);
    wrap(<DeliveryCounter />);
    fireEvent.click(screen.getByTestId('delivery-ack'));
    await waitFor(() => expect(api.ack).toHaveBeenCalledWith({ id: 'b' }));
    expect(api.retry).not.toHaveBeenCalled();
    expect(api.handover).not.toHaveBeenCalled();
  });

  it('hands over only when the kitchen has marked the order ready, and says it records no payment', async () => {
    api.board = board([order({ id: 'p', order_status: 'pending' }), order({ id: 'r', channel: 'glovo', state: 'ready', order_status: 'ready' })]);
    wrap(<DeliveryCounter />);
    expect(within(screen.getByTestId('delivery-section-wolt')).queryByTestId('delivery-handover')).toBeNull();
    expect(within(screen.getByTestId('delivery-section-wolt')).getByText('Waiting for the kitchen to mark it ready')).toBeTruthy();
    fireEvent.click(within(screen.getByTestId('delivery-section-glovo')).getByTestId('delivery-handover'));
    await waitFor(() => expect(api.handover).toHaveBeenCalledWith({ id: 'r' }));
    expect(screen.queryByText(/take payment|receipt issued/i)).toBeNull();
  });

  it('matches a dish a person picks: never by name, and only for a line that came with a platform dish id', async () => {
    api.board = board([order({
      id: 'm', state: 'needs_mapping', attention_reason: 'unmapped_lines', order_id: null,
      attention_detail: { unmapped: [{ name: 'Margherita', quantity: 2, external_id: 'sku-9' }] },
      lines: [
        { name: 'Margherita', quantity: 2, unit_price_minor: 1200, notes: null, mapped: false, external_id: 'sku-9' },
        { name: 'Mystery', quantity: 1, unit_price_minor: 100, notes: null, mapped: false, external_id: null },
      ],
    })]);
    wrap(<DeliveryCounter />);
    expect(screen.getAllByTestId('delivery-map-line')).toHaveLength(1);
    const save = screen.getByTestId('delivery-map-save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('delivery-map-select'), { target: { value: 'd-burger' } });
    fireEvent.click(save);
    await waitFor(() => expect(api.map).toHaveBeenCalledWith({ channel: 'wolt', externalId: 'sku-9', menuItemId: 'd-burger' }));
    expect(screen.getByTestId('delivery-retry')).toBeTruthy();
  });

  it('is off: says so, and an empty list says no platform is connected', () => {
    api.board = board([], { enabled: false });
    wrap(<DeliveryCounter />);
    expect(screen.getByTestId('delivery-off').textContent).toContain('switched off');
    cleanup();
    api.board = board([]);
    wrap(<DeliveryCounter />);
    expect(screen.getByText(/No platform is connected in this version/)).toBeTruthy();
  });

  it('shows the owed amount with its note and never a "paid" state', () => {
    api.board = board([order()]);
    wrap(<DeliveryCounter />);
    fireEvent.click(screen.getByLabelText('Show details'));
    const d = screen.getByTestId('delivery-details');
    expect(d.textContent).toContain('Owed by the platform');
    expect(d.textContent).toContain('34.00 KM');
    expect(d.textContent).toContain('Not collected: nothing is paid here.');
  });

  it('speaks Bosnian and Arabic (right to left), with brand names left alone', () => {
    api.board = board([order({ channel: 'phone' })]);
    useLanguageStore.setState({ locale: 'bs' });
    const bs = wrap(<DeliveryCounter />);
    expect(screen.getByTestId('delivery-counter').getAttribute('dir')).toBe('ltr');
    expect(within(screen.getByTestId('delivery-section-phone')).getByText('TELEFON', { selector: '[data-testid="delivery-channel"]' })).toBeTruthy();
    expect(screen.getByText('U kuhinji')).toBeTruthy();
    bs.unmount();
    useLanguageStore.setState({ locale: 'ar' });
    api.board = board([order({ channel: 'wolt' })]);
    wrap(<DeliveryCounter />);
    expect(screen.getByTestId('delivery-counter').getAttribute('dir')).toBe('rtl');
    expect(within(screen.getByTestId('delivery-section-wolt')).getByText('WOLT', { selector: '[data-testid="delivery-channel"]' })).toBeTruthy();
    expect(screen.getByText('في المطبخ')).toBeTruthy();
  });
});

describe('the alarm bar', () => {
  it('names the order and what happened, and says nothing while no row needs anyone', () => {
    api.board = board([order()]);
    const { container } = wrap(<DeliveryAlarmBar screen="kitchen" />);
    expect(container.textContent).toBe('');
    cleanup();
    api.board = board([
      order({ id: 'x', channel: 'glovo', display_code: 'G9', state: 'needs_attention', attention_reason: 'cancelled_by_platform', attention_since: '2026-12-04T11:01:00Z' }),
      order({ id: 'y', display_code: 'W1', state: 'needs_attention', attention_reason: 'menu_only', attention_since: '2026-12-04T11:02:00Z' }),
      order({ id: 'z', display_code: 'W2', state: 'needs_attention', attention_reason: 'kitchen_failed', attention_since: '2026-12-04T11:03:00Z' }),
    ]);
    wrap(<DeliveryAlarmBar screen="kitchen" />);
    const rows = screen.getAllByTestId('delivery-alarm');
    expect(rows.map((r) => r.getAttribute('data-code'))).toEqual(['G9', 'W1']);
    expect(rows[0].textContent).toContain('GLOVO order #G9 needs you');
    expect(rows[0].textContent).toContain('Cancelled by the platform.');
    expect(screen.getByText('and 1 more')).toBeTruthy();
    expect(screen.getByTestId('delivery-alarm-bar').getAttribute('data-screen')).toBe('kitchen');
  });

  it('an acknowledged row is not an alarm', () => {
    api.board = board([order({ state: 'ordered_in_kitchen', attention_reason: 'unavailable', acknowledged_at: '2026-12-04T11:05:00Z' })]);
    const { container } = wrap(<DeliveryAlarmBar screen="waiter" />);
    expect(container.textContent).toBe('');
  });
});

describe('the waiter link', () => {
  it('shows the open count, red when something needs someone; nothing when off and empty', () => {
    api.board = board([order(), order({ id: 'b', state: 'needs_attention', attention_reason: 'unavailable' })]);
    const { container } = wrap(<DeliveryWaiterLink />);
    const link = screen.getByTestId('waiter-delivery-link');
    expect(link.getAttribute('aria-label')).toBe('Delivery orders: 2 open, 1 need you');
    expect(link.querySelector('span.bg-destructive')?.textContent).toBe('2');
    cleanup();
    api.board = board([], { enabled: false });
    const off = wrap(<DeliveryWaiterLink />);
    expect(off.container.textContent).toBe('');
    expect(container).toBeTruthy();
  });
});

describe('the kitchen card label', () => {
  it('shows the channel, the platform code, the name and the time instead of a table', () => {
    wrap(<DeliveryKitchenLabel delivery={{ channel: 'wolt', code: '4F2A', name: 'Frank L', time: '12:40' }} />);
    const label = screen.getByTestId('kitchen-delivery');
    expect(label.getAttribute('data-channel')).toBe('wolt');
    expect(label.textContent).toContain('WOLT');
    expect(label.textContent).toContain('#4F2A');
    expect(label.textContent).toContain('Frank L');
    expect(label.textContent).toContain('12:40');
    expect(label.textContent).not.toMatch(/Table/);
  });
});
