import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  dishes: [
    { id: 'm-cap', name: 'Cappuccino', price: 3.5, food_cost: 0.79 },
    { id: 'm-tea', name: 'Tea', price: 2.5, food_cost: null },
  ],
  computed: [{ id: 'm-cap', food_cost_source: 'recipe' }] as { id: string; food_cost_source: string }[],
  ignoresFilter: false,
  columnMissing: false,
  updates: [] as { values: unknown; id: string }[],
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: (columns: string) => (columns.includes('name')
        ? { order: () => Promise.resolve({ data: db.dishes, error: null }) }
        : { eq: () => Promise.resolve(db.columnMissing ? { data: null, error: { message: 'column does not exist' } } : { data: db.ignoresFilter ? db.dishes : db.computed, error: null }) }),
      update: (values: unknown) => ({ eq: (_c: string, id: string) => { db.updates.push({ values, id }); return Promise.resolve({ error: null }); } }),
    }),
  },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import DishCostEditor from './DishCostEditor';

afterEach(() => { db.columnMissing = false; db.ignoresFilter = false; db.updates = []; });

describe('what each dish costs you', () => {
  it('shows a cost worked out from a recipe, and does not let it be typed over', async () => {
    render(<DishCostEditor rows={null} />);
    const computed = await screen.findByLabelText(/Ingredient cost of Cappuccino/);
    expect(computed).toBeDisabled();
    expect(screen.getByText(/From its recipe · Keeps/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Ingredient cost of Tea/)).toBeEnabled();
  });

  it('still takes a typed cost for a dish with no recipe', async () => {
    render(<DishCostEditor rows={null} />);
    const tea = await screen.findByLabelText(/Ingredient cost of Tea/);
    fireEvent.change(tea, { target: { value: '0,60' } });
    fireEvent.blur(tea);
    await waitFor(() => expect(db.updates).toEqual([{ values: { food_cost: 0.6 }, id: 'm-tea' }]));
  });

  it('keeps working on a database that does not have the recipe column yet', async () => {
    db.columnMissing = true;
    render(<DishCostEditor rows={null} />);
    expect(await screen.findByLabelText(/Ingredient cost of Cappuccino/)).toBeEnabled();
  });

  it('does not switch every dish off when the answer ignores the filter', async () => {
    db.ignoresFilter = true;
    render(<DishCostEditor rows={null} />);
    expect(await screen.findByLabelText(/Ingredient cost of Tea/)).toBeEnabled();
    expect(screen.getByLabelText(/Ingredient cost of Cappuccino/)).toBeEnabled();
  });
});
