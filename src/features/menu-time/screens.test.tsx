import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const from = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn(), from: (t: string) => from(t) } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { supabase } from '@/integrations/supabase/client';
import { localBusinessDay } from '@/lib/promotions';
import { DaypartEditor } from './DaypartEditor';
import DailyMenuPage from './DailyMenuPage';
import StockPage from './StockPage';
import type { PickerDish } from './admin-model';
import type { Daypart } from './model';

const rpc = supabase.rpc as unknown as ReturnType<typeof vi.fn>;
afterEach(() => { rpc.mockReset(); from.mockReset(); });

beforeAll(() => {
  // Radix measures its checkboxes and switches; jsdom has no ResizeObserver.
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});

/** A PostgREST query builder that resolves to `result` whatever is chained on it. */
const builder = (result: unknown) => {
  const b: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'gte', 'lte', 'in', 'eq']) b[m] = () => b;
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return b;
};

const wrap = (ui: ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>,
);

const dish = (id: string, name: string, over: Partial<PickerDish> = {}): PickerDish => ({
  id, name, name_bs: null, name_ar: null, price: 9.5, is_available: true, unavailable_until: null,
  category: 'Mains', section: 'Grill', categoryOrder: 0, sectionOrder: 0, order: 0, ...over,
});

/** The menu as categories → sections → dishes, the shape fetchMenuDishes reads. */
const MENU = [{
  id: 'cat', name: 'Mains', sort_order: 0,
  subcategories: [{
    id: 'sub', name: 'Burgers & Grill', sort_order: 0,
    menu_items: [
      { id: 'combo', name: 'Burger Combo', name_bs: null, name_ar: null, price: 21, sort_order: 0, is_available: true, unavailable_until: null },
      { id: 'cake', name: 'Chocolate Lava Cake', name_bs: null, name_ar: null, price: 12, sort_order: 1, is_available: false, unavailable_until: null },
      { id: 'burger', name: 'Casa Burger', name_bs: null, name_ar: null, price: 16.5, sort_order: 2, is_available: true, unavailable_until: null },
      { id: 'soup', name: 'Wild Mushroom Soup', name_bs: null, name_ar: null, price: 8.5, sort_order: 3, is_available: true, unavailable_until: null },
    ],
  }],
}];

describe('the menu time editor', () => {
  const dishes = [dish('fries', 'Parmesan Fries'), dish('cola', 'Coca-Cola', { category: 'Drinks', categoryOrder: 1 })];

  it('explains an empty save without sending it, then sends a night across midnight', async () => {
    rpc.mockResolvedValue({ data: { id: 'n', name: 'Late night', item_ids: ['fries'] }, error: null });
    const onClose = vi.fn();
    wrap(<DaypartEditor open daypart={null} dayparts={[]} dishes={dishes} onClose={onClose} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add menu time' }));
    expect(await screen.findByText('Give it a name in English, for example Lunch.')).toBeInTheDocument();
    expect(screen.getByText('Choose when it starts.')).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Name in English'), { target: { value: 'Late night' } });
    for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Sunday']) fireEvent.click(screen.getByRole('button', { name: day }));
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '22:00' } });
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '02:00' } });
    expect(screen.getByText(/crosses midnight/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /Parmesan Fries/ }));
    expect(screen.getByText('Chosen:').closest('p')).toHaveTextContent('Chosen: Parmesan Fries');
    fireEvent.click(screen.getByRole('button', { name: 'Add menu time' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(rpc).toHaveBeenCalledWith('admin_save_daypart', {
      _daypart: { name: 'Late night', name_bs: null, name_ar: null, days_of_week: [5, 6], starts_at: '22:00', ends_at: '02:00', priority: 0, is_active: true, item_ids: ['fries'] },
      _idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  });

  it('shows the server’s refusal, keeps the key for Try again, and takes a new one for a changed save', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'A dish on this daypart is not on this restaurant\'s menu', code: '22023' } });
    const lunch: Daypart = {
      id: 'l', venue_id: 'v', name: 'Lunch', name_bs: null, name_ar: null, days_of_week: null,
      starts_at: '11:30', ends_at: '16:00', priority: 2, is_active: true, item_ids: ['fries'],
    };
    wrap(<DaypartEditor open daypart={lunch} dayparts={[lunch]} dishes={dishes} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save: A dish on this daypart is not on this restaurant\'s menu');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(rpc.mock.calls[1][1]._idempotency_key).toBe(rpc.mock.calls[0][1]._idempotency_key);
    expect(rpc.mock.calls[0][1]._daypart).toMatchObject({ id: 'l', priority: 2, days_of_week: null });

    fireEvent.change(screen.getByLabelText('Name in English'), { target: { value: 'Lunchtime' } });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(3));
    expect(rpc.mock.calls[2][1]._idempotency_key).not.toBe(rpc.mock.calls[0][1]._idempotency_key);
  });
});

describe('the stock screen', () => {
  const tables = (stock: unknown[]) => (t: string) => builder(
    t === 'categories' ? { data: MENU, error: null }
      : t === 'menu_item_stock' ? { data: stock, error: null }
        : { data: [], error: null },
  );

  it('says where each dish stands in words, and − / + send one step', async () => {
    from.mockImplementation(tables([
      { menu_item_id: 'combo', remaining: 3, reset_to: 3, reset_policy: 'daily', low_threshold: 5, closed_by_stock: false, last_reset_day: null, updated_at: '' },
      { menu_item_id: 'cake', remaining: 0, reset_to: null, reset_policy: 'none', low_threshold: 2, closed_by_stock: true, last_reset_day: null, updated_at: '' },
    ]));
    rpc.mockImplementation((name: string) => Promise.resolve(name === 'guest_get_menu_time'
      ? { data: { stock_enabled: true, dayparts_enabled: true, dayparts: [], items: [] }, error: null }
      : { data: { menu_item_id: 'combo', remaining: 4 }, error: null }));
    wrap(<StockPage />);

    expect(await screen.findByText('Low: 3 left')).toBeInTheDocument();
    expect(screen.getByText('Sold out: none left')).toBeInTheDocument();
    expect(screen.getByText(/back to 3 each day · low at 5/)).toBeInTheDocument();
    // Only counted or sold-out dishes until asked for all.
    expect(screen.queryByText('Casa Burger')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'All dishes' }));
    const burger = screen.getByText('Casa Burger').closest('li')!;
    expect(within(burger).getByText('Not counted')).toBeInTheDocument();
    expect(within(burger).queryByRole('button', { name: /One more/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'One more Burger Combo' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('staff_adjust_stock', {
      _menu_item_id: 'combo', _delta: 1, _idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
    }));
    // At 0 there is nothing to take away.
    expect(screen.getByRole('button', { name: 'One less Chocolate Lava Cake' })).toBeDisabled();
  });

  it('sets a count that starts again each day, and checks it first', async () => {
    from.mockImplementation(tables([]));
    rpc.mockImplementation((name: string) => Promise.resolve(name === 'guest_get_menu_time'
      ? { data: null, error: null }
      : { data: { menu_item_id: 'burger', remaining: 20 }, error: null }));
    wrap(<StockPage />);
    fireEvent.change(await screen.findByLabelText('Find a dish'), { target: { value: 'casa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Count Casa Burger' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Every day' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save count' }));
    expect(await within(dialog).findByText(/how many are left/)).toBeInTheDocument();
    expect(within(dialog).getByText(/number it goes back to/)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Left now'), { target: { value: '20' } });
    fireEvent.change(within(dialog).getByLabelText('Goes back to'), { target: { value: '20' } });
    fireEvent.change(within(dialog).getByLabelText('Low at (optional)'), { target: { value: '4' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save count' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_set_stock', {
      _menu_item_id: 'burger', _remaining: 20, _reset_to: 20, _reset_policy: 'daily', _low_threshold: 4,
      _idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
    }));
  });
});

describe('the daily menu', () => {
  it('will not publish an empty menu, then publishes the chosen dishes in order', async () => {
    const today = localBusinessDay();
    from.mockImplementation((t: string) => builder(t === 'categories' ? { data: MENU, error: null } : { data: [], error: null }));
    rpc.mockResolvedValue({
      data: { id: 'm', venue_id: 'v', day: today, title: 'Daily menu', title_bs: 'Dnevni meni', title_ar: null, note: null, note_bs: null, note_ar: null, published: true, published_at: null, currency: 'BAM', entries: [] },
      error: null,
    });
    wrap(<DailyMenuPage />);

    expect(await screen.findByText('No daily menu for this day yet. Add dishes, then publish.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Add at least one dish before you publish.')).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Add dishes' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Wild Mushroom Soup/ }));
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /Casa Burger/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Done (2 chosen)' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Move Casa Burger up' }));

    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Publish' })); });
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('admin_publish_daily_menu', {
      _menu: {
        day: today, title: 'Daily menu', title_bs: 'Dnevni meni', title_ar: 'قائمة اليوم', note: null, note_bs: null, note_ar: null,
        entries: [{ menu_item_id: 'burger', sort_order: 1 }, { menu_item_id: 'soup', sort_order: 2 }],
      },
      _idempotency_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
    }));
  });
});
