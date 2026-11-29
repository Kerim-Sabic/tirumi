import { describe, expect, it, vi } from 'vitest';
import type { AdminGroup } from './api';
import {
  addableGroups, checkGroup, deltaInput, deltaLabel, errorText, isTransient, keyFor, linkedGroups, move,
  newGroupDraft, newOptionDraft, nextSortOrder, optionKeysWithProblems, parseDeltaKm, retryOnce, ruleLabel,
  ruleSentence, toDraft, toPayload, withActive, type GroupDraft,
} from './admin-model';

const milk: AdminGroup = {
  id: 'g-milk', name: 'Milk', name_bs: 'Mlijeko', name_ar: 'الحليب', min_select: 1, max_select: 1, sort_order: 2, is_active: true, item_count: 6,
  options: [
    { id: 'o-cow', name: 'Cow milk', name_bs: 'Kravlje mlijeko', name_ar: null, price_delta_minor: 0, is_default: true, max_quantity: 1, is_available: true, kitchen_label: null, is_removal: false },
    { id: 'o-oat', name: 'Oat milk', name_bs: null, name_ar: null, price_delta_minor: 50, is_default: false, max_quantity: 1, is_available: true, kitchen_label: 'OAT', is_removal: false },
  ],
};

const draftWith = (patch: Partial<GroupDraft>, options = toDraft(milk).options): GroupDraft => ({ ...toDraft(milk), options, ...patch });
const messages = (d: GroupDraft) => checkGroup(d).map((p) => p.message);

describe('price change in KM ↔ minor units', () => {
  it('reads what an owner types, comma or dot, signed or not', () => {
    expect(parseDeltaKm('')).toBe(0);
    expect(parseDeltaKm('  ')).toBe(0);
    expect(parseDeltaKm('0,50')).toBe(50);
    expect(parseDeltaKm('0.5')).toBe(50);
    expect(parseDeltaKm('1')).toBe(100);
    expect(parseDeltaKm('+1.25')).toBe(125);
    expect(parseDeltaKm('-0,50')).toBe(-50);
    expect(parseDeltaKm('−0,50')).toBe(-50);
    expect(parseDeltaKm('2.50 KM')).toBe(250);
    expect(parseDeltaKm('1000')).toBe(100000);
  });

  it('refuses what is not an amount', () => {
    for (const bad of ['abc', '1.234', '1,2,3', '-', '+', '--1', '1 2', '0x10', '1e3']) expect(parseDeltaKm(bad)).toBeNull();
  });

  it('writes minor units back for the field and for a list, never through floats', () => {
    expect(deltaInput(0)).toBe('');
    expect(deltaInput(50)).toBe('0.50');
    expect(deltaInput(-150)).toBe('-1.50');
    expect(deltaInput(100000)).toBe('1000.00');
    expect(deltaLabel(0)).toBe('');
    expect(deltaLabel(50)).toBe('+0.50');
    expect(deltaLabel(-5)).toBe('−0.05');
    for (const minor of [1, 7, 10, 99, 101, 1999, -1, -250]) expect(parseDeltaKm(deltaInput(minor))).toBe(minor);
  });
});

describe('plain words for a group', () => {
  it('says required or optional and how many', () => {
    expect(ruleLabel(1, 1)).toBe('Required · choose 1');
    expect(ruleLabel(0, 1)).toBe('Optional · choose 1');
    expect(ruleLabel(0, 3)).toBe('Optional · up to 3');
    expect(ruleLabel(2, 2)).toBe('Required · choose 2');
    expect(ruleLabel(1, 3)).toBe('Required · choose 1 to 3');
    expect(ruleSentence(1, 1)).toMatch(/exactly one option/);
    expect(ruleSentence(0, 3)).toBe('Guests may pick up to 3 options, or none.');
  });
});

describe('drafts', () => {
  it('round-trips a saved group into the form and back unchanged', () => {
    const { item_count: _ignored, ...saved } = milk;
    expect(toPayload(toDraft(milk))).toEqual(saved);
  });

  it('trims names, empties become null, a new group and option carry no id', () => {
    const d = newGroupDraft(4);
    d.name = '  Size ';
    d.name_bs = '  ';
    d.options[0].name = ' Large ';
    d.options[0].price = '1,00';
    d.options[0].kitchen_label = ' ';
    const p = toPayload(d);
    expect(p).toMatchObject({ name: 'Size', name_bs: null, sort_order: 4, min_select: 0, max_select: 1, is_active: true });
    expect(p).not.toHaveProperty('id');
    expect(p.options[0]).toEqual({ name: 'Large', name_bs: null, name_ar: null, price_delta_minor: 100, is_default: false, max_quantity: 1, is_available: true, kitchen_label: null, is_removal: false });
  });

  it('switching a group off keeps every option (the server deletes what is left out)', () => {
    const off = withActive(milk, false);
    expect(off.is_active).toBe(false);
    expect(off.options).toHaveLength(2);
    expect(off).not.toHaveProperty('item_count');
  });

  it('gives each new option its own row key', () => {
    expect(newOptionDraft().key).not.toBe(newOptionDraft().key);
  });
});

describe('checks before saving', () => {
  it('passes a correct group', () => {
    expect(checkGroup(toDraft(milk))).toEqual([]);
  });

  it('needs a name and at least one option', () => {
    expect(messages(draftWith({ name: ' ' }))).toEqual(['Give the group a name in English, e.g. Milk or Size.']);
    expect(messages(draftWith({ min_select: 0 }, []))).toContain('Add at least one option.');
  });

  it('keeps "must choose" at or below "may choose up to", and that at or below the options', () => {
    expect(messages(draftWith({ min_select: 2, max_select: 1 }))[0]).toMatch(/can't be more than/);
    expect(messages(draftWith({ min_select: 0, max_select: 3 }))).toEqual(['Guests may choose up to 3, but the group has 2 options. Lower the number or add options.']);
    expect(messages(draftWith({ min_select: 0, max_select: 0 }))[0]).toMatch(/1 or more/);
  });

  it('allows at most 40 options', () => {
    const many = Array.from({ length: 41 }, (_, i) => ({ ...newOptionDraft(), name: `Option ${i}` }));
    expect(messages(draftWith({ min_select: 0, max_select: 1 }, many))).toContain('A group can have at most 40 options; this one has 41.');
  });

  it('a single choice has at most one option selected at the start', () => {
    const opts = toDraft(milk).options.map((o) => ({ ...o, is_default: true }));
    expect(messages(draftWith({}, opts))).toEqual(['Guests choose one here, so only one option can be selected at the start (2 are).']);
    expect(checkGroup(draftWith({ min_select: 0, max_select: 2 }, opts))).toEqual([]);
  });

  it('checks each option: name, duplicates, price change and its range, quantity, kitchen label', () => {
    const [a, b] = toDraft(milk).options;
    const opts = [
      { ...a, name: '', price: 'abc' },
      { ...b, name: 'Oat milk', price: '1000,01', max_quantity: 11, kitchen_label: 'X'.repeat(41) },
      { ...newOptionDraft(), name: 'oat MILK', price: '-1000' },
    ];
    const problems = checkGroup(draftWith({ min_select: 0, max_select: 1 }, opts));
    expect(problems.map((p) => p.message)).toEqual([
      'Option 1: give it a name in English.',
      'Option 1: the price change must be an amount like 0,50 or -0,50.',
      '“Oat milk”: the price change must be between −1000 and +1000 KM.',
      '“Oat milk”: a guest can take it 1 to 10 times.',
      '“Oat milk”: the kitchen label is longer than 40 characters.',
      'Two options are called “oat MILK”. Give each a different name.',
    ]);
    expect(problems[0].field).toBe(`${a.key}:name`);
    expect(optionKeysWithProblems(problems)).toEqual(new Set([a.key, b.key, opts[2].key]));
  });
});

describe('lists', () => {
  it('moves an entry up or down and stays put at the ends', () => {
    expect(move(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c']);
    expect(move(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(move(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(move(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
  });

  it('a dish lists its groups in its own order; the rest can be added, switched-on first', () => {
    const size = { ...milk, id: 'g-size', name: 'Size', sort_order: 1 };
    const extras = { ...milk, id: 'g-extras', name: 'Extras', is_active: false, sort_order: 3 };
    const leave = { ...milk, id: 'g-leave', name: 'Leave out', sort_order: 4 };
    const lib = [size, milk, extras, leave];
    expect(linkedGroups(['g-milk', 'gone', 'g-size'], lib).map((g) => g.name)).toEqual(['Milk', 'Size']);
    expect(addableGroups(['g-milk'], lib).map((g) => g.name)).toEqual(['Leave out', 'Size', 'Extras']);
    expect(nextSortOrder(lib)).toBe(5);
    expect(nextSortOrder([])).toBe(1);
  });
});

describe('saving', () => {
  it('shows the server\'s words, in plain words for a permission error', () => {
    expect(errorText({ message: 'At most 40 options in a group', code: '22023' })).toBe('At most 40 options in a group');
    expect(errorText({ message: 'Only an admin can change modifiers', code: '42501' })).toBe('Only an admin of this restaurant can change options.');
    expect(errorText(new Error('boom'))).toBe('boom');
  });

  it('tries once more, with the same request, only when the first may never have arrived', async () => {
    const network = { message: 'TypeError: Failed to fetch' };
    const work = vi.fn().mockRejectedValueOnce(network).mockResolvedValueOnce('ok');
    await expect(retryOnce(work)).resolves.toBe('ok');
    expect(work).toHaveBeenCalledTimes(2);

    const refused = vi.fn().mockRejectedValue({ message: 'At most 40 options in a group', code: '22023' });
    await expect(retryOnce(refused)).rejects.toMatchObject({ code: '22023' });
    expect(refused).toHaveBeenCalledTimes(1);
    expect(isTransient({ message: 'x', status: 503 })).toBe(true);
    expect(isTransient({ message: 'duplicate key' })).toBe(false);
  });

  it('keeps the key of a failed attempt for the same request, a new one for a changed request', () => {
    let n = 0;
    const fresh = () => `k${(n += 1)}`;
    const first = keyFor('{"a":1}', null, fresh);
    expect(first).toEqual({ key: 'k1', body: '{"a":1}' });
    expect(keyFor('{"a":1}', first, fresh)).toBe(first);
    expect(keyFor('{"a":2}', first, fresh)).toEqual({ key: 'k2', body: '{"a":2}' });
  });
});
