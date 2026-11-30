import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { AdminGroup } from './api';

const api = vi.hoisted(() => ({
  saveGroup: vi.fn(),
  setItemGroups: vi.fn(),
  fetchItemGroupIds: vi.fn(),
  library: [] as AdminGroup[],
  keys: 0,
}));

vi.mock('./api', () => ({
  modifierKeys: {
    item: (id: string) => ['modifiers', 'item', id],
    library: (v: string | null) => ['modifiers', 'library', v],
    links: (id: string) => ['modifiers', 'links', id],
  },
  newIdempotencyKey: () => `key-${(api.keys += 1)}`,
  saveGroup: api.saveGroup,
  setItemGroups: api.setItemGroups,
  fetchItemGroupIds: api.fetchItemGroupIds,
  useInvalidateModifiers: () => () => Promise.resolve(),
  useLibrary: () => ({ data: api.library, isLoading: false, error: null, refetch: vi.fn() }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }) }) }) },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

// jsdom has no layout: the editor scrolls to the first problem.
Element.prototype.scrollIntoView ??= vi.fn();

import GroupEditor from './GroupEditor';
import ItemModifierGroups from './ItemModifierGroups';

const milk: AdminGroup = {
  id: 'g-milk', name: 'Milk', name_bs: 'Mlijeko', name_ar: null, min_select: 1, max_select: 1, sort_order: 2, is_active: true, item_count: 3,
  options: [
    { id: 'o-cow', name: 'Cow milk', name_bs: null, name_ar: null, price_delta_minor: 0, is_default: true, max_quantity: 1, is_available: true, kitchen_label: null, is_removal: false },
    { id: 'o-oat', name: 'Oat milk', name_bs: null, name_ar: null, price_delta_minor: 50, is_default: false, max_quantity: 1, is_available: true, kitchen_label: 'OAT', is_removal: false },
  ],
};
const size: AdminGroup = { ...milk, id: 'g-size', name: 'Size', sort_order: 1 };
const leave: AdminGroup = { ...milk, id: 'g-leave', name: 'Leave out', min_select: 0, max_select: 2, sort_order: 3 };

const withQuery = (node: ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider>
);

afterEach(() => {
  api.saveGroup.mockReset();
  api.setItemGroups.mockReset();
  api.fetchItemGroupIds.mockReset();
  api.library = [];
});

describe('the group editor', () => {
  it('says what to fix instead of saving, then saves once it is right', async () => {
    const onSaved = vi.fn();
    const onOpenChange = vi.fn();
    api.saveGroup.mockImplementation(async (g: AdminGroup) => ({ ...g, id: 'g-new' }));
    render(<GroupEditor open group={null} sortOrder={4} onSaved={onSaved} onOpenChange={onOpenChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add group' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('2 things to fix before saving. The first: Give the group a name in English');
    expect(api.saveGroup).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Group name in English'), { target: { value: 'Sauce' } });
    fireEvent.change(screen.getByLabelText('Name of option 1 in English'), { target: { value: 'Garlic' } });
    fireEvent.change(screen.getByLabelText('Price change (KM)'), { target: { value: '0,50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add group' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.saveGroup).toHaveBeenCalledTimes(1);
    const [payload, key] = api.saveGroup.mock.calls[0];
    expect(payload).toMatchObject({ name: 'Sauce', min_select: 0, max_select: 1, sort_order: 4, is_active: true });
    expect(payload.options).toEqual([expect.objectContaining({ name: 'Garlic', price_delta_minor: 50 })]);
    expect(key).toMatch(/^key-/);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('shows the server\'s refusal, and Try again sends the same group with the same key', async () => {
    const onSaved = vi.fn();
    api.saveGroup
      .mockRejectedValueOnce({ message: 'Only an admin can change modifiers', code: '42501' })
      .mockImplementationOnce(async (g: AdminGroup) => g);
    render(<GroupEditor open group={milk} sortOrder={9} onSaved={onSaved} onOpenChange={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved: Only an admin of this restaurant can change options.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.saveGroup).toHaveBeenCalledTimes(2);
    expect(api.saveGroup.mock.calls[1][1]).toBe(api.saveGroup.mock.calls[0][1]);
    expect(api.saveGroup.mock.calls[1][0]).toEqual(api.saveGroup.mock.calls[0][0]);
  });

  it('edits an option: price change, order, and a second default is refused for a single choice', async () => {
    api.saveGroup.mockImplementation(async (g: AdminGroup) => g);
    render(<GroupEditor open group={milk} sortOrder={9} onSaved={vi.fn()} onOpenChange={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /^Oat milk/ }));
    fireEvent.change(screen.getByLabelText('Price change (KM)'), { target: { value: '-0,30' } });
    fireEvent.click(screen.getAllByRole('switch', { name: 'Selected at the start' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('only one option can be selected at the start');
    expect(api.saveGroup).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole('switch', { name: 'Selected at the start' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Move Oat milk up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.saveGroup).toHaveBeenCalledTimes(1));
    const options = api.saveGroup.mock.calls[0][0].options;
    expect(options.map((o: { name: string; price_delta_minor: number; id: string }) => [o.id, o.name, o.price_delta_minor])).toEqual([
      ['o-oat', 'Oat milk', -30], ['o-cow', 'Cow milk', 0],
    ]);
  });
});

describe('the dish\'s options panel', () => {
  it('asks for the dish to be saved first when it has no id yet', () => {
    render(withQuery(<ItemModifierGroups venueId="v1" venueSlug="casa" itemId="" />));
    expect(screen.getByText('Save the dish first, then add options.')).toBeInTheDocument();
  });

  it('lists the dish\'s groups in order; add, move and remove each save the whole list at once', async () => {
    api.library = [size, milk, leave];
    api.fetchItemGroupIds.mockResolvedValue(['g-milk', 'g-size']);
    api.setItemGroups.mockImplementation(async (_item: string, ids: string[]) => ids);
    render(withQuery(<ItemModifierGroups venueId="v1" venueSlug="casa" itemId="dish-1" />));

    const list = await screen.findByRole('list', { name: /option groups, in the order/ });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([expect.stringMatching(/^Milk/), expect.stringMatching(/^Size/)]);

    fireEvent.click(screen.getByRole('button', { name: 'Move Size up' }));
    await waitFor(() => expect(api.setItemGroups).toHaveBeenLastCalledWith('dish-1', ['g-size', 'g-milk'], expect.stringMatching(/^key-/)));

    fireEvent.change(screen.getByLabelText('Add a group'), { target: { value: 'g-leave' } });
    await waitFor(() => expect(api.setItemGroups).toHaveBeenLastCalledWith('dish-1', ['g-size', 'g-milk', 'g-leave'], expect.any(String)));

    fireEvent.click(screen.getByRole('button', { name: 'Remove Milk from this dish' }));
    await waitFor(() => expect(api.setItemGroups).toHaveBeenLastCalledWith('dish-1', ['g-size', 'g-leave'], expect.any(String)));
    expect(await screen.findByText(/Saved. Guests see the change now./)).toBeInTheDocument();
    const keys = api.setItemGroups.mock.calls.map((c) => c[2]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('keeps a failure on screen; Try again sends the same list with the same key', async () => {
    api.library = [size, milk];
    api.fetchItemGroupIds.mockResolvedValue([]);
    api.setItemGroups.mockRejectedValueOnce({ message: 'Unknown dish', code: 'P0002' }).mockImplementationOnce(async (_i: string, ids: string[]) => ids);
    render(withQuery(<ItemModifierGroups venueId="v1" venueSlug="casa" itemId="dish-1" />));

    fireEvent.change(await screen.findByLabelText('Add a group'), { target: { value: 'g-size' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved: Unknown dish');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(api.setItemGroups).toHaveBeenCalledTimes(2));
    expect(api.setItemGroups.mock.calls[1]).toEqual(api.setItemGroups.mock.calls[0]);
    expect(await screen.findByText(/Saved/)).toBeInTheDocument();
  });
});
