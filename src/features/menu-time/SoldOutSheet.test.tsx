import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc, fromMock } = vi.hoisted(() => ({ rpc: vi.fn(), fromMock: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: (...args: unknown[]) => rpc(...args), from: (table: string) => fromMock(table) },
}));
// The realtime channel is not under test here; the sheet's listener is a no-op.
vi.mock('@/lib/realtime', () => ({ useStaffTables: () => 'live', useCoalesced: (fn: () => void) => fn }));

import { SoldOutButton } from './SoldOutButton';

/**
 * A stateful stand-in for the database: the staff RPCs write, and the reads
 * return what was written, as the server would. Only what the sheet reads is kept.
 */
interface ItemRow { id: string; name: string; sort_order: number; is_available: boolean; unavailable_until: string | null }
interface StockRow { menu_item_id: string; remaining: number | null; closed_by_stock: boolean; low_threshold: number | null }

const SOON = new Date(Date.now() + 2 * 60 * 60_000).toISOString();

let items: Record<string, ItemRow>;
let stock: Record<string, StockRow>;

function resetWorld() {
  items = {
    soup: { id: 'soup', name: 'Tomato soup', sort_order: 1, is_available: true, unavailable_until: null },
    bruschetta: { id: 'bruschetta', name: 'Bruschetta', sort_order: 2, is_available: false, unavailable_until: null },
    trout: { id: 'trout', name: 'Grilled trout', sort_order: 1, is_available: false, unavailable_until: null },
    fries: { id: 'fries', name: 'Fries', sort_order: 2, is_available: true, unavailable_until: SOON },
  };
  stock = {
    soup: { menu_item_id: 'soup', remaining: 4, closed_by_stock: false, low_threshold: null },
    trout: { menu_item_id: 'trout', remaining: 0, closed_by_stock: true, low_threshold: null },
  };
}

const TREE: { id: string; name: string; sort_order: number; subcategories: { id: string; name: string; sort_order: number; ids: string[] }[] }[] = [
  { id: 'starters', name: 'Starters', sort_order: 1, subcategories: [{ id: 'soups', name: 'Soups', sort_order: 1, ids: ['soup', 'bruschetta'] }] },
  { id: 'mains', name: 'Mains', sort_order: 2, subcategories: [{ id: 'fish', name: 'Fish', sort_order: 1, ids: ['trout', 'fries'] }] },
];

/** categories → subcategories → menu_items, as the sheet's query reads them. */
function categoryTree() {
  return TREE.map((c) => ({
    id: c.id, name: c.name, sort_order: c.sort_order, deleted_at: null,
    subcategories: c.subcategories.map((s) => ({
      id: s.id, name: s.name, sort_order: s.sort_order, deleted_at: null,
      menu_items: s.ids.map((id) => ({ ...items[id], deleted_at: null })),
    })),
  }));
}

/** A PostgREST builder that resolves to `result` whatever is chained on it. */
const builder = (result: unknown) => {
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'eq', 'in']) b[m] = () => b;
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return b;
};

const MENU_TIME = {
  venue_id: 'venue', now: new Date().toISOString(), business_day: '2026-12-01', time_zone: 'Europe/Sarajevo',
  dayparts_enabled: false, stock_enabled: true, dayparts: [], items: [], daily_menu: null,
};

const stockRows = () => Object.values(stock).map((s) => ({
  ...s, reset_to: null, reset_policy: 'none', last_reset_day: null, updated_at: '2026-12-01T10:00:00Z',
}));

/** The state the server answers with after a staff change (menu_time_stock_json's shape). */
const stockJson = (id: string) => ({
  menu_item_id: id, remaining: stock[id]?.remaining ?? null, reset_to: null, reset_policy: 'none',
  low_threshold: stock[id]?.low_threshold ?? null, closed_by_stock: stock[id]?.closed_by_stock ?? false,
  is_available: items[id].is_available, unavailable_until: items[id].unavailable_until, low_stock: false,
  orderable: items[id].is_available, updated_at: '2026-12-01T10:05:00Z',
});

/** Writes the availability change the way staff_set_item_availability does, and answers as it does. */
function writeAvailability(id: string, until: string) {
  const timed = until === 'service' || until === 'day' || until === 'tomorrow';
  items[id] = {
    ...items[id],
    is_available: until !== 'manual',
    unavailable_until: timed ? SOON : null,
  };
  if (stock[id]) stock[id] = { ...stock[id], closed_by_stock: false, remaining: until === 'on' && (stock[id].remaining ?? 1) <= 0 ? null : stock[id].remaining };
  return { menu_item_id: id, available: until === 'on', until: timed ? SOON : null, reason: 'manual', orderable: until === 'on' };
}

/** Writes a count step the way staff_adjust_stock does: a dish at 0 closes, and a dish stock closed reopens. */
function writeStep(id: string, delta: number) {
  const row = stock[id];
  const remaining = Math.max(0, (row.remaining ?? 0) + delta);
  stock[id] = { ...row, remaining };
  if (remaining > 0 && row.closed_by_stock) {
    items[id] = { ...items[id], is_available: true };
    stock[id] = { ...stock[id], closed_by_stock: false };
  } else if (remaining <= 0 && items[id].is_available) {
    items[id] = { ...items[id], is_available: false };
    stock[id] = { ...stock[id], closed_by_stock: true };
  }
  return stockJson(id);
}

/**
 * The staff RPCs. `intercept` may answer a call itself (a promise to hold it, an
 * error to throw) before the stateful default runs.
 */
function answerRpc(intercept?: (name: string, args: Record<string, unknown>) => Promise<unknown> | unknown) {
  rpc.mockImplementation(async (name: string, args: Record<string, unknown> = {}) => {
    if (name === 'guest_get_menu_time') return { data: MENU_TIME, error: null };
    const custom = intercept ? await intercept(name, args) : undefined;
    if (custom !== undefined) return custom;
    if (name === 'staff_set_item_availability') {
      return { data: writeAvailability(args._menu_item_id as string, args._until as string), error: null };
    }
    if (name === 'staff_adjust_stock') {
      return { data: writeStep(args._menu_item_id as string, args._delta as number), error: null };
    }
    return { data: null, error: { message: `unexpected ${name}` } };
  });
}

function renderSheet() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  render(<SoldOutButton variant="kitchen" />, { wrapper });
  fireEvent.click(screen.getByRole('button', { name: 'Sold out / stock' }));
  return client;
}

/** The row for a dish: the list item that holds its name. */
const rowOf = async (name: string): Promise<HTMLElement> => {
  const title = await screen.findByText(name, { selector: 'p' });
  const row = title.closest('li');
  if (!row) throw new Error(`no row for ${name}`);
  return row;
};

const callsTo = (name: string) => rpc.mock.calls.filter(([n]) => n === name);

beforeEach(() => {
  resetWorld();
  fromMock.mockImplementation((table: string) => {
    if (table === 'categories') return builder({ data: categoryTree(), error: null });
    if (table === 'menu_item_stock') return builder({ data: stockRows(), error: null });
    return builder({ data: [], error: null });
  });
  answerRpc();
});

afterEach(() => {
  rpc.mockReset();
  fromMock.mockReset();
});

describe('the sold-out sheet', () => {
  it('lists dishes by category, each with its state in words', async () => {
    renderSheet();
    expect(await screen.findByRole('heading', { name: 'Starters' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mains' })).toBeInTheDocument();
    expect(within(await rowOf('Tomato soup')).getByText('On · 4 left')).toBeInTheDocument();
    expect(within(await rowOf('Bruschetta')).getByText('Sold out until I switch it back on')).toBeInTheDocument();
    expect(within(await rowOf('Grilled trout')).getByText('Sold out by stock · 0 left')).toBeInTheDocument();
    expect(within(await rowOf('Fries')).getByText(/^Sold out until end of service \(\d\d:\d\d\)$/)).toBeInTheDocument();
  });

  it('offers 86 with the four options, and a count step where the dish is counted', async () => {
    renderSheet();
    const soup = await rowOf('Tomato soup');
    expect(within(soup).getByRole('button', { name: 'Take one portion of Tomato soup' })).toBeInTheDocument();
    expect(within(soup).getByRole('button', { name: 'Add one portion of Tomato soup' })).toBeInTheDocument();

    fireEvent.click(within(soup).getByRole('button', { name: '86 Tomato soup' }));
    const options = screen.getByRole('group', { name: 'Sold out until, for Tomato soup' });
    for (const label of ['Until end of service', 'Until end of day', 'Tomorrow', 'Until I switch it back on']) {
      expect(within(options).getByRole('button', { name: label })).toBeInTheDocument();
    }
  });

  it('offers no 86 for a dish sold out by its count, only + to add a portion', async () => {
    renderSheet();
    const trout = await rowOf('Grilled trout');
    expect(within(trout).queryByRole('button', { name: '86 Grilled trout' })).not.toBeInTheDocument();
    fireEvent.click(within(trout).getByRole('button', { name: 'Add one portion of Grilled trout' }));
    await waitFor(() => expect(within(trout).getByText('On · 1 left')).toBeInTheDocument());
    expect(callsTo('staff_adjust_stock')[0][1]).toMatchObject({ _menu_item_id: 'trout', _delta: 1 });
  });

  it('shows an 86 at once, then the server\'s time; one key for the tap', async () => {
    let finish: (value: unknown) => void = () => undefined;
    answerRpc((name) => (name === 'staff_set_item_availability'
      ? new Promise((resolve) => { finish = resolve; })
      : undefined));
    renderSheet();
    const soup = await rowOf('Tomato soup');
    fireEvent.click(within(soup).getByRole('button', { name: '86 Tomato soup' }));
    fireEvent.click(screen.getByRole('button', { name: 'Until end of day' }));

    // Before the server answers: the row already says so, and says it is saving.
    expect(within(soup).getByText('Sold out until end of day')).toBeInTheDocument();
    expect(within(soup).getByText('Saving…')).toBeInTheDocument();

    // The call goes out a moment after the tap (changes to one dish run in order): answer it once it is out.
    await waitFor(() => expect(callsTo('staff_set_item_availability')).toHaveLength(1));
    await act(async () => {
      finish({ data: writeAvailability('soup', 'day'), error: null });
    });
    await waitFor(() => expect(within(soup).queryByText('Saving…')).not.toBeInTheDocument());
    expect(within(soup).getByText(/^Sold out until end of service \(\d\d:\d\d\)$/)).toBeInTheDocument();

    const calls = callsTo('staff_set_item_availability');
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toMatchObject({ _menu_item_id: 'soup', _until: 'day' });
    expect(calls[0][1]._idempotency_key).toEqual(expect.any(String));
  });

  it('rolls back and says why when the server refuses; Try again sends the same key', async () => {
    let refuse = true;
    answerRpc((name) => {
      if (name !== 'staff_set_item_availability') return undefined;
      return refuse ? { data: null, error: { message: 'You do not work at this restaurant' } } : undefined;
    });
    renderSheet();
    const bruschetta = await rowOf('Bruschetta');
    fireEvent.click(within(bruschetta).getByRole('button', { name: 'Back on: Bruschetta' }));

    const alert = await within(bruschetta).findByRole('alert');
    expect(alert).toHaveTextContent('Not saved: You do not work at this restaurant');
    // Rolled back to what the server says.
    expect(within(bruschetta).getByText('Sold out until I switch it back on')).toBeInTheDocument();

    refuse = false;
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(within(bruschetta).queryByRole('alert')).not.toBeInTheDocument());
    expect(within(bruschetta).getByText('On')).toBeInTheDocument();

    const calls = callsTo('staff_set_item_availability');
    expect(calls).toHaveLength(2);
    expect(calls[0][1]).toMatchObject({ _until: 'on' });
    expect(calls[1][1]._idempotency_key).toBe(calls[0][1]._idempotency_key);
  });

  it('retries a dropped connection with the same key, and says nothing until it gives up', async () => {
    let attempts = 0;
    answerRpc((name) => {
      if (name !== 'staff_set_item_availability') return undefined;
      attempts += 1;
      if (attempts <= 2) throw new TypeError('Failed to fetch');
      return undefined;
    });
    renderSheet();
    const soup = await rowOf('Tomato soup');
    fireEvent.click(within(soup).getByRole('button', { name: '86 Tomato soup' }));
    fireEvent.click(screen.getByRole('button', { name: 'Until end of service' }));

    await waitFor(() => expect(within(soup).queryByText('Saving…')).not.toBeInTheDocument(), { timeout: 8000 });
    expect(within(soup).queryByRole('alert')).not.toBeInTheDocument();
    const calls = callsTo('staff_set_item_availability');
    expect(calls).toHaveLength(3);
    const keys = new Set(calls.map(([, args]) => (args as { _idempotency_key: string })._idempotency_key));
    expect(keys.size).toBe(1);
    expect(within(soup).getByText(/^Sold out until end of service/)).toBeInTheDocument();
  }, 15000);

  it('takes a portion off a counted dish, one key per tap', async () => {
    renderSheet();
    const soup = await rowOf('Tomato soup');
    fireEvent.click(within(soup).getByRole('button', { name: 'Take one portion of Tomato soup' }));
    await waitFor(() => expect(within(soup).getByText('On · 3 left')).toBeInTheDocument());
    const calls = callsTo('staff_adjust_stock');
    expect(calls).toHaveLength(1);
    expect(calls[0][1]).toMatchObject({ _menu_item_id: 'soup', _delta: -1 });
  });

  it('narrows the list as you type, and says when nothing matches', async () => {
    renderSheet();
    await rowOf('Tomato soup');
    const search = screen.getByRole('searchbox', { name: 'Search dishes' });
    fireEvent.change(search, { target: { value: 'trout' } });
    expect(screen.getByText('Grilled trout', { selector: 'p' })).toBeInTheDocument();
    expect(screen.queryByText('Tomato soup', { selector: 'p' })).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByRole('status')).toHaveTextContent('No dish matches “zzz”.');
  });
});
