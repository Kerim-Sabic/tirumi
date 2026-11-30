import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useCartStore } from '@/lib/cart-store';
import { useLanguageStore } from '@/lib/i18n';
import { buildTicket } from '../../../supabase/functions/_shared/ticket-layout';
import type { PickupGuestView, PickupState } from './model';

const api = vi.hoisted(() => ({
  state: null as PickupState | null,
  status: null as PickupGuestView | null,
  place: vi.fn(),
}));

vi.mock('./api', () => ({
  PICKUP_KEYS: { all: ['pickup'], guest: () => ['pickup', 'guest'], status: (t: string) => ['pickup', 'status', t] },
  useGuestPickup: () => ({ data: api.state, isLoading: false }),
  usePickupStatus: () => ({ data: api.status, isLoading: false }),
  placePickupOrder: (...a: unknown[]) => api.place(...a),
}));

const { default: PickupCheckoutPage } = await import('./PickupCheckoutPage');
const { default: PickupStatusPage } = await import('./PickupStatusPage');
const { PickupKitchenLabel } = await import('./kitchen');

function wrap(node: ReactNode, path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/pickup/checkout" element={node} />
          <Route path="/pickup/order/:token" element={<PickupStatusPage />} />
          <Route path="/pickup" element={<p>menu</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const view = (over: Partial<PickupGuestView> = {}): PickupGuestView => ({
  pickup_id: 'p1', status_token: 'tok-0123456789abcdef0123', pickup_number: '047', status: 'received', scheduled: false, asap: true,
  pickup_at: '2026-12-04T11:15:00Z', slot_start: '2026-12-04T11:15:00Z', slot_end: '2026-12-04T11:30:00Z', guest_name: 'Amra',
  venue_name: 'Casa Demo', lines: [{ name: 'Latte', name_bs: 'Latte', name_ar: null, quantity: 2, modifiers: null, notes: null, line_total_minor: 900 }],
  total_minor: 900, currency: 'BAM', paid: false, created_at: '2026-12-04T11:00:00Z', ready_at: null, collected_at: null, ...over,
});

beforeEach(() => {
  useLanguageStore.setState({ locale: 'en' });
  useCartStore.setState({ items: [{ id: 'm1', menuItemId: 'm1', name: 'Latte', price: 4.5, quantity: 2 }], checkoutKey: null, unavailableIds: [] });
  localStorage.clear();
  api.place.mockReset();
  api.state = {
    enabled: true, venue_id: 'v', venue_name: 'Casa Demo', time_zone: 'Europe/Sarajevo', require_phone: true,
    asap: { available: true, ready_by: '2026-12-04T11:15:00Z' },
    slots: [
      { start: '2099-12-04T11:15:00Z', end: '2099-12-04T11:30:00Z', available: true, full: false },
      { start: '2099-12-04T11:30:00Z', end: '2099-12-04T11:45:00Z', available: false, full: true },
    ],
  };
});

describe('take-away checkout', () => {
  it('asks for what is missing before sending anything', () => {
    wrap(<PickupCheckoutPage />, '/pickup/checkout');
    fireEvent.click(screen.getByTestId('pickup-confirm'));
    expect(screen.getByText('Choose when you will collect it.')).toBeTruthy();
    expect(screen.getByText('Add your name.')).toBeTruthy();
    expect(screen.getByText('Check the phone number.')).toBeTruthy();
    expect(api.place).not.toHaveBeenCalled();
  });

  it('offers the coming days when the restaurant takes orders ahead, and sends the slot of the day picked', async () => {
    api.state = {
      ...api.state!, today: '2099-12-04', max_days_ahead: 2,
      days: [{ date: '2099-12-05', slots: [{ start: '2099-12-05T08:00:00Z', end: '2099-12-05T08:15:00Z', available: true, full: false }] }],
    };
    api.place.mockResolvedValue(view({ status_token: 'tok-ahead-0123456789abcd', scheduled: true }));
    wrap(<PickupCheckoutPage />, '/pickup/checkout');
    const days = screen.getByTestId('pickup-days');
    expect(days.textContent).toContain('Today');
    expect(days.textContent).toContain('Tomorrow');
    fireEvent.click(screen.getByRole('radio', { name: 'Tomorrow' }));
    // Tomorrow's own slot (09:00 in Sarajevo), not today's.
    fireEvent.click(screen.getByRole('radio', { name: '09:00' }));
    fireEvent.change(screen.getByTestId('pickup-name'), { target: { value: 'Amra' } });
    fireEvent.change(screen.getByTestId('pickup-phone'), { target: { value: '061 234 567' } });
    fireEvent.click(screen.getByTestId('pickup-confirm'));
    await waitFor(() => expect(api.place).toHaveBeenCalledTimes(1));
    expect(api.place.mock.calls[0][0]).toMatchObject({ pickupAt: '2099-12-05T08:00:00Z', name: 'Amra' });
  });

  it('shows no day chips when only today can be picked', () => {
    wrap(<PickupCheckoutPage />, '/pickup/checkout');
    expect(screen.queryByTestId('pickup-days')).toBeNull();
  });

  it('shows a full time as full and not pickable', () => {
    wrap(<PickupCheckoutPage />, '/pickup/checkout');
    const full = screen.getByRole('radio', { name: /Full/ });
    expect((full as HTMLButtonElement).disabled).toBe(true);
  });

  it('sends the cart with the checkout key, then opens the order\'s status page and empties the cart', async () => {
    api.place.mockResolvedValue(view());
    api.status = view();
    wrap(<PickupCheckoutPage />, '/pickup/checkout');
    fireEvent.click(screen.getByTestId('pickup-asap'));
    fireEvent.change(screen.getByTestId('pickup-name'), { target: { value: 'Amra' } });
    fireEvent.change(screen.getByTestId('pickup-phone'), { target: { value: '061 234 567' } });
    fireEvent.click(screen.getByTestId('pickup-confirm'));
    await waitFor(() => expect(api.place).toHaveBeenCalledTimes(1));
    const args = api.place.mock.calls[0][0];
    expect(args).toMatchObject({ pickupAt: null, name: 'Amra', phone: '061234567' });
    expect(args.items).toEqual([expect.objectContaining({ menu_item_id: 'm1', quantity: 2 })]);
    expect(args.clientOrderId).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('pickup-status')).toBeTruthy());
    expect(useCartStore.getState().items).toEqual([]);
  });

  it('says a full time in the guest\'s language and keeps the cart, with the same key for the retry', async () => {
    useLanguageStore.setState({ locale: 'bs' });
    api.place.mockRejectedValue(Object.assign(new Error('Pickup slot full'), { details: '12:15' }));
    wrap(<PickupCheckoutPage />, '/pickup/checkout');
    fireEvent.click(screen.getByRole('radio', { name: '12:15' }));
    fireEvent.change(screen.getByTestId('pickup-name'), { target: { value: 'Amra' } });
    fireEvent.change(screen.getByTestId('pickup-phone'), { target: { value: '061 234 567' } });
    fireEvent.click(screen.getByTestId('pickup-confirm'));
    await waitFor(() => expect(screen.getByTestId('pickup-error').textContent).toContain('Termin 12:15 se upravo popunio'));
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCartStore.getState().checkoutKey).toBe(api.place.mock.calls[0][0].clientOrderId);
  });
});

describe('status page', () => {
  // The page says "Tomorrow …" relative to the device's clock: pin it to the test's day.
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-04T10:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  it('shows the number large and says ready in the guest\'s language', () => {
    useLanguageStore.setState({ locale: 'ar' });
    api.status = view({ status: 'ready' });
    wrap(null, '/pickup/order/tok-0123456789abcdef0123');
    expect(screen.getByTestId('pickup-number').textContent).toBe('047');
    expect(screen.getByText('جاهز! تعال إلى الكاونتر')).toBeTruthy();
    expect(screen.getByTestId('pickup-status').getAttribute('data-status')).toBe('ready');
  });

  it('says when a scheduled order will be started', () => {
    api.status = view({ scheduled: true, asap: false, pickup_at: '2026-12-04T12:00:00Z' });
    wrap(null, '/pickup/order/tok');
    expect(screen.getByText('We start it in time for 13:00')).toBeTruthy();
    expect(screen.getByText('To pay at pickup')).toBeTruthy();
  });

  it("names the day of an order placed ahead, in the guest's language", () => {
    api.status = view({ scheduled: true, asap: false, pickup_at: '2026-12-05T11:15:00Z' });
    wrap(null, '/pickup/order/tok');
    expect(screen.getByText('We start it in time for Tomorrow 12:15')).toBeTruthy();
    expect(screen.getByText('Pickup at Tomorrow 12:15')).toBeTruthy();
    cleanup();
    useLanguageStore.setState({ locale: 'bs' });
    wrap(null, '/pickup/order/tok');
    expect(screen.getByText('Preuzimanje u Sutra 12:15')).toBeTruthy();
  });
});

describe('kitchen and ticket', () => {
  it('heads a pickup order with PICKUP, the name and the time', () => {
    render(<PickupKitchenLabel pickup={{ name: 'Amra', time: '12:15', asap: false }} />);
    expect(screen.getByTestId('kitchen-pickup').textContent?.trim()).toBe('PickupAmra12:15');
  });

  it('prints PICKUP with the time and name instead of the table', () => {
    const lines = buildTicket({
      id: 'o1', order_code: '047', table_number: 0, created_at: '2026-12-04T11:00:00Z',
      pickup: { name: 'Amra', time: '12:15', asap: false },
      items: [{ quantity: 1, menu_item_name: 'Latte', notes: null, station: 'kitchen' }],
    }, { paperWidth: 80, station: 'kitchen' });
    const text = lines.map((l) => l.text).join('\n');
    expect(text).toMatch(/PICKUP 12:15 Amra/);
    expect(text).not.toMatch(/TABLE 0/);
    const table = buildTicket({ id: 'o2', table_number: 7, created_at: '2026-12-04T11:00:00Z', items: [{ quantity: 1, menu_item_name: 'Latte', notes: null, station: 'kitchen' }] }, { paperWidth: 80, station: 'kitchen' });
    expect(table.map((l) => l.text).join('\n')).toMatch(/TABLE 7/);
  });
});
