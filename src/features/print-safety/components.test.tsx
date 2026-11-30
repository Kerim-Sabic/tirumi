/**
 * The screens of Print safety, with the server calls mocked: the persistent alert (Reprint / Mark handled, the sound, the
 * three languages), the admin page (health, fallback, batching, test page, save) and the dashboard count.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLanguageStore } from '@/lib/i18n';
import type { PrintState } from './model';
import { failure, minutesAgo, NOW, printer, state, station } from './fixtures';

const h = vi.hoisted(() => ({
  state: undefined as unknown,
  reprint: vi.fn(),
  handle: vi.fn(),
  save: vi.fn(),
  play: vi.fn(() => true),
  vibrate: vi.fn(() => true),
  chime: vi.fn(),
  testPrint: vi.fn(async () => undefined),
}));

vi.mock('./api', () => ({
  usePrintState: () => ({ data: h.state, isLoading: false, isError: false }),
  usePrintActions: () => ({
    reprint: { mutateAsync: h.reprint, isPending: false },
    handle: { mutateAsync: h.handle, isPending: false },
    save: { mutateAsync: h.save, isPending: false, isSuccess: false },
  }),
}));
vi.mock('@/lib/kitchen-sounds', () => ({ playWaiterCallAlert: h.play, vibrate: h.vibrate, useReminderChime: h.chime }));
vi.mock('@/lib/printers-api', () => ({ requestTestPrint: h.testPrint }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

import PrintAlertBar from './PrintAlertBar';
import PrintSafetyPage from './PrintSafetyPage';
import PrintFailuresCard from './DashboardCard';

const wrap = (ui: React.ReactElement, path = '/waiter') => render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);
const setState = (s: PrintState | undefined) => { h.state = s; };

beforeEach(() => {
  // Only the clock is pinned (the fixtures are dated), so "3 min ago" is 3 minutes whenever this runs.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  setState(state());
  h.reprint.mockReset().mockResolvedValue({ requeued: true, state: 'queued' });
  h.handle.mockReset().mockResolvedValue({ handled: true, state: 'handled' });
  h.save.mockReset().mockResolvedValue({});
  h.play.mockClear();
  h.vibrate.mockClear();
  h.chime.mockClear();
  h.testPrint.mockClear();
  useLanguageStore.setState({ locale: 'en' });
  localStorage.clear();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('the alert bar', () => {
  it('draws nothing while every ticket printed and every printer is there', () => {
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.queryByTestId('print-alert-bar')).toBeNull();
    expect(h.play).not.toHaveBeenCalled();
  });

  it('says which table, what happened, and offers Reprint and Mark handled', async () => {
    setState(state({ failures: [failure()], counts: { failed_today: 1, open: 1, printed_today: 3 } }));
    wrap(<PrintAlertBar screen="waiter" />);
    const bar = screen.getByTestId('print-alert-bar');
    expect(within(bar).getByText('Ticket for table 5 did not print')).toBeTruthy();
    expect(within(bar).getByText(/Order 047/)).toBeTruthy();
    expect(within(bar).getByText(/The Kitchen printer reported a problem/)).toBeTruthy();
    expect(within(bar).getByText('The printer reported 511')).toBeTruthy();

    fireEvent.click(within(bar).getByRole('button', { name: 'Reprint' }));
    await waitFor(() => expect(h.reprint).toHaveBeenCalledWith({ ticketId: 't-1' }));
    fireEvent.click(within(bar).getByRole('button', { name: 'Mark handled' }));
    await waitFor(() => expect(h.handle).toHaveBeenCalledWith({ failureId: 'f-1' }));
  });

  it('a take-away order has no table: the alert says so without inventing one, and still shows its code', () => {
    setState(state({ failures: [failure({ table_number: 0, order_code: '052' })] }));
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByText('A ticket did not print')).toBeTruthy();
    expect(screen.queryByText(/table 0/i)).toBeNull();
    expect(screen.getByText(/Order 052/)).toBeTruthy();
  });

  it('a ticket that may have printed says so and does not claim a printer error', () => {
    setState(state({ failures: [failure({ kind: 'no_ack', reason: 'sent, no answer' })] }));
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByText(/may have printed: look before you reprint/)).toBeTruthy();
    expect(screen.queryByText('sent, no answer')).toBeNull();
  });

  it('a reprint on its way shows "Reprinting…", offers no second Reprint, and can still be marked handled', () => {
    setState(state({ failures: [failure({ ticket_status: 'queued' })] }));
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByText('Reprinting…')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reprint' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Mark handled' })).toBeTruthy();
  });

  it('lists three, and says how many more', () => {
    const many = [1, 2, 3, 4, 5].map((n) => failure({ id: `f-${n}`, ticket_id: `t-${n}`, table_number: n, created_at: minutesAgo(10 - n) }));
    setState(state({ failures: many }));
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getAllByTestId('print-failure')).toHaveLength(3);
    expect(screen.getByText('and 2 more')).toBeTruthy();
    expect(screen.getByText('Ticket for table 1 did not print')).toBeTruthy(); // the oldest first
  });

  it('a printer that is offline is told before anything fails, with where the tickets go', () => {
    const kitchen = printer({ online: false, last_seen_at: minutesAgo(6) });
    const bar = printer({ id: 'p-bar', name: 'Bar printer', station: 'bar' });
    setState(state({
      printers: [kitchen, bar],
      stations: { kitchen: station({ online: false, fallback_printer_id: 'p-bar', fallback_online: true }), bar: station() },
    }));
    wrap(<PrintAlertBar screen="kitchen" />);
    expect(screen.getByTestId('print-offline').textContent).toContain('Kitchen printer is offline. Tickets go to Bar printer.');
    expect(h.play).not.toHaveBeenCalled(); // a notice is not an alarm
  });

  it('a new failure rings the call tone once and buzzes; the same one again does not; a new one does; it repeats while any is open', () => {
    setState(state({ failures: [failure()] }));
    const { rerender } = wrap(<PrintAlertBar screen="waiter" />);
    expect(h.play).toHaveBeenCalledTimes(1);
    expect(h.vibrate).toHaveBeenCalledTimes(1);
    expect(h.chime).toHaveBeenLastCalledWith(true, expect.any(Function));

    setState(state({ failures: [failure()] }));
    rerender(<MemoryRouter initialEntries={['/waiter']}><PrintAlertBar screen="waiter" /></MemoryRouter>);
    expect(h.play).toHaveBeenCalledTimes(1);

    setState(state({ failures: [failure(), failure({ id: 'f-2', ticket_id: 't-2', table_number: 8 })] }));
    rerender(<MemoryRouter initialEntries={['/waiter']}><PrintAlertBar screen="waiter" /></MemoryRouter>);
    expect(h.play).toHaveBeenCalledTimes(2);

    setState(state());
    rerender(<MemoryRouter initialEntries={['/waiter']}><PrintAlertBar screen="waiter" /></MemoryRouter>);
    expect(h.chime).toHaveBeenLastCalledWith(false, expect.any(Function));
  });

  it('a muted phone stays silent but still shows the alert and still buzzes; the kitchen tablet has no mute of its own', () => {
    localStorage.setItem('waiter-sound-muted-until', String(Date.now() + 3_600_000));
    setState(state({ failures: [failure()] }));
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByTestId('print-alert-bar')).toBeTruthy();
    expect(h.play).not.toHaveBeenCalled();
    expect(h.vibrate).toHaveBeenCalledTimes(1);
    cleanup();
    wrap(<PrintAlertBar screen="kitchen" />);
    expect(h.play).toHaveBeenCalledTimes(1);
  });

  it('reads in Bosnian and in Arabic (right to left), in the device\'s language', () => {
    setState(state({ failures: [failure()] }));
    useLanguageStore.setState({ locale: 'bs' });
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByText('Tiket za sto 5 nije odštampan')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ponovo štampaj' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Označi kao riješeno' })).toBeTruthy();
    cleanup();
    useLanguageStore.setState({ locale: 'ar' });
    wrap(<PrintAlertBar screen="waiter" />);
    expect(screen.getByTestId('print-alert-bar').getAttribute('dir')).toBe('rtl');
    expect(screen.getByRole('button', { name: 'إعادة الطباعة' })).toBeTruthy();
  });

  it('on the Print safety page it draws nothing, because the page lists them, but it still rings', () => {
    setState(state({ failures: [failure()] }));
    wrap(<PrintAlertBar screen="admin" />, '/admin/print-safety');
    expect(screen.queryByTestId('print-alert-bar')).toBeNull();
    expect(h.play).toHaveBeenCalledTimes(1);
  });
});

describe('the Print safety page', () => {
  it('says all is well when it is, and lists each printer with its health, last print and failures today', () => {
    setState(state({
      printers: [
        printer({ last_success_at: minutesAgo(3), failed_today: 0 }),
        printer({ id: 'p-bar', name: 'Bar printer', station: 'bar', online: false, last_seen_at: minutesAgo(12), last_success_at: null, failed_today: 2, waiting: 3 }),
      ],
      stations: { kitchen: station(), bar: station({ online: false }) },
    }));
    wrap(<PrintSafetyPage />, '/admin/print-safety');
    expect(screen.getByTestId('print-all-clear').textContent).toContain('Every ticket printed');
    const cards = screen.getAllByTestId('printer-card');
    expect(cards).toHaveLength(2);
    expect(cards[0].getAttribute('data-health')).toBe('online');
    expect(within(cards[0]).getByText('Last printed 3 min ago')).toBeTruthy();
    expect(cards[1].getAttribute('data-health')).toBe('offline');
    expect(within(cards[1]).getByText('Last seen 12 min ago')).toBeTruthy();
    expect(within(cards[1]).getByText('Nothing printed yet')).toBeTruthy();
    expect(within(cards[1]).getByText('Failed today: 2')).toBeTruthy();
    expect(within(cards[1]).getByText('3 waiting')).toBeTruthy();
  });

  it('lists what needs attention, with the same two buttons', async () => {
    setState(state({ failures: [failure({ kind: 'no_printer' })] }));
    wrap(<PrintSafetyPage />, '/admin/print-safety');
    expect(screen.queryByTestId('print-all-clear')).toBeNull();
    const row = screen.getByTestId('print-failure');
    expect(row.getAttribute('data-kind')).toBe('no_printer');
    expect(within(row).getByText(/Kitchen printer is offline/)).toBeTruthy();
    fireEvent.click(within(row).getByRole('button', { name: 'Reprint' }));
    await waitFor(() => expect(h.reprint).toHaveBeenCalledWith({ ticketId: 't-1' }));
  });

  it('"Print test page" asks that printer for a test page', async () => {
    wrap(<PrintSafetyPage />, '/admin/print-safety');
    fireEvent.click(within(screen.getAllByTestId('printer-card')[1]).getByRole('button', { name: 'Print test page' }));
    await waitFor(() => expect(h.testPrint).toHaveBeenCalledWith('p-bar'));
  });

  it('a switched-off printer cannot be asked for a test page', () => {
    setState(state({ printers: [printer({ enabled: false, online: false })] }));
    wrap(<PrintSafetyPage />, '/admin/print-safety');
    expect((screen.getByRole('button', { name: 'Print test page' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('the fallback and the batching window are saved per station, and Save waits until something changed', async () => {
    wrap(<PrintSafetyPage />, '/admin/print-safety');
    const kitchen = screen.getByTestId('station-kitchen');
    const saveButton = within(kitchen).getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);

    fireEvent.change(within(kitchen).getByLabelText('Fallback printer'), { target: { value: 'p-bar' } });
    fireEvent.click(within(within(kitchen).getByRole('group', { name: 'Batching window' })).getByRole('button', { name: '30 s' }));
    fireEvent.click(within(within(kitchen).getByRole('group', { name: 'Retries before the fallback' })).getByRole('button', { name: '0' }));
    expect(saveButton.disabled).toBe(false);
    fireEvent.click(saveButton);
    await waitFor(() => expect(h.save).toHaveBeenCalledWith({
      station: 'kitchen',
      settings: { batch_window_seconds: 30, fallback_printer_id: 'p-bar', ack_timeout_seconds: 90, max_retries: 0 },
    }));
    // The bar's own form was not touched.
    expect((within(screen.getByTestId('station-bar')).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a window set elsewhere (a value that is not a preset) still shows, selected', () => {
    setState(state({ stations: { kitchen: station({ batch_window_seconds: 20 }), bar: station() } }));
    wrap(<PrintSafetyPage />, '/admin/print-safety');
    const group = within(screen.getByTestId('station-kitchen')).getByRole('group', { name: 'Batching window' });
    expect(within(group).getByRole('button', { name: '20 s' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('with no network printer it says where to add one', () => {
    setState(state({ printers: [], stations: { kitchen: station({ has_printer: false, online: false }), bar: station({ has_printer: false, online: false }) } }));
    wrap(<PrintSafetyPage />, '/admin/print-safety');
    expect(screen.getByText(/No network printer yet/)).toBeTruthy();
    expect(screen.getAllByText('No network printer for this station.')).toHaveLength(2);
  });
});

describe('the dashboard card', () => {
  it('shows the count of tickets that did not print today, red while some still need a person', () => {
    setState(state({ counts: { failed_today: 3, open: 1, printed_today: 40 } }));
    wrap(<PrintFailuresCard venueId="v" venueSlug="s" />, '/admin');
    const card = screen.getByTestId('print-failures-card');
    expect(screen.getByTestId('print-failures-count').textContent).toBe('3');
    expect(card.textContent).toContain('1 still need you');
    expect(card.textContent).toContain('40 tickets printed today');
    expect(card.getAttribute('data-open')).toBe('1');
    expect(within(card).getByRole('link', { name: 'Open print safety' }).getAttribute('href')).toBe('/admin/print-safety');
  });

  it('a quiet "None today" is the point; and all handled reads as handled', () => {
    wrap(<PrintFailuresCard venueId="v" venueSlug="s" />, '/admin');
    expect(screen.getByTestId('print-failures-count').textContent).toBe('0');
    expect(screen.getByTestId('print-failures-card').textContent).toContain('None today');
    cleanup();
    setState(state({ counts: { failed_today: 2, open: 0, printed_today: 9 } }));
    wrap(<PrintFailuresCard venueId="v" venueSlug="s" />, '/admin');
    expect(screen.getByTestId('print-failures-card').textContent).toContain('All handled');
  });

  it('draws nothing until the state has been read', () => {
    setState(undefined);
    wrap(<PrintFailuresCard venueId="v" venueSlug="s" />, '/admin');
    expect(screen.queryByTestId('print-failures-card')).toBeNull();
  });
});

describe('a failed action', () => {
  it('does not leave the screen stuck: the buttons come back', async () => {
    h.reprint.mockRejectedValueOnce(new Error('offline'));
    setState(state({ failures: [failure()] }));
    wrap(<PrintAlertBar screen="waiter" />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reprint' })); });
    expect((screen.getByRole('button', { name: 'Reprint' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
