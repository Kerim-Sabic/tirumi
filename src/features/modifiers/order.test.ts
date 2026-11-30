import { describe, expect, it } from 'vitest';
import { itemsNeedingOptions, orderModifiersField, type CartModifier, type ModifierMenu } from './model';

const cow: CartModifier = { group_id: 'milk', group_name: 'Milk', option_id: 'cow', name: 'Cow milk', quantity: 1, price_delta_minor: 0 };
const oat: CartModifier = { group_id: 'milk', group_name: 'Milk', option_id: 'oat', name: 'Oat milk', quantity: 2, price_delta_minor: 50 };

const opt = (id: string, delta = 0) => ({ id, name: id, name_bs: null, name_ar: null, price_delta_minor: delta, is_default: false, max_quantity: 1, is_removal: false });
const MENU: ModifierMenu = {
  items: { latte: ['milk', 'extras'], burger: ['extras'], soup: [] },
  groups: [
    { id: 'milk', name: 'Milk', name_bs: null, name_ar: null, min_select: 1, max_select: 1, sort_order: 1, options: [opt('cow'), opt('oat', 50)] },
    { id: 'extras', name: 'Extras', name_bs: null, name_ar: null, min_select: 0, max_select: 2, sort_order: 2, options: [opt('shot', 100)] },
    // a group the dish carries but with no option left: not offered, so not required here
    { id: 'empty', name: 'Empty', name_bs: null, name_ar: null, min_select: 1, max_select: 1, sort_order: 3, options: [] },
  ],
};

describe('orderModifiersField: what a line sends', () => {
  it('sends no key for a line without modifiers (quick "+", suggestion, substitute, order again)', () => {
    expect(orderModifiersField(undefined)).toEqual({});
    expect('modifiers' in orderModifiersField(undefined)).toBe(false);
  });

  it('sends the array for a line from the dish sheet, even when empty', () => {
    expect(orderModifiersField([])).toEqual({ modifiers: [] });
  });

  it('sends option id and quantity for each picked option, in order', () => {
    expect(orderModifiersField([cow, oat])).toEqual({
      modifiers: [{ option_id: 'cow', quantity: 1 }, { option_id: 'oat', quantity: 2 }],
    });
  });
});

describe('itemsNeedingOptions: the dishes with a required group', () => {
  it('finds the dishes with a required group on the page', () => {
    expect([...itemsNeedingOptions(MENU, ['latte', 'burger', 'soup'])]).toEqual(['latte']);
  });

  it('ignores ids the menu does not know and an empty page', () => {
    expect(itemsNeedingOptions(MENU, ['unknown']).size).toBe(0);
    expect(itemsNeedingOptions(MENU, []).size).toBe(0);
  });

  it('a dish whose only required group has no option left is not flagged', () => {
    const menu: ModifierMenu = { items: { x: ['empty'] }, groups: MENU.groups };
    expect(itemsNeedingOptions(menu, ['x']).size).toBe(0);
  });
});
