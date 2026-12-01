import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLanguageStore } from '@/lib/i18n';
import { rememberWaitlistToken, type WaitlistBoard, type WaitlistGuestView, type WaitlistInfo, type WaitlistParty } from './model';

const api = vi.hoisted(() => ({
  info: null as WaitlistInfo | null,
  status: null as WaitlistGuestView | null,
  statusError: null as unknown,
  board: null as WaitlistBoard | null,
  join: vi.fn(),
  leave: vi.fn(),
  call: vi.fn(),
  seat: vi.fn(),
  noShow: vi.fn(),
  remove: vi.fn(),
  move: vi.fn(),
  add: vi.fn(),
  quote: vi.fn(),
}));

const mutation = (fn: ReturnType<typeof vi.fn>) => () => ({ mutateAsync: (...a: unknown[]) => fn(...a), isPending: false });
vi.mock('./api', () => ({
  WAITLIST_KEYS: { all: ['waitlist'], status: (t: string) => ['waitlist', 'status', t] },
  useWaitlistInfo: () => ({ data: api.info, isLoading: false, refetch: vi.fn() }),
  useWaitlistStatus: () => ({ data: api.status ?? undefined, error: api.statusError, isLoading: false, refetch: vi.fn() }),
  joinWaitlist: (...a: unknown[]) => api.join(...a),
  leaveWaitlist: (...a: unknown[]) => api.leave(...a),
  useWaitlistBoard: () => ({ data: api.board ?? undefined, error: null, isLoading: false, isFetching: false }),
  useTableNumbers: () => ({ data: [1, 2, 7] }),
  useAddParty: mutation(api.add),
  useCallParty: mutation(api.call),
  useSeatParty: mutation(api.seat),
  useNoShowParty: mutation(api.noShow),
  useRemoveParty: mutation(api.remove),
  useMoveParty: mutation(api.move),
  useQuoteParty: mutation(api.quote),
}));

const { default: WaitlistJoinPage } = await import('./WaitlistJoinPage');
const { default: WaitlistStatusPage } = await import('./WaitlistStatusPage');
const { default: WaitlistPanelPage } = await import('./WaitlistPanelPage');
const { default: WaitlistQuickLink } = await import('./WaitlistQuickLink');

function wrap(path: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/waitlist" element={<WaitlistJoinPage />} />
          <Route path="/waitlist/:token" element={<WaitlistStatusPage />} />
          <Route path="/waiter/waitlist" element={<WaitlistPanelPage />} />
          <Route path="/waiter" element={<WaitlistQuickLink screen="waiter" />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const TOKEN = 'ab'.repeat(32);
const guest = (over: Partial<WaitlistGuestView> = {}): WaitlistGuestView => ({
  venue_id: 'v1', venue_name: 'Casa Demo', status: 'waiting', name: 'Ana', party_size: 2, ahead: 2, position: 3, estimate_minutes: 20,
  call_timeout_minutes: 10, joined_at: '2026-12-04T19:00:00Z', called_at: null, ...over,
});
const party = (over: Partial<WaitlistParty> = {}): WaitlistParty => ({
  id: 'p1', name: 'Ana', party_size: 2, note: null, source: 'guest', status: 'waiting', joined_at: '2026-12-04T19:00:00Z', waited_minutes: 12,
  quoted_minutes: 20, quote_source: 'auto', estimate_minutes: 15, position: 1, called_at: null, called_minutes: null, overdue: false, ...over,
});

beforeEach(() => {
  useLanguageStore.setState({ locale: 'en' });
  localStorage.clear();
  for (const f of [api.join, api.leave, api.call, api.seat, api.noShow, api.remove, api.move, api.add, api.quote]) f.mockReset().mockResolvedValue({});
  api.info = { enabled: true, venue_id: 'v1', venue_name: 'Casa Demo', open: true, paused: false, full: false, max_party_size: 6, call_timeout_minutes: 10, waiting: 3, estimate_minutes: 30 };
  api.status = null;
  api.statusError = null;
  api.board = null;
});
afterEach(() => cleanup());

describe('the guest joins', () => {
  it('asks for a first name and a party size, not a phone number, and says what is kept', () => {
    wrap('/waitlist');
    expect(screen.getByTestId('waitlist-name')).toBeTruthy();
    expect(screen.getByTestId('waitlist-party').textContent).toContain('2');
    expect(document.querySelector('input[type="tel"]')).toBeNull();
    expect(screen.queryByLabelText(/phone/i)).toBeNull();
    expect(screen.getByTestId('waitlist-privacy').textContent).toMatch(/24 hours/);
    expect(screen.getByTestId('waitlist-guide').textContent).toContain('Waiting now: 3');
    expect(screen.getByTestId('waitlist-guide').textContent).toContain('about 30 min');
  });

  it('holds the party at the restaurant\'s largest', () => {
    wrap('/waitlist');
    for (let i = 0; i < 10; i += 1) fireEvent.click(screen.getByTestId('waitlist-party-plus'));
    expect(screen.getByTestId('waitlist-party').textContent).toContain('6');
    expect((screen.getByTestId('waitlist-party-plus') as HTMLButtonElement).disabled).toBe(true);
  });

  it('asks for a name before sending anything', () => {
    wrap('/waitlist');
    fireEvent.click(screen.getByTestId('waitlist-submit'));
    expect(screen.getByText('Add your first name.')).toBeTruthy();
    expect(api.join).not.toHaveBeenCalled();
  });

  it('joins with a token it makes, keeps it in the browser, and goes to the place in line', async () => {
    api.join.mockImplementation(async (a: { token: string }) => ({ view: guest(), token: a.token }));
    api.status = guest();
    wrap('/waitlist');
    fireEvent.change(screen.getByTestId('waitlist-name'), { target: { value: '  Ana ' } });
    fireEvent.click(screen.getByTestId('waitlist-party-plus'));
    fireEvent.click(screen.getByTestId('waitlist-submit'));
    await waitFor(() => expect(api.join).toHaveBeenCalledTimes(1));
    expect(api.join.mock.calls[0][0]).toMatchObject({ name: 'Ana', party: 3 });
    expect(api.join.mock.calls[0][0].token).toMatch(/^[0-9a-f]{64}$/);
    await waitFor(() => expect(screen.getByTestId('waitlist-status')).toBeTruthy());
  });

  it('keeps the same token when a tap has to be repeated after a network failure, and says a refusal in words', async () => {
    api.join.mockRejectedValueOnce(new Error('network')).mockRejectedValueOnce(new Error('Waitlist full'));
    wrap('/waitlist');
    fireEvent.change(screen.getByTestId('waitlist-name'), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByTestId('waitlist-submit'));
    await waitFor(() => expect(screen.getByTestId('waitlist-error').textContent).toMatch(/Something went wrong/));
    fireEvent.click(screen.getByTestId('waitlist-submit'));
    await waitFor(() => expect(screen.getByTestId('waitlist-error').textContent).toMatch(/waitlist is full/));
    expect(api.join.mock.calls[0][0].token).toBe(api.join.mock.calls[1][0].token);
  });

  it('says why it cannot take guests: off, paused, closed, full', () => {
    for (const [patch, text] of [
      [{ enabled: false }, /does not have a waitlist/], [{ paused: true }, /not taking new guests/],
      [{ open: false }, /opens when the restaurant does/], [{ full: true }, /waitlist is full/],
    ] as const) {
      api.info = { ...api.info!, enabled: true, paused: false, open: true, full: false, ...patch };
      const { unmount } = wrap('/waitlist');
      expect(screen.getByTestId('waitlist-closed').textContent).toMatch(text);
      expect(screen.queryByTestId('waitlist-submit')).toBeNull();
      unmount();
    }
  });

  it('sends a guest who already has a place back to it', async () => {
    api.status = guest();
    rememberWaitlistToken(TOKEN);
    wrap('/waitlist');
    await waitFor(() => expect(screen.getByTestId('waitlist-status')).toBeTruthy());
  });
});

describe('the guest\'s place', () => {
  it('shows the place, how many are ahead, about how long, and the restaurant\'s name', () => {
    api.status = guest();
    wrap(`/waitlist/${TOKEN}`);
    expect(screen.getByTestId('waitlist-position').textContent).toBe('3');
    expect(screen.getByTestId('waitlist-ahead').textContent).toBe('2 parties ahead of you');
    expect(screen.getByTestId('waitlist-estimate').textContent).toBe('About 20 min');
    expect(screen.getByTestId('waitlist-venue').textContent).toBe('Casa Demo');
    expect(screen.getByTestId('waitlist-who').textContent).toContain('Ana · Party of 2');
  });

  it('says "you are next", "1 party ahead" and "should be soon"', () => {
    api.status = guest({ ahead: 0, position: 1, estimate_minutes: 0 });
    const a = wrap(`/waitlist/${TOKEN}`);
    expect(screen.getByTestId('waitlist-ahead').textContent).toBe('You are next');
    expect(screen.getByTestId('waitlist-estimate').textContent).toBe('Should be soon');
    a.unmount();
    api.status = guest({ ahead: 1, position: 2 });
    wrap(`/waitlist/${TOKEN}`);
    expect(screen.getByTestId('waitlist-ahead').textContent).toBe('1 party ahead of you');
  });

  it('flips to "Your table is ready, please come to the host" when staff call the party', () => {
    api.status = guest({ status: 'called', ahead: null, position: null, estimate_minutes: null, called_at: '2026-12-04T19:20:00Z' });
    wrap(`/waitlist/${TOKEN}`);
    expect(screen.getByTestId('waitlist-status').getAttribute('data-status')).toBe('called');
    expect(screen.getByTestId('waitlist-ready').textContent).toBe('Your table is ready');
    expect(screen.getByText('Please come to the host.')).toBeTruthy();
    expect(screen.getByText('We hold it for about 10 min.')).toBeTruthy();
    expect(screen.queryByTestId('waitlist-position')).toBeNull();
  });

  it('reads in Bosnian and Arabic', () => {
    api.status = guest({ status: 'called', ahead: null, position: null, estimate_minutes: null });
    useLanguageStore.setState({ locale: 'bs' });
    const a = wrap(`/waitlist/${TOKEN}`);
    expect(screen.getByTestId('waitlist-ready').textContent).toBe('Vaš sto je spreman');
    a.unmount();
    useLanguageStore.setState({ locale: 'ar' });
    wrap(`/waitlist/${TOKEN}`);
    expect(screen.getByTestId('waitlist-ready').textContent).toBe('طاولتك جاهزة');
  });

  it('shows a name as plain text, never as markup', () => {
    api.status = guest({ name: '<img src=x onerror=alert(1)>' });
    wrap(`/waitlist/${TOKEN}`);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByTestId('waitlist-who').textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('asks before leaving, then leaves', async () => {
    api.status = guest();
    api.leave.mockResolvedValue(guest({ status: 'left', ahead: null, position: null, estimate_minutes: null }));
    wrap(`/waitlist/${TOKEN}`);
    fireEvent.click(screen.getByTestId('waitlist-leave'));
    expect(screen.getByText('Leave the waitlist? You will lose your place.')).toBeTruthy();
    expect(api.leave).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByTestId('waitlist-leave-yes')); });
    expect(api.leave).toHaveBeenCalledWith(TOKEN);
  });

  it('shows the ends: seated, left, and no-show with a way to join again', () => {
    for (const status of ['seated', 'left', 'no_show'] as const) {
      api.status = guest({ status, ahead: null, position: null, estimate_minutes: null });
      const { unmount } = wrap(`/waitlist/${TOKEN}`);
      expect(screen.getByTestId('waitlist-status').getAttribute('data-status')).toBe(status);
      expect(screen.queryByTestId('waitlist-leave')).toBeNull();
      expect(screen.getByText('Join again')).toBeTruthy();
      unmount();
    }
  });

  it('says so when the place is gone or the waitlist is off', () => {
    api.statusError = new Error('Waitlist entry not found');
    const a = wrap(`/waitlist/${TOKEN}`);
    expect(screen.getByTestId('waitlist-gone').textContent).toMatch(/could not find your place/);
    a.unmount();
    api.statusError = new Error('Waitlist off');
    wrap(`/waitlist/${TOKEN}`);
    expect(screen.getByTestId('waitlist-gone').textContent).toMatch(/does not have a waitlist/);
  });
});

const board = (parties: WaitlistParty[], over: Partial<WaitlistBoard> = {}): WaitlistBoard => ({
  enabled: true, venue_id: 'v1', open: true, parties,
  settings: { max_party_size: 8, call_timeout_minutes: 10, queue_cap: 40, minutes_per_party: 10, only_when_open: true, paused: false },
  pace: { basis: 'default', per_party_minutes: 10, avg_table_minutes: null, tables: 12, checks: 0 }, ...over,
});

describe('the host\'s list', () => {
  it('lists called first and waiting in order, with time waited and the quoted wait', () => {
    api.board = board([
      party({ id: 'c', name: 'Lejla', status: 'called', position: null, called_minutes: 3, quoted_minutes: null, estimate_minutes: null }),
      party({ id: 'a', name: 'Ana', position: 1 }),
      party({ id: 'b', name: 'Bo', position: 2, source: 'staff', note: 'High chair', quoted_minutes: 30, quote_source: 'staff', estimate_minutes: 25, waited_minutes: 65 }),
    ]);
    wrap('/waiter/waitlist');
    const cards = screen.getAllByTestId('waitlist-party');
    expect(cards.map((c) => c.getAttribute('data-name'))).toEqual(['Lejla', 'Ana', 'Bo']);
    expect(screen.getByTestId('waitlist-counts').textContent).toBe('2 waiting · 1 called');
    expect(cards[1].textContent).toContain('waited 12 min');
    expect(cards[1].textContent).toContain('Quoted about 20 min');
    expect(cards[2].textContent).toContain('waited 1 h 05 min');
    expect(cards[2].textContent).toContain('Quoted about 30 min (set by staff)');
    expect(cards[2].textContent).toContain('now about 25 min');
    expect(cards[2].textContent).toContain('High chair');
    expect(screen.getByTestId('waitlist-pace').textContent).toMatch(/Each party ahead adds 10 min, the restaurant's default/);
  });

  it('flags a called party that has not come, and keeps its actions', () => {
    api.board = board([party({ id: 'c', name: 'Lejla', status: 'called', position: null, called_minutes: 14, overdue: true })]);
    wrap('/waiter/waitlist');
    expect(screen.getByTestId('waitlist-party').getAttribute('data-overdue')).toBe('true');
    expect(screen.getByTestId('waitlist-called-note').textContent).toMatch(/Called 14 min ago, past the 10 min call time/);
    expect(screen.getByTestId('waitlist-no-show')).toBeTruthy();
    expect(screen.getByTestId('waitlist-call-again')).toBeTruthy();
  });

  it('calls a party, and seats with the table number picked', async () => {
    api.board = board([party({ id: 'a', name: 'Ana' })]);
    wrap('/waiter/waitlist');
    await act(async () => { fireEvent.click(screen.getByTestId('waitlist-call')); });
    expect(api.call).toHaveBeenCalledWith({ id: 'a' });
    fireEvent.click(screen.getByTestId('waitlist-seat'));
    await act(async () => { fireEvent.click(screen.getByTestId('waitlist-table-7')); });
    expect(api.seat).toHaveBeenCalledWith({ id: 'a', table: 7 });
  });

  it('moves a party up or down, disabled at the ends, and removes only after asking', async () => {
    api.board = board([party({ id: 'a', name: 'Ana', position: 1 }), party({ id: 'b', name: 'Bo', position: 2 })]);
    wrap('/waiter/waitlist');
    const [up1, up2] = screen.getAllByTestId('waitlist-up') as HTMLButtonElement[];
    const [down1, down2] = screen.getAllByTestId('waitlist-down') as HTMLButtonElement[];
    expect([up1.disabled, up2.disabled, down1.disabled, down2.disabled]).toEqual([true, false, false, true]);
    await act(async () => { fireEvent.click(up2); });
    expect(api.move).toHaveBeenCalledWith({ id: 'b', direction: 'up' });
    fireEvent.click(screen.getAllByTestId('waitlist-remove-open')[0]);
    expect(api.remove).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByTestId('waitlist-remove-yes')); });
    expect(api.remove).toHaveBeenCalledWith({ id: 'a' });
  });

  it('adds a party with a name, size, note and quote, and refuses an empty name', async () => {
    api.board = board([]);
    wrap('/waiter/waitlist');
    fireEvent.click(screen.getByTestId('waitlist-add-open'));
    fireEvent.click(screen.getByTestId('waitlist-add-submit'));
    expect(api.add).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('waitlist-add-name'), { target: { value: 'Dino' } });
    fireEvent.change(screen.getByTestId('waitlist-add-note'), { target: { value: 'Window' } });
    fireEvent.click(screen.getByRole('button', { name: 'More people' }));
    fireEvent.click(screen.getByRole('button', { name: '30 min' }));
    await act(async () => { fireEvent.click(screen.getByTestId('waitlist-add-submit')); });
    expect(api.add).toHaveBeenCalledTimes(1);
    expect(api.add.mock.calls[0][0]).toMatchObject({ name: 'Dino', party: 3, note: 'Window', quote: 30 });
    expect(api.add.mock.calls[0][0].key).toBeTruthy();
  });

  it('says it is switched off, and offers nothing to do', () => {
    api.board = { enabled: false, venue_id: 'v1', parties: [] };
    wrap('/waiter/waitlist');
    expect(screen.getByTestId('waitlist-off').textContent).toMatch(/switched off/);
    expect(screen.queryByTestId('waitlist-add-open')).toBeNull();
  });
});

describe('the link in the waiter phone and the floor monitor', () => {
  it('draws nothing while the waitlist is off', () => {
    api.board = { enabled: false, venue_id: 'v1', parties: [] };
    wrap('/waiter');
    expect(screen.queryByTestId('waitlist-link')).toBeNull();
  });

  it('shows how many are waiting, and goes to the host\'s list', () => {
    api.board = board([party({ id: 'a' }), party({ id: 'b', position: 2 }), party({ id: 'c', status: 'called', position: null, overdue: true })]);
    wrap('/waiter');
    const link = screen.getByTestId('waitlist-link');
    expect(link.getAttribute('href')).toBe('/waiter/waitlist');
    expect(link.getAttribute('aria-label')).toBe('Waitlist: 2 waiting, 1 called, one late');
    expect(link.textContent).toContain('3');
  });
});
