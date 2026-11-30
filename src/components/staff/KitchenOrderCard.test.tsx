import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import KitchenOrderCard, { type KitchenItem, type KitchenOrder } from '@/components/staff/KitchenOrderCard';

/**
 * What a cook sees under a dish: the options the guest chose, and a removal
 * ("NO ONION") emphasised, because a missed one is the dish sent back.
 */

const at = new Date('2026-11-29T19:00:00.000Z').toISOString();

const latte: KitchenItem = {
  id: 'oi-latte', quantity: 1, unit_price: 4, notes: null, status: 'pending', station: 'kitchen',
  started_at: null, ready_at: null, menu_item_name: 'Latte', allergens: null,
  modifiers: [
    { name: 'Large', kitchen_label: 'LARGE', quantity: 1, is_removal: false },
    { name: 'Oat milk', kitchen_label: 'OAT', quantity: 1, is_removal: false },
    { name: 'Extra shot', kitchen_label: null, quantity: 2, is_removal: false },
  ],
};

const burger: KitchenItem = {
  id: 'oi-burger', quantity: 1, unit_price: 18, notes: null, status: 'pending', station: 'kitchen',
  started_at: null, ready_at: null, menu_item_name: 'Casa Burger', allergens: null,
  modifiers: [
    { name: 'No onion', kitchen_label: 'NO ONION', quantity: 1, is_removal: true },
    { name: 'Extra cheese', kitchen_label: null, quantity: 1, is_removal: false },
  ],
};

const plain: KitchenItem = {
  id: 'oi-tea', quantity: 1, unit_price: 3, notes: null, status: 'pending', station: 'kitchen',
  started_at: null, ready_at: null, menu_item_name: 'Tea', allergens: null,
};

const order = (items: KitchenItem[]): KitchenOrder => ({
  id: 'order-1', order_code: '047', status: 'pending', total: 25, tip_amount: null, payment_method: 'cash',
  payment_status: 'unpaid', notes: null, created_at: at, released_to_kitchen_at: at, confirmed_at: null,
  preparing_at: null, ready_at: null, served_at: null, table_number: 7, guest_name: null, section_id: null,
  section_name: null, section_color: null, items,
});

const noop = async () => undefined;
const renderCard = (items: KitchenItem[]) => render(
  <KitchenOrderCard
    order={order(items)}
    station="all"
    undoSeconds={0}
    showStatus={false}
    failedPrint={false}
    onBumpItem={noop}
    onBumpMany={noop}
    onAdvanceOrder={noop}
    onRevertOrder={noop}
    onCancel={vi.fn()}
    onPrint={vi.fn()}
    onExport={vi.fn()}
  />,
);

afterEach(() => cleanup());

describe('kitchen card: options under the dish', () => {
  it('lists the options under their dish, the kitchen label where there is one', () => {
    renderCard([latte]);
    const options = screen.getByTestId('line-options');
    expect(within(options).getAllByRole('listitem').map((li) => li.textContent?.replace('· ', ''))).toEqual(['LARGE', 'OAT', '2× Extra shot']);
    // Only the options of this line, not the dish's name in them.
    expect(screen.getByText(/Latte/)).toBeInTheDocument();
  });

  it('emphasises a removal in the note tone, bold, on its own', () => {
    renderCard([burger]);
    const removal = screen.getByTestId('line-removal');
    expect(removal).toHaveTextContent('NO ONION');
    expect(removal.className).toContain('font-bold');
    expect(removal.className).toContain('text-[hsl(30_70%_20%)]');
    // The plain option is not bold and not in the removal tone.
    const extra = within(screen.getByTestId('line-options')).getByText(/Extra cheese/);
    expect(extra.closest('li')?.className).not.toContain('font-bold');
    expect(screen.getAllByTestId('line-removal')).toHaveLength(1);
  });

  it('keeps the menu’s order, so a removal sits where the menu puts it', () => {
    renderCard([{
      ...burger,
      modifiers: [
        { name: 'Extra cheese', kitchen_label: null, quantity: 1, is_removal: false },
        { name: 'No onion', kitchen_label: 'NO ONION', quantity: 1, is_removal: true },
        { name: 'Jalapeños', kitchen_label: null, quantity: 1, is_removal: false },
      ],
    }]);
    const items = within(screen.getByTestId('line-options')).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['· Extra cheese', 'NO ONION', '· Jalapeños']);
  });

  it('a dish without options shows no options block', () => {
    renderCard([plain]);
    expect(screen.queryByTestId('line-options')).toBeNull();
    expect(screen.getByText(/Tea/)).toBeInTheDocument();
  });

  it('shows each line’s own options when the order has several dishes', () => {
    renderCard([latte, burger, plain]);
    const blocks = screen.getAllByTestId('line-options');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toHaveTextContent('LARGE');
    expect(blocks[1]).toHaveTextContent('NO ONION');
  });

  it('tolerates a row from before the migration, with no modifiers at all', () => {
    const { container } = renderCard([{ ...plain, modifiers: undefined }]);
    expect(container.querySelector('[data-testid="line-options"]')).toBeNull();
  });
});
