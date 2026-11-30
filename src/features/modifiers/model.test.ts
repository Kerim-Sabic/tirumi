import { describe, expect, it } from 'vitest';
import {
  canPickMore, cleanSelection, defaultSelection, groupsForItem, guestModifierLines, missingGroups, modifiersKey,
  parseModifierMenu, parseSnapshot, priceWithModifiers, selectionDeltaMinor, setOptionQuantity, snapshotToCart,
  staleOptions, toCartModifiers, toSelection, toggleOption, type ModifierGroup,
} from './model';

const opt = (id: string, name: string, delta = 0, extra: Partial<ModifierGroup['options'][number]> = {}) => ({
  id, name, name_bs: null, name_ar: null, price_delta_minor: delta, is_default: false, max_quantity: 1, is_removal: false, ...extra,
});
const MILK: ModifierGroup = {
  id: 'g-milk', name: 'Milk', name_bs: 'Mlijeko', name_ar: null, min_select: 1, max_select: 1, sort_order: 1,
  options: [opt('cow', 'Cow milk', 0, { is_default: true, name_bs: 'Kravlje mlijeko' }), opt('oat', 'Oat milk', 50, { name_bs: 'Zobeno mlijeko' })],
};
const EXTRAS: ModifierGroup = {
  id: 'g-extras', name: 'Extras', name_bs: null, name_ar: null, min_select: 0, max_select: 2, sort_order: 2,
  options: [opt('shot', 'Extra shot', 100, { max_quantity: 3 }), opt('syrup', 'Vanilla syrup', 50), opt('cream', 'Whipped cream', 80)],
};
const LEAVE: ModifierGroup = {
  id: 'g-leave', name: 'Leave out', name_bs: null, name_ar: null, min_select: 0, max_select: 3, sort_order: 3,
  options: [opt('no-onion', 'No onion', 0, { is_removal: true }), opt('no-cheese', 'No cheese', -50, { is_removal: true })],
};
const SIZE: ModifierGroup = {
  id: 'g-size', name: 'Size', name_bs: null, name_ar: null, min_select: 1, max_select: 1, sort_order: 0,
  options: [opt('small', 'Small'), opt('large', 'Large', 150)],
};
const ALL = [MILK, EXTRAS, LEAVE];

describe('parseModifierMenu and groupsForItem', () => {
  it('reads the server answer and keeps the dish order of groups', () => {
    const menu = parseModifierMenu({ items: { latte: ['g-extras', 'g-milk'] }, groups: [MILK, EXTRAS] });
    expect(groupsForItem(menu, 'latte').map((g) => g.id)).toEqual(['g-extras', 'g-milk']);
    expect(groupsForItem(menu, 'espresso')).toEqual([]);
  });
  it('survives null, junk and an older server', () => {
    expect(parseModifierMenu(null)).toEqual({ items: {}, groups: [] });
    expect(parseModifierMenu('nope')).toEqual({ items: {}, groups: [] });
    const menu = parseModifierMenu({ items: { a: 'x', b: ['g', 3] }, groups: [{ id: 'g', name: 'G', options: [{ id: 'o', name: 'O' }, 7, { id: 1 }] }, { nope: true }] });
    expect(menu.items).toEqual({ b: ['g'] });
    expect(menu.groups[0]).toMatchObject({ min_select: 0, max_select: 1, options: [{ id: 'o', price_delta_minor: 0, max_quantity: 1, is_default: false, is_removal: false }] });
  });
  it('does not offer a group whose options are all switched off', () => {
    const menu = parseModifierMenu({ items: { a: ['g'] }, groups: [{ id: 'g', name: 'G', options: [] }] });
    expect(groupsForItem(menu, 'a')).toEqual([]);
  });
});

describe('choosing', () => {
  it('opens with the defaults, never more than the group allows', () => {
    expect(defaultSelection(ALL)).toEqual([{ option_id: 'cow', quantity: 1 }]);
    const two = { ...MILK, options: MILK.options.map((o) => ({ ...o, is_default: true })) };
    expect(defaultSelection([two])).toHaveLength(1);
    expect(defaultSelection([SIZE])).toEqual([]);
  });
  it('swaps inside a single-choice group and cannot clear a required one', () => {
    let sel = defaultSelection(ALL);
    sel = toggleOption(ALL, sel, 'oat');
    expect(sel).toEqual([{ option_id: 'oat', quantity: 1 }]);
    expect(toggleOption(ALL, sel, 'oat')).toEqual(sel);
  });
  it('clears an optional single choice by tapping it again', () => {
    const optional = { ...SIZE, min_select: 0 };
    const sel = toggleOption([optional], [], 'large');
    expect(toggleOption([optional], sel, 'large')).toEqual([]);
  });
  it('stops a multi-choice group at its maximum', () => {
    let sel = toggleOption(ALL, [], 'shot');
    sel = toggleOption(ALL, sel, 'syrup');
    expect(canPickMore(EXTRAS, sel)).toBe(false);
    expect(toggleOption(ALL, sel, 'cream')).toEqual(sel);
    expect(toggleOption(ALL, sel, 'shot')).toEqual([{ option_id: 'syrup', quantity: 1 }]);
    expect(canPickMore(MILK, sel)).toBe(true);
  });
  it('ignores an option the dish does not have', () => {
    expect(toggleOption(ALL, [], 'ghost')).toEqual([]);
    expect(setOptionQuantity(ALL, [], 'ghost', 2)).toEqual([]);
  });
  it('sets a quantity within the limit of the option, and zero removes it', () => {
    let sel = setOptionQuantity(ALL, [], 'shot', 2);
    expect(sel).toEqual([{ option_id: 'shot', quantity: 2 }]);
    sel = setOptionQuantity(ALL, sel, 'shot', 9);
    expect(sel).toEqual([{ option_id: 'shot', quantity: 3 }]);
    expect(setOptionQuantity(ALL, sel, 'shot', 0)).toEqual([]);
    expect(setOptionQuantity(ALL, [], 'syrup', 5)).toEqual([{ option_id: 'syrup', quantity: 1 }]);
  });
  it('names the groups that still need a choice', () => {
    expect(missingGroups([SIZE, MILK], []).map((g) => g.id)).toEqual(['g-size', 'g-milk']);
    expect(missingGroups([SIZE, MILK], [{ option_id: 'large' }, { option_id: 'cow' }])).toEqual([]);
    expect(missingGroups([EXTRAS, LEAVE], [])).toEqual([]);
  });
});

describe('price and identity', () => {
  it('adds the deltas, by quantity, and may go down but never below zero', () => {
    expect(selectionDeltaMinor(ALL, [{ option_id: 'oat' }, { option_id: 'shot', quantity: 2 }, { option_id: 'no-cheese' }])).toBe(50 + 200 - 50);
    expect(selectionDeltaMinor(ALL, [{ option_id: 'ghost' }])).toBe(0);
    expect(priceWithModifiers(4.5, 250)).toBe(7);
    expect(priceWithModifiers(0.3, -50)).toBe(0);
    expect(priceWithModifiers(19.99, 1)).toBe(20);
  });
  it('gives the same key to the same options in any order, another to others', () => {
    const a = toCartModifiers(ALL, [{ option_id: 'shot', quantity: 2 }, { option_id: 'oat' }]);
    const b = toCartModifiers(ALL, [{ option_id: 'oat' }, { option_id: 'shot', quantity: 2 }]);
    expect(modifiersKey(a)).toBe(modifiersKey(b));
    expect(modifiersKey(a)).not.toBe(modifiersKey(toCartModifiers(ALL, [{ option_id: 'cow' }, { option_id: 'shot', quantity: 2 }])));
    expect(modifiersKey(a)).not.toBe(modifiersKey(toCartModifiers(ALL, [{ option_id: 'oat' }, { option_id: 'shot', quantity: 1 }])));
    expect(modifiersKey([])).toBe('');
    expect(modifiersKey(undefined)).toBe('');
  });
  it('keeps the cart modifiers in menu order with names and prices', () => {
    const mods = toCartModifiers(ALL, [{ option_id: 'no-onion' }, { option_id: 'oat' }]);
    expect(mods.map((m) => m.option_id)).toEqual(['oat', 'no-onion']);
    expect(mods[0]).toMatchObject({ group_id: 'g-milk', group_name: 'Milk', group_name_bs: 'Mlijeko', name: 'Oat milk', price_delta_minor: 50, quantity: 1, is_removal: false });
    expect(mods[1].is_removal).toBe(true);
    expect(toSelection(mods)).toEqual([{ option_id: 'oat', quantity: 1 }, { option_id: 'no-onion', quantity: 1 }]);
    expect(toSelection(null)).toEqual([]);
  });
  it('drops picks the menu no longer has, duplicates, and clamps quantities', () => {
    expect(staleOptions(ALL, [{ option_id: 'oat' }, { option_id: 'gone' }])).toEqual(['gone']);
    expect(cleanSelection(ALL, [{ option_id: 'gone' }, { option_id: 'shot', quantity: 7 }, { option_id: 'shot' }, { option_id: 'cow', quantity: 0 }]))
      .toEqual([{ option_id: 'cow', quantity: 1 }, { option_id: 'shot', quantity: 3 }]);
  });
});

describe('showing', () => {
  it('writes guest lines in the language of the guest, with quantities', () => {
    const mods = toCartModifiers(ALL, [{ option_id: 'oat' }, { option_id: 'shot', quantity: 2 }, { option_id: 'no-onion' }]);
    expect(guestModifierLines(mods, 'bs').map((l) => l.text)).toEqual(['Zobeno mlijeko', '2 × Extra shot', 'No onion']);
    expect(guestModifierLines(mods, 'en')[0]).toEqual({ text: 'Oat milk', removal: false, quantity: 1, price_delta_minor: 50 });
    expect(guestModifierLines(mods, 'ar')[2].removal).toBe(true);
    expect(guestModifierLines(null, 'en')).toEqual([]);
  });
  it('reads a stored snapshot, tolerating junk', () => {
    const raw = [
      { group_id: 'g', group_name: 'Milk', option_id: 'oat', name: 'Oat milk', name_bs: null, name_ar: null, quantity: 1, price_delta_minor: 50, kitchen_label: 'OAT', is_removal: false },
      { name: 3 }, null, 'x',
    ];
    expect(parseSnapshot(raw)).toHaveLength(1);
    expect(parseSnapshot(null)).toEqual([]);
    expect(snapshotToCart(raw)).toEqual([{ group_id: 'g', group_name: 'Milk', option_id: 'oat', name: 'Oat milk', name_bs: null, name_ar: null, quantity: 1, price_delta_minor: 50, is_removal: false }]);
    expect(snapshotToCart([{ option_id: 'o', name: 'O', quantity: 0, price_delta_minor: 'x' }])[0]).toMatchObject({ quantity: 1, price_delta_minor: 0 });
  });
});
