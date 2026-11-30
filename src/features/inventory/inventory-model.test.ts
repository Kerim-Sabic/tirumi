import { describe, expect, it } from 'vitest';
import {
  convert, formatQuantity, isUnit, minorToInput, money, niceQuantity, parseMoneyToMinor, parseNumber, roundMinor, sameKind, unitCost, unitFactor, unitKind, unitsOfKind, withUnit,
} from './units';
import {
  costShare, countSummary, createIntent, differenceWords, errorText, goodsDraftErrors, goodsDraftTotals, hasGoodsErrors, ingredientErrors, ingredientPayload,
  lineCostMinor, lineTotals, receiptState, recipeCostMinor, shareTone, sumTotals, type GoodsDraft, type Ingredient, type IngredientDraft, type RecipeLine,
} from './model';

describe('units', () => {
  it('knows its five units, their kind and factor', () => {
    expect(['g', 'kg', 'ml', 'l', 'piece'].every(isUnit)).toBe(true);
    expect(isUnit('cup')).toBe(false);
    expect(isUnit(null)).toBe(false);
    expect([unitKind('g'), unitKind('kg'), unitKind('ml'), unitKind('l'), unitKind('piece')]).toEqual(['weight', 'weight', 'volume', 'volume', 'count']);
    expect([unitFactor('g'), unitFactor('kg'), unitFactor('ml'), unitFactor('l'), unitFactor('piece')]).toEqual([1, 1000, 1, 1000, 1]);
    expect(sameKind('g', 'kg')).toBe(true);
    expect(sameKind('kg', 'l')).toBe(false);
    expect(unitsOfKind('kg')).toEqual(['g', 'kg']);
    expect(unitsOfKind('ml')).toEqual(['ml', 'l']);
    expect(unitsOfKind('piece')).toEqual(['piece']);
  });

  it('converts inside a kind and nowhere else', () => {
    expect(convert(150, 'g', 'kg')).toBe(0.15);
    expect(convert(2, 'kg', 'g')).toBe(2000);
    expect(convert(0.25, 'l', 'ml')).toBe(250);
    expect(convert(3, 'piece', 'piece')).toBe(3);
    expect(convert(1, 'kg', 'ml')).toBeNull();
    expect(convert(1, 'piece', 'g')).toBeNull();
  });

  it('reads what a person types: a comma or a point, spaces, nothing else', () => {
    expect(parseNumber('12.5')).toBe(12.5);
    expect(parseNumber(' 12,5 ')).toBe(12.5);
    expect(parseNumber('1 250,5')).toBe(1250.5);
    expect(parseNumber('.5')).toBe(0.5);
    expect(parseNumber('0')).toBe(0);
    for (const bad of ['', 'abc', '-3', '1.2.3', '1e3', '12 kg', ',']) expect(parseNumber(bad), bad).toBeNull();
  });

  it('formats quantities without trailing zeros, and with the unit', () => {
    expect(formatQuantity(1.5)).toBe('1.5');
    expect(formatQuantity(250)).toBe('250');
    expect(formatQuantity(0.125)).toBe('0.125');
    expect(formatQuantity(0.1234)).toBe('0.123');
    expect(formatQuantity(-0.0001)).toBe('0');
    expect(formatQuantity(-2.5)).toBe('-2.5');
    expect(formatQuantity(null)).toBe('–');
    expect(withUnit(2, 'kg')).toBe('2 kg');
    expect(withUnit(48, 'piece')).toBe('48 pcs');
  });

  it('rounds money half away from zero and formats it with the currency', () => {
    expect(roundMinor(2.5)).toBe(3);
    expect(roundMinor(-2.5)).toBe(-3);
    expect(roundMinor(2.4)).toBe(2);
    expect(money(12345)).toMatch(/^123\.45\s?KM$|^KM\s?123\.45$/);
    expect(money(-50)).toMatch(/-0\.50/);
    expect(money(null)).toMatch(/0\.00/);
  });

  it('shows a cost per unit with more decimals when two would round it away', () => {
    expect(unitCost(2800)).toMatch(/28\.00/);
    expect(unitCost(85)).toMatch(/0\.85/);
    expect(unitCost(0.6)).toMatch(/0\.006/);
    expect(unitCost(0)).toMatch(/0\.00/);
  });

  it('says a small movement of a kilogram or litre in grams or millilitres, with its sign', () => {
    expect(niceQuantity(-0.009, 'kg')).toBe('-9 g');
    expect(niceQuantity(-0.1525, 'l')).toBe('-152.5 ml');
    expect(niceQuantity(8, 'kg')).toBe('+8 kg');
    expect(niceQuantity(-2, 'piece')).toBe('-2 pcs');
    expect(niceQuantity(0.4, 'g')).toBe('+0.4 g');
    expect(niceQuantity(0, 'kg')).toBe('0 kg');
    expect(niceQuantity(-1.5, 'l')).toBe('-1.5 l');
  });

  it('reads and writes the money a person types, in KM, as minor units', () => {
    expect(parseMoneyToMinor('28')).toBe(2800);
    expect(parseMoneyToMinor('2,80')).toBe(280);
    expect(parseMoneyToMinor('0.0285')).toBeCloseTo(2.85, 6);
    expect(parseMoneyToMinor('abc')).toBeNull();
    expect(parseMoneyToMinor('')).toBeNull();
    expect(minorToInput(2800)).toBe('28');
    expect(minorToInput(280)).toBe('2.8');
    expect(minorToInput(null)).toBe('');
  });
});

const ing = (over: Partial<Ingredient> & { id: string }): Ingredient => ({
  name: over.id, unit: 'kg', is_active: true, location_id: null, location_name: null, supplier_id: null, supplier_name: null,
  on_hand: 0, cost_minor: 0, value_minor: 0, low_threshold: null, low: false, negative: false, shelf_order: 0, ...over,
});

describe('a recipe\'s cost', () => {
  const ingredients = new Map<string, Ingredient>([
    ['beef', ing({ id: 'beef', unit: 'kg', cost_minor: 2000 })],
    ['bun', ing({ id: 'bun', unit: 'piece', cost_minor: 40 })],
    ['lettuce', ing({ id: 'lettuce', unit: 'kg', cost_minor: 400 })],
    ['milk', ing({ id: 'milk', unit: 'l', cost_minor: 180 })],
  ]);
  const line = (ingredient_id: string, quantity: number, unit: RecipeLine['unit'], waste_pct = 0): RecipeLine => ({ ingredient_id, quantity, unit, waste_pct });

  it('prices a line in the ingredient\'s own unit, whatever unit it was typed in, with waste', () => {
    expect(lineCostMinor(line('beef', 150, 'g'), ingredients.get('beef'))).toBe(300);
    expect(lineCostMinor(line('beef', 0.15, 'kg'), ingredients.get('beef'))).toBeCloseTo(300, 9);
    expect(lineCostMinor(line('bun', 1, 'piece'), ingredients.get('bun'))).toBe(40);
    // 30 g left after 25 % waste: 40 g bought at 0.4 a gram
    expect(lineCostMinor(line('lettuce', 30, 'g', 25), ingredients.get('lettuce'))).toBeCloseTo(16, 9);
    expect(lineCostMinor(line('milk', 200, 'ml'), ingredients.get('milk'))).toBeCloseTo(36, 9);
  });

  it('is nothing for an unknown ingredient or the wrong kind of unit, never a guess', () => {
    expect(lineCostMinor(line('beef', 1, 'ml'), ingredients.get('beef'))).toBe(0);
    expect(lineCostMinor(line('nope', 1, 'g'), undefined)).toBe(0);
  });

  it('adds the lines and divides by the yield', () => {
    const burger = [line('beef', 150, 'g'), line('bun', 1, 'piece'), line('lettuce', 30, 'g', 25)];
    expect(recipeCostMinor(burger, ingredients, 1)).toBeCloseTo(356, 9);
    expect(recipeCostMinor([line('milk', 5, 'l')], ingredients, 20)).toBeCloseTo(45, 9);
    expect(recipeCostMinor([], ingredients, 1)).toBe(0);
    expect(recipeCostMinor(burger, ingredients, 0)).toBeCloseTo(356, 9);
  });

  it('works out the share of the price without VAT, and says in a word where it stands', () => {
    expect(costShare(3, 18.5, 1700)).toBe(19);
    expect(costShare(2, 18.5, 1700)).toBe(12.6);
    expect(costShare(3, 11.7, 1700)).toBe(30);
    expect(costShare(null, 10, 1700)).toBeNull();
    expect(costShare(1, 0, 1700)).toBeNull();
    expect([shareTone(null), shareTone(19), shareTone(33), shareTone(36), shareTone(41)]).toEqual(['unknown', 'good', 'good', 'watch', 'high']);
  });
});

describe('a goods-in document', () => {
  it('works out each line once, rounded as the database does, and the document as their sum', () => {
    expect(lineTotals(5, 2800, 1700)).toEqual({ net: 14000, vat: 2380, gross: 16380 });
    expect(lineTotals(10, 190, 1700)).toEqual({ net: 1900, vat: 323, gross: 2223 });
    expect(lineTotals(2.5, 2800, 0)).toEqual({ net: 7000, vat: 0, gross: 7000 });
    expect(lineTotals(0.333, 100, 1700)).toEqual({ net: 33, vat: 6, gross: 39 });
    expect(sumTotals([lineTotals(5, 2800, 1700), lineTotals(10, 190, 1700)])).toEqual({ net: 15900, vat: 2703, gross: 18603 });
    expect(sumTotals([])).toEqual({ net: 0, vat: 0, gross: 0 });
  });

  const draft = (over: Partial<GoodsDraft> = {}): GoodsDraft => ({
    id: null, supplier_id: '', document_number: 'RN-1', document_date: '2026-12-04', note: '',
    lines: [{ key: 'a', ingredient_id: 'beef', quantity: '5', unit: 'kg', price: '28', vat_bp: 1700 }], ...over,
  });

  it('asks for what posting needs but lets a draft be saved without it', () => {
    expect(hasGoodsErrors(goodsDraftErrors(draft(), true))).toBe(false);
    const noNumber = goodsDraftErrors(draft({ document_number: ' ' }), true);
    expect(noNumber.document_number).toMatch(/document number/);
    expect(hasGoodsErrors(goodsDraftErrors(draft({ document_number: '' }), false))).toBe(false);
    expect(goodsDraftErrors(draft({ lines: [] }), true).lines).toMatch(/at least one/);
    // A line nobody touched is left out, so it is neither an error nor an ingredient.
    const blank = { key: 'z', ingredient_id: '', quantity: '', unit: 'kg' as const, price: '', vat_bp: 1700 };
    expect(hasGoodsErrors(goodsDraftErrors(draft({ lines: [...draft().lines, blank] }), true))).toBe(false);
    expect(goodsDraftErrors(draft({ lines: [blank] }), true).lines).toMatch(/at least one/);
    expect(hasGoodsErrors(goodsDraftErrors(draft({ lines: [blank] }), false))).toBe(false);
    expect(goodsDraftErrors(draft({ document_date: '' }), false).document_date).toMatch(/date/);
  });

  it('says which line is wrong and why', () => {
    const lines = [
      { key: 'a', ingredient_id: '', quantity: '1', unit: 'kg' as const, price: '1', vat_bp: 1700 },
      { key: 'b', ingredient_id: 'beef', quantity: '0', unit: 'kg' as const, price: '1', vat_bp: 1700 },
      { key: 'c', ingredient_id: 'milk', quantity: '2', unit: 'l' as const, price: 'abc', vat_bp: 1700 },
      { key: 'd', ingredient_id: 'beef', quantity: '2', unit: 'kg' as const, price: '1', vat_bp: 1700 },
    ];
    const e = goodsDraftErrors(draft({ lines }), true);
    expect(e.line).toEqual({
      a: 'Pick an ingredient.', b: 'Enter how much came in.', c: 'Enter the price per unit.', d: 'This ingredient is on the list twice. Use one line.',
    });
    expect(hasGoodsErrors(e)).toBe(true);
  });

  it('previews the totals of the lines that are complete', () => {
    const d = draft({ lines: [
      { key: 'a', ingredient_id: 'beef', quantity: '5', unit: 'kg', price: '28', vat_bp: 1700 },
      { key: 'b', ingredient_id: 'milk', quantity: '', unit: 'l', price: '1,8', vat_bp: 0 },
      { key: 'c', ingredient_id: 'sugar', quantity: '10', unit: 'kg', price: '1,90', vat_bp: 0 },
    ] });
    expect(goodsDraftTotals(d)).toEqual({ net: 14000 + 1900, vat: 2380, gross: 14000 + 2380 + 1900 });
  });

  it('names its state', () => {
    expect([receiptState({ kind: 'receipt', status: 'draft' }), receiptState({ kind: 'receipt', status: 'posted' }),
      receiptState({ kind: 'receipt', status: 'reversed' }), receiptState({ kind: 'storno', status: 'posted' })]).toEqual(['Draft', 'Posted', 'Reversed', 'Reversal']);
  });
});

describe('a count', () => {
  it('adds up shortages and surpluses over what was counted', () => {
    expect(countSummary([
      { counted: 4.5, difference_minor: -1500 }, { counted: 8.25, difference_minor: 50 }, { counted: 48, difference_minor: 0 }, { counted: null, difference_minor: null },
    ])).toEqual({ counted: 3, shortage: 1500, surplus: 50 });
    expect(countSummary([])).toEqual({ counted: 0, shortage: 0, surplus: 0 });
  });

  it('puts a difference in words', () => {
    expect(differenceWords(-0.5, 'kg')).toBe('Short 0.5 kg');
    expect(differenceWords(0.25, 'kg')).toBe('Over 0.25 kg');
    expect(differenceWords(0, 'kg')).toBe('As expected');
    expect(differenceWords(-3, 'piece')).toBe('Short 3 pcs');
    expect(differenceWords(null, 'kg')).toBe('');
  });
});

describe('an ingredient form', () => {
  const draft = (over: Partial<IngredientDraft> = {}): IngredientDraft => ({
    id: null, name: 'Coffee beans', unit: 'kg', cost: '28', supplier_id: '', location_id: '', low_threshold: '2', shelf_order: '1', is_active: true, ...over,
  });

  it('is fine as typed, and says what is not', () => {
    expect(ingredientErrors(draft())).toEqual({});
    expect(ingredientErrors(draft({ name: '  ' })).name).toMatch(/name/);
    expect(ingredientErrors(draft({ cost: 'abc' })).cost).toMatch(/number/);
    expect(ingredientErrors(draft({ low_threshold: '-1' })).low_threshold).toMatch(/number/);
    expect(ingredientErrors(draft({ shelf_order: '1.5' })).shelf_order).toMatch(/whole number/);
    expect(ingredientErrors(draft({ cost: '', low_threshold: '', shelf_order: '' }))).toEqual({});
  });

  it('becomes the body admin_save_ingredient takes, in the ingredient\'s own unit', () => {
    expect(ingredientPayload(draft({ supplier_id: 's1', location_id: 'l1' }))).toEqual({
      name: 'Coffee beans', unit: 'kg', cost_minor: 2800, supplier_id: 's1', location_id: 'l1', low_threshold: 2, shelf_order: 1, is_active: true,
    });
    expect(ingredientPayload(draft({ id: 'x', cost: '', low_threshold: '', shelf_order: '' }))).toEqual({
      id: 'x', name: 'Coffee beans', unit: 'kg', cost_minor: 0, supplier_id: null, location_id: null, low_threshold: null, shelf_order: 0, is_active: true,
    });
  });
});

describe('one key for one intent', () => {
  it('repeats the key for the same request, makes a new one when it changes, and after success', () => {
    let n = 0;
    const intent = createIntent(() => `key-${++n}`);
    const a = intent.keyFor({ qty: 5 });
    expect(intent.keyFor({ qty: 5 })).toBe(a);
    const b = intent.keyFor({ qty: 6 });
    expect(b).not.toBe(a);
    expect(intent.keyFor({ qty: 6 })).toBe(b);
    intent.done();
    expect(intent.keyFor({ qty: 6 })).not.toBe(b);
  });

  it('says a database error as a sentence', () => {
    expect(errorText(new Error('Only a manager of this restaurant can change its inventory'))).toBe('Only a manager of this restaurant can change its inventory');
    expect(errorText({ message: 'idempotency_conflict' })).toMatch(/Try again/);
    expect(errorText(new TypeError('Failed to fetch'))).toMatch(/No connection/);
    expect(errorText(null)).toBe('Something went wrong');
  });
});
