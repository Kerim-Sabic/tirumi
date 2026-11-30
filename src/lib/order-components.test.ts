import { describe, expect, it } from 'vitest';
import { formatComponents, formatModifiers, parseModifiers } from '@/lib/order-components';

/**
 * What a cook reads under a dish. The snapshot is written once, when the order
 * is placed: whatever the menu says now, the ticket says what was ordered.
 */

const oat = { option_id: 'o1', group_id: 'g2', group_name: 'Milk', name: 'Oat milk', name_bs: 'Zobeno', name_ar: null, quantity: 1, price_delta_minor: 50, kitchen_label: 'OAT', is_removal: false };
const large = { option_id: 'o2', group_id: 'g1', group_name: 'Size', name: 'Large', name_bs: null, name_ar: null, quantity: 1, price_delta_minor: 100, kitchen_label: 'LARGE', is_removal: false };
const extraShot = { option_id: 'o3', group_id: 'g3', group_name: 'Coffee extras', name: 'Extra shot', name_bs: null, name_ar: null, quantity: 2, price_delta_minor: 100, kitchen_label: null, is_removal: false };
const noOnion = { option_id: 'o4', group_id: 'g5', group_name: 'Leave out', name: 'No onion', name_bs: null, name_ar: null, quantity: 1, price_delta_minor: 0, kitchen_label: 'NO ONION', is_removal: true };

describe('parseModifiers', () => {
  it('reads the snapshot as the kitchen needs it', () => {
    expect(parseModifiers([large, oat])).toEqual([
      { name: 'Large', kitchen_label: 'LARGE', quantity: 1, is_removal: false },
      { name: 'Oat milk', kitchen_label: 'OAT', quantity: 1, is_removal: false },
    ]);
  });

  it('tolerates null, a missing column and junk, without throwing', () => {
    expect(parseModifiers(null)).toEqual([]);
    expect(parseModifiers(undefined)).toEqual([]);
    expect(parseModifiers('Oat milk')).toEqual([]);
    expect(parseModifiers({ name: 'Oat milk' })).toEqual([]);
    expect(parseModifiers([null, 42, 'x', {}, { name: '   ' }, { option_id: 'o9' }])).toEqual([]);
  });

  it('keeps a missing or blank kitchen label as null, and a bad quantity as one', () => {
    const out = parseModifiers([
      { name: 'Decaf', kitchen_label: '   ', quantity: 1 },
      { name: 'Extra shot', kitchen_label: null, quantity: 0 },
      { name: 'Vanilla', quantity: Number.NaN },
      { name: 'Caramel', quantity: '2' },
    ]);
    expect(out.map((m) => [m.kitchen_label, m.quantity])).toEqual([[null, 1], [null, 1], [null, 1], [null, 1]]);
  });

  it('is idempotent, so a parsed list can be parsed again', () => {
    const once = parseModifiers([noOnion, extraShot]);
    expect(parseModifiers(once)).toEqual(once);
  });
});

describe('formatModifiers', () => {
  it('uses the kitchen label when the menu set one, the English name otherwise', () => {
    expect(formatModifiers([oat, extraShot]).map((l) => l.text)).toEqual(['OAT', '2× Extra shot']);
  });

  it('counts only above one', () => {
    expect(formatModifiers([large])).toEqual([{ text: 'LARGE', removal: false, quantity: 1 }]);
    expect(formatModifiers([extraShot])).toEqual([{ text: '2× Extra shot', removal: false, quantity: 2 }]);
  });

  it('flags a removal, and keeps menu order', () => {
    expect(formatModifiers([large, noOnion, oat])).toEqual([
      { text: 'LARGE', removal: false, quantity: 1 },
      { text: 'NO ONION', removal: true, quantity: 1 },
      { text: 'OAT', removal: false, quantity: 1 },
    ]);
  });

  it('leaves out the dish as it comes: a default with no kitchen label is not an instruction', () => {
    const regular = { name: 'Regular', quantity: 1, is_default: true, kitchen_label: null };
    const cow = { name: 'Cow milk', quantity: 1, is_default: true };
    const house = { name: 'House blend', quantity: 1, is_default: true, kitchen_label: 'HOUSE' };
    expect(formatModifiers([regular, cow, oat]).map((l) => l.text)).toEqual(['OAT']);
    // a default the menu gave a kitchen label is printed: the owner asked for it
    expect(formatModifiers([house]).map((l) => l.text)).toEqual(['HOUSE']);
    // an older snapshot does not say which option was the default: everything is shown
    expect(formatModifiers([{ name: 'Regular', quantity: 1 }]).map((l) => l.text)).toEqual(['Regular']);
    expect(formatModifiers([regular, cow])).toEqual([]);
  });

  it('is empty for a line without options, a missing column, or junk', () => {
    expect(formatModifiers([])).toEqual([]);
    expect(formatModifiers(null)).toEqual([]);
    expect(formatModifiers(undefined)).toEqual([]);
    expect(formatModifiers({ not: 'a list' })).toEqual([]);
  });
});

describe('formatComponents', () => {
  it('names the part, and says where it is made when that is not the combo line’s station', () => {
    expect(formatComponents([
      { slot_label: 'Burger', item_id: 'b', name: 'Chicken Burger', station: 'kitchen' },
      { slot_label: 'Drink', item_id: 'd', name: 'Lemonade', station: 'bar' },
    ], 'kitchen')).toEqual(['Burger: Chicken Burger', 'Drink: Lemonade (BAR)']);
  });

  it('is empty for null or junk', () => {
    expect(formatComponents(null)).toEqual([]);
    expect(formatComponents([{ name: 3 }])).toEqual([]);
  });
});
