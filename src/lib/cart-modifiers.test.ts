import { beforeEach, describe, expect, it } from 'vitest';
import { useCartStore, type CartModifier } from '@/lib/cart-store';
import { rememberPrices } from '@/lib/promotions';

const mod = (option_id: string, price_delta_minor = 0, quantity = 1, extra: Partial<CartModifier> = {}): CartModifier => ({
  group_id: `g-${option_id}`, group_name: 'Group', option_id, name: option_id, quantity, price_delta_minor, ...extra,
});

const OAT = mod('oat', 50);
const COW = mod('cow', 0);
const LARGE = mod('large', 100);
const SHOT2 = mod('shot', 100, 2);

const latte = (modifiers: CartModifier[] | undefined, price: number, extra: Record<string, unknown> = {}) => ({
  id: 'latte', name: 'Latte', price, ...(modifiers ? { modifiers } : {}), ...extra,
});

beforeEach(() => useCartStore.setState({ items: [], unavailableIds: [], checkoutKey: null }));

describe('cart lines with options', () => {
  it('merges two lines with the same options, whatever order they were picked in', () => {
    const { addItem } = useCartStore.getState();
    addItem(latte([OAT, LARGE], 5.5));
    addItem(latte([LARGE, OAT], 5.5));
    const { items } = useCartStore.getState();
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe(2);
    expect(items[0].modifiers?.map((m) => m.option_id)).toEqual(['oat', 'large']);
  });

  it('keeps different options on their own lines, and apart from a plain line', () => {
    const { addItem } = useCartStore.getState();
    addItem(latte([OAT], 4.5));
    addItem(latte([COW], 4));
    addItem(latte(undefined, 4));
    const { items, total } = useCartStore.getState();
    expect(items).toHaveLength(3);
    expect(new Set(items.map((i) => i.id)).size).toBe(3);
    expect(total()).toBe(12.5);
  });

  it('counts an option quantity in the identity (one extra shot is not two)', () => {
    const { addItem } = useCartStore.getState();
    addItem(latte([mod('shot', 100, 1)], 5));
    addItem(latte([SHOT2], 6));
    expect(useCartStore.getState().items).toHaveLength(2);
  });

  it('keeps the line id of a plain dish as it was (old carts and links keep working)', () => {
    useCartStore.getState().addItem(latte(undefined, 4));
    useCartStore.getState().addItem(latte([], 4));
    const { items } = useCartStore.getState();
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe('latte');
    expect(items[0].modifiers).toBeUndefined();
  });

  it('a note and options both separate lines', () => {
    const { addItem } = useCartStore.getState();
    addItem(latte([OAT], 4.5, { notes: 'extra hot' }));
    addItem(latte([OAT], 4.5));
    expect(useCartStore.getState().items).toHaveLength(2);
  });

  it('adds the options on top of the price book when the dish is known there', () => {
    rememberPrices([{ id: 'latte-pb', price: 4 } as never]);
    useCartStore.getState().addItem({ id: 'latte-pb', name: 'Latte', price: 99, modifiers: [OAT, SHOT2] });
    // 4.00 + 0.50 + 2 × 1.00
    expect(useCartStore.getState().items[0].price).toBe(6.5);
  });

  it('reprice keeps the option deltas when the base price moves', () => {
    useCartStore.getState().addItem(latte([OAT, SHOT2], 6.5));
    const moved = useCartStore.getState().reprice([{ id: 'latte', price: 4.2, name: 'Latte' }]);
    expect(moved).toBe(true);
    // 4.20 + 0.50 + 2.00
    expect(useCartStore.getState().items[0].price).toBe(6.7);
    expect(useCartStore.getState().items[0].modifiers).toHaveLength(2);
  });

  it('reprice with a sale keeps the options on both the sale and the regular price', () => {
    useCartStore.getState().addItem(latte([OAT], 4.5));
    const now = Date.parse('2026-12-01T12:00:00Z');
    useCartStore.getState().reprice([{
      id: 'latte', price: 4, name: 'Latte', sale_kind: 'percent', sale_value: 50,
      sale_starts_at: '2026-12-01T00:00:00Z', sale_ends_at: '2026-12-02T00:00:00Z',
    } as never], null, now);
    const line = useCartStore.getState().items[0];
    expect(line.price).toBe(2.5);
    expect(line.regularPrice).toBe(4.5);
  });

  it('a negative option never takes a line below zero', () => {
    useCartStore.getState().addItem(latte([mod('no-cheese', -300)], 0));
    useCartStore.getState().reprice([{ id: 'latte', price: 2, name: 'Latte' }]);
    expect(useCartStore.getState().items[0].price).toBe(0);
  });

  it('a cart saved before options existed still loads, prices and merges', () => {
    // As persisted by the old store: no `modifiers` key anywhere.
    useCartStore.setState({ items: [{ id: 'latte', menuItemId: 'latte', name: 'Latte', price: 4, quantity: 2 }] });
    useCartStore.getState().addItem(latte(undefined, 4));
    useCartStore.getState().reprice([{ id: 'latte', price: 4.5, name: 'Latte' }]);
    const { items, total } = useCartStore.getState();
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe(3);
    expect(total()).toBe(13.5);
  });

  it('removing a line with options leaves the other options line alone', () => {
    const { addItem } = useCartStore.getState();
    addItem(latte([OAT], 4.5));
    addItem(latte([COW], 4));
    const oat = useCartStore.getState().items.find((i) => i.modifiers?.[0].option_id === 'oat')!;
    useCartStore.getState().removeItem(oat.id);
    const { items } = useCartStore.getState();
    expect(items).toHaveLength(1);
    expect(items[0].modifiers?.[0].option_id).toBe('cow');
  });

  it('a dish-sheet line with no option picked keeps [] (strict on the server); a quick add keeps none', () => {
    useCartStore.getState().addItem(latte([], 4));
    expect(useCartStore.getState().items[0].modifiers).toEqual([]);
    // Same identity as a quick add: they merge, and the line keeps the first one's shape.
    useCartStore.getState().addItem(latte(undefined, 4));
    const { items } = useCartStore.getState();
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe(2);
  });
});
