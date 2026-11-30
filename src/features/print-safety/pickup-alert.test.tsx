/**
 * A take-away order that did not print, on the screens: "Pickup order 047 (Amra, 12:30) did not print", with Reprint and Mark handled,
 * in three languages, and never a table. (The server calls are mocked, as in components.test.tsx.)
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLanguageStore } from '@/lib/i18n';
import type { PrintState } from './model';
import { failure, minutesAgo, NOW, state } from './fixtures';

const h = vi.hoisted(() => ({ state: undefined as unknown }));

vi.mock('./api', () => ({
  usePrintState: () => ({ data: h.state, isLoading: false, isError: false }),
  usePrintActions: () => ({
    reprint: { mutateAsync: vi.fn(), isPending: false },
    handle: { mutateAsync: vi.fn(), isPending: false },
    save: { mutateAsync: vi.fn(), isPending: false, isSuccess: false },
  }),
}));
vi.mock('@/lib/kitchen-sounds', () => ({ playWaiterCallAlert: vi.fn(() => true), vibrate: vi.fn(() => true), useReminderChime: vi.fn() }));
vi.mock('@/lib/printers-api', () => ({ requestTestPrint: vi.fn() }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import PrintAlertBar from './PrintAlertBar';
import PrintSafetyPage from './PrintSafetyPage';

const wrap = (ui: React.ReactElement, path = '/waiter') => render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);
const setState = (s: PrintState | undefined) => { h.state = s; };
const pickup = { is_pickup: true, table_number: 0, order_code: '047', pickup_name: 'Amra', pickup_at: '2026-12-04T11:30:00Z', pickup_asap: false };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  useLanguageStore.setState({ locale: 'en' });
  localStorage.clear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('a take-away order that did not print', () => {
  it('says "Pickup order 047 (Amra, 12:30) did not print", with Reprint and Mark handled, and never a table', () => {
    setState(state({ failures: [failure(pickup)] }));
    wrap(<PrintAlertBar screen="kitchen" />);
    const row = screen.getByTestId('print-failure');
    expect(within(row).getByText('Pickup order 047 (Amra, 12:30) did not print')).toBeTruthy();
    expect(within(row).queryByText(/table/i)).toBeNull();
    expect(within(row).queryByText('Order 047')).toBeNull(); // the code is in the title already
    expect(within(row).getByRole('button', { name: 'Reprint' })).toBeTruthy();
    expect(within(row).getByRole('button', { name: 'Mark handled' })).toBeTruthy();
  });

  it('says ASAP for an as-soon-as-possible order, leaves out a name that is gone, and has a bare form when nothing is known', () => {
    setState(state({ failures: [failure({ ...pickup, pickup_asap: true })] }));
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByText('Pickup order 047 (Amra, ASAP 12:30) did not print')).toBeTruthy();
    cleanup();
    setState(state({ failures: [failure({ ...pickup, pickup_name: null })] }));
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByText('Pickup order 047 (12:30) did not print')).toBeTruthy();
    cleanup();
    setState(state({ failures: [failure({ ...pickup, order_code: null, pickup_name: null, pickup_at: null })] }));
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByText('A pickup order did not print')).toBeTruthy();
  });

  it('reads in Bosnian and Arabic', () => {
    setState(state({ failures: [failure(pickup)] }));
    useLanguageStore.setState({ locale: 'bs' });
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByText('Narudžba za preuzimanje 047 (Amra, 12:30) nije odštampana')).toBeTruthy();
    cleanup();
    setState(state({ failures: [failure({ ...pickup, pickup_asap: true })] }));
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByText('Narudžba za preuzimanje 047 (Amra, što prije 12:30) nije odštampana')).toBeTruthy();
    cleanup();
    useLanguageStore.setState({ locale: 'ar' });
    setState(state({ failures: [failure(pickup)] }));
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByTestId('print-alert-bar').getAttribute('dir')).toBe('rtl');
    expect(screen.getByText(/لم تتم طباعة طلب الاستلام 047/)).toBeTruthy();
  });

  it('a table order next to it is unchanged, and the admin page lists both', () => {
    setState(state({ failures: [failure(pickup), failure({ id: 'f-2', ticket_id: 't-2', table_number: 8, order_code: '051', created_at: minutesAgo(0) })] }));
    wrap(<PrintSafetyPage />, '/admin/print-safety');
    expect(screen.getByText('Pickup order 047 (Amra, 12:30) did not print')).toBeTruthy();
    expect(screen.getByText('Ticket for table 8 did not print')).toBeTruthy();
  });
});
