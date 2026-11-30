import { describe, expect, it } from 'vitest';
import {
  addLine, addRound, cartToPad, changeQuantity, countByItem, fold, lineDetail, lineKey, MAX_LINE_QUANTITY, padCount,
  padTotalMinor, quickKeyItems, removeLine, searchItems, sections, sendErrorMessage, setNote, shownOptions, toOrderInput, undoLast,
  unitWithOptions, type PadItem, type PadLine, type PadModifier,
} from './model';
import type { CartViewLine, Round } from './api';

const item = (over: Partial<PadItem> & { id: string; name: string }): PadItem => ({
  name_bs: null, price_minor: 300, category_id: 'drinks', category_name: 'Drinks', subcategory_name: 'Coffee',
  station: 'bar', orderable: true, sort: 1, has_options: false, must_choose: false, ...over,
});
const LATTE = item({ id: 'latte', name: 'Latte', price_minor: 300, has_options: true });
const BEER = item({ id: 'beer', name: 'Draught Beer', name_bs: 'Točeno pivo', price_minor: 400, sort: 2 });
const CEVAPI = item({ id: 'cevapi', name: 'Ćevapi 10 pieces', name_bs: 'Ćevapi 10 kom', price_minor: 1200, category_id: 'food', category_name: 'Food', station: 'kitchen', sort: 3 });
const COLA = item({ id: 'cola', name: 'Coca-Cola', price_minor: 350, sort: 4 });
const DUVEC = item({ id: 'duvec', name: 'Đuveč', price_minor: 900, category_id: 'food', category_name: 'Food', station: 'kitchen', sort: 5, orderable: false });
const MENU = [LATTE, BEER, CEVAPI, COLA, DUVEC];

const OAT: PadModifier = { option_id: 'oat', name: 'Oat milk', quantity: 1, price_delta_minor: 50 };
const LARGE: PadModifier = { option_id: 'large', name: 'Large', quantity: 1, price_delta_minor: 80 };
const SHOT2: PadModifier = { option_id: 'shot', name: 'Extra shot', quantity: 2, price_delta_minor: 100 };

const ids = () => { let n = 0; return () => `line-${++n}`; };

describe('fold and search', () => {
  it('folds the marks a waiter does not type', () => {
    expect(fold('Ćevapi')).toBe('cevapi');
    expect(fold('  Đuveč ')).toBe('duvec');
    expect(fold('ŠĆČŽ šćčž')).toBe('sccz sccz');
    expect(fold('Crème brûlée')).toBe('creme brulee');
  });

  it('finds a dish from the start of any of its words, in either language', () => {
    expect(searchItems(MENU, 'cev').map((i) => i.id)).toEqual(['cevapi']);
    expect(searchItems(MENU, 'piv').map((i) => i.id)).toEqual(['beer']);
    expect(searchItems(MENU, 'toc pivo').map((i) => i.id)).toEqual(['beer']);
    expect(searchItems(MENU, 'cev 10').map((i) => i.id)).toEqual(['cevapi']);
    expect(searchItems(MENU, 'duv').map((i) => i.id)).toEqual(['duvec']);
  });

  it('puts a name that starts with the query before one that only contains it', () => {
    // "co" starts "Coca-Cola"; nothing else has it.
    expect(searchItems(MENU, 'co').map((i) => i.id)).toEqual(['cola']);
    // "la" starts "Latte" and is only inside "Coca-Cola".
    expect(searchItems(MENU, 'la').map((i) => i.id)).toEqual(['latte', 'cola']);
  });

  it('finds nothing for an empty query or a word no dish has', () => {
    expect(searchItems(MENU, '   ')).toEqual([]);
    expect(searchItems(MENU, 'pizza')).toEqual([]);
    expect(searchItems(MENU, 'cev xyz')).toEqual([]);
  });

  it('stops at the limit', () => {
    const many = Array.from({ length: 40 }, (_, i) => item({ id: `b${i}`, name: `Beer ${i}`, sort: i }));
    expect(searchItems(many, 'beer', 5)).toHaveLength(5);
  });
});

describe('the pad', () => {
  it('a tap adds one; the same dish again is one line of two', () => {
    const id = ids();
    let pad = addLine([], BEER, {}, id);
    pad = addLine(pad, BEER, {}, id);
    pad = addLine(pad, COLA, {}, id);
    expect(pad.map((l) => [l.id, l.name, l.quantity, l.unit_minor])).toEqual([['line-1', 'Draught Beer', 2, 400], ['line-2', 'Coca-Cola', 1, 350]]);
    expect(padCount(pad)).toBe(3);
    expect(padTotalMinor(pad)).toBe(1150);
    expect([...countByItem(pad)]).toEqual([['beer', 2], ['cola', 1]]);
  });

  it('options, a note and who it is for each make their own line', () => {
    const id = ids();
    let pad = addLine([], LATTE, {}, id);
    pad = addLine(pad, LATTE, { modifiers: [LARGE, OAT] }, id);
    pad = addLine(pad, LATTE, { modifiers: [OAT, LARGE] }, id); // same picks, other order: same line
    pad = addLine(pad, LATTE, { modifiers: [] }, id); // "none of the options", said on purpose
    pad = addLine(pad, LATTE, { notes: ' extra hot ' }, id);
    pad = addLine(pad, LATTE, { guest_label: 'Guest 2' }, id);
    pad = addLine(pad, LATTE, { guest_label: 'Guest 2' }, id);
    expect(pad.map((l) => [l.quantity, l.unit_minor, l.modifiers?.length, l.notes, l.guest_label])).toEqual([
      [1, 300, undefined, undefined, undefined],
      [2, 430, 2, undefined, undefined],
      [1, 300, 0, undefined, undefined],
      [1, 300, undefined, 'extra hot', undefined],
      [2, 300, undefined, undefined, 'Guest 2'],
    ]);
    expect(countByItem(pad).get('latte')).toBe(7);
  });

  it('a combo keeps its parts and the price its sheet gave it; other parts are another line', () => {
    const id = ids();
    const deal = item({ id: 'deal', name: 'Lunch deal', price_minor: 1500 });
    let pad = addLine([], deal, { choices: [{ slot_id: 's1', item_id: 'cola' }], unit_minor: 1600 }, id);
    pad = addLine(pad, deal, { choices: [{ slot_id: 's1', item_id: 'cola' }], unit_minor: 1600 }, id);
    pad = addLine(pad, deal, { choices: [{ slot_id: 's1', item_id: 'beer' }], unit_minor: 1700 }, id);
    pad = addLine(pad, deal, { choices: [] }, id);
    expect(pad.map((l) => [l.quantity, l.unit_minor, l.choices?.[0]?.item_id])).toEqual([[2, 1600, 'cola'], [1, 1700, 'beer'], [1, 1500, undefined]]);
    expect(toOrderInput(pad)[0].choices).toEqual([{ slot_id: 's1', item_id: 'cola' }]);
    expect('choices' in toOrderInput(pad)[2]).toBe(false);
  });

  it('prices a unit with its options, counted per quantity, never below zero', () => {
    expect(unitWithOptions(300, [LARGE, OAT])).toBe(430);
    expect(unitWithOptions(300, [SHOT2])).toBe(500);
    expect(unitWithOptions(30, [{ option_id: 'x', name: 'Staff', quantity: 1, price_delta_minor: -100 }])).toBe(0);
    expect(unitWithOptions(300)).toBe(300);
  });

  it('plus, minus, remove and undo', () => {
    const id = ids();
    let pad = addLine([], BEER, { quantity: 3 }, id);
    pad = addLine(pad, COLA, {}, id);
    pad = changeQuantity(pad, 'line-1', 2);
    expect(pad[0].quantity).toBe(5);
    pad = changeQuantity(pad, 'line-2', -1);
    expect(pad.map((l) => l.id)).toEqual(['line-1']);
    pad = undoLast(pad, 'line-1');
    expect(pad[0].quantity).toBe(4);
    // With no memory of the last tap, undo takes one off the last line.
    pad = addLine(pad, COLA, {}, id);
    pad = undoLast(pad, null);
    expect(pad.map((l) => l.id)).toEqual(['line-1']);
    expect(undoLast([], null)).toEqual([]);
    expect(removeLine(pad, 'line-1')).toEqual([]);
    expect(changeQuantity(pad, 'unknown', 1)).toEqual(pad);
  });

  it('never lets a line pass the limit', () => {
    const id = ids();
    let pad = addLine([], BEER, { quantity: 80 }, id);
    expect(pad[0].quantity).toBe(MAX_LINE_QUANTITY);
    pad = changeQuantity(pad, 'line-1', 5);
    pad = addLine(pad, BEER, {}, id);
    expect(pad[0].quantity).toBe(MAX_LINE_QUANTITY);
  });

  it('a note set on a line merges it with its twin; clearing it merges back', () => {
    const id = ids();
    let pad = addLine([], BEER, {}, id);
    pad = addLine(pad, BEER, { notes: 'no foam' }, id);
    pad = setNote(pad, 'line-1', 'No Foam');
    expect(pad.map((l) => [l.id, l.quantity, l.notes])).toEqual([['line-2', 2, 'no foam']]);
    pad = setNote(pad, 'line-2', '   ');
    expect(pad[0].notes).toBeUndefined();
    expect('notes' in pad[0]).toBe(false);
    expect(setNote(pad, 'unknown', 'x')).toEqual(pad);
    expect(setNote(pad, 'line-2', 'x'.repeat(300))[0].notes).toHaveLength(200);
  });

  it('sends a line without picked options with no modifiers key, and a picked list as it is', () => {
    const id = ids();
    let pad = addLine([], BEER, { quantity: 12 }, id);
    pad = addLine(pad, LATTE, { modifiers: [LARGE, SHOT2], notes: 'to go', guest_label: 'Guest 1' }, id);
    pad = addLine(pad, LATTE, { modifiers: [] }, id);
    const input = toOrderInput(pad);
    expect(input).toEqual([
      { menu_item_id: 'beer', quantity: 12, client_line_id: 'line-1' },
      { menu_item_id: 'latte', quantity: 1, notes: 'to go', modifiers: [{ option_id: 'large', quantity: 1 }, { option_id: 'shot', quantity: 2 }],
        client_line_id: 'line-2', guest_label: 'Guest 1' },
      { menu_item_id: 'latte', quantity: 1, modifiers: [], client_line_id: 'line-3' },
    ]);
    expect('modifiers' in input[0]).toBe(false);
  });

  it('says a line\'s options and note in one run', () => {
    expect(lineDetail({ modifiers: [LARGE, SHOT2], notes: 'to go' })).toBe('Large · 2 × Extra shot · to go');
    expect(lineDetail({})).toBe('');
  });

  it('two lines are the same only when dish, options, note and guest all are', () => {
    const base = { menu_item_id: 'latte' };
    expect(lineKey(base)).toBe(lineKey({ ...base, notes: '  ' }));
    expect(lineKey({ ...base, modifiers: [] })).not.toBe(lineKey(base));
    expect(lineKey({ ...base, modifiers: [OAT, LARGE] })).toBe(lineKey({ ...base, modifiers: [LARGE, OAT] }));
    expect(lineKey({ ...base, modifiers: [SHOT2] })).not.toBe(lineKey({ ...base, modifiers: [{ ...SHOT2, quantity: 1 }] }));
    expect(lineKey({ ...base, guest_label: 'Guest 1' })).not.toBe(lineKey(base));
    expect(lineKey({ ...base, choices: [{ slot_id: 's', item_id: 'a' }] })).not.toBe(lineKey(base));
  });
});

describe('another round on the pad', () => {
  const round: Pick<Round, 'lines'> = {
    lines: [
      { line: { menu_item_id: 'beer', quantity: 2 }, name: 'Draught Beer', name_bs: null, name_ar: null, quantity: 2, unit_price_minor: 400, modifiers: [], components: null },
      { line: { menu_item_id: 'latte', quantity: 1, modifiers: [{ option_id: 'large', quantity: 1 }, { option_id: 'oat', quantity: 1 }] },
        name: 'Latte', name_bs: null, name_ar: null, quantity: 1, unit_price_minor: 430, components: null,
        modifiers: [
          { group_id: 'g', group_name: 'Size', option_id: 'large', name: 'Large', name_bs: null, name_ar: null, quantity: 1, price_delta_minor: 80 as never },
          { group_id: 'g2', group_name: 'Milk', option_id: 'oat', name: 'Oat milk', name_bs: null, name_ar: null, quantity: 1, price_delta_minor: 50 as never },
        ] },
      // A latte ordered "as it comes": the snapshot shows the default, the line says nothing.
      { line: { menu_item_id: 'latte', quantity: 1 }, name: 'Latte', name_bs: null, name_ar: null, quantity: 1, unit_price_minor: 300, components: null,
        modifiers: [{ group_id: 'g', group_name: 'Size', option_id: 'small', name: 'Small', name_bs: null, name_ar: null, quantity: 1, price_delta_minor: 0 as never }] },
      { line: { menu_item_id: 'combo', quantity: 1, choices: [{ slot_id: 's1', item_id: 'beer' }] }, name: 'Lunch deal', name_bs: null, name_ar: null,
        quantity: 1, unit_price_minor: 1500, modifiers: [], components: [] },
    ],
  };

  it('puts the round on the pad with its options and prices, merged into what is there', () => {
    const id = ids();
    const pad = addRound(addLine([], BEER, {}, id), round, null, id);
    expect(pad.map((l) => [l.name, l.quantity, l.unit_minor, l.modifiers?.map((m) => m.name)])).toEqual([
      ['Draught Beer', 3, 400, undefined],
      ['Latte', 1, 430, ['Large', 'Oat milk']],
      ['Latte', 1, 300, undefined],
      ['Lunch deal', 1, 1500, undefined],
    ]);
    expect(pad[3].choices).toEqual([{ slot_id: 's1', item_id: 'beer' }]);
    expect(padTotalMinor(pad)).toBe(1200 + 430 + 300 + 1500);
    // What goes to the server is what the round said: options only where it had them.
    const input = toOrderInput(pad);
    expect(input[1].modifiers).toEqual([{ option_id: 'large', quantity: 1 }, { option_id: 'oat', quantity: 1 }]);
    expect('modifiers' in input[2]).toBe(false);
    expect(input[3].choices).toEqual([{ slot_id: 's1', item_id: 'beer' }]);
  });

  it('labels the round for the guest it is for', () => {
    const pad = addRound([], round, 'Guest 3', ids());
    expect(pad.every((l) => l.guest_label === 'Guest 3')).toBe(true);
  });
});

describe('the guests\' cart on the pad', () => {
  const cartLine = (over: Partial<CartViewLine>): CartViewLine => ({
    client_line_id: 'c1', menu_item_id: 'beer', quantity: 2, notes: null, guest_label: 'Amina', mine: false, by: 'guest',
    name: 'Draught Beer', name_bs: null, name_ar: null, unit_price_minor: 400, line_total_minor: 800, modifiers: [], components: null,
    problem: null, line: { menu_item_id: 'beer', quantity: 2, client_line_id: 'c1', guest_label: 'Amina' }, updated_at: '2026-12-04T19:00:00Z', ...over,
  });

  it('keeps each line\'s id and name, never merges them with the waiter\'s taps, and leaves out what cannot be ordered', () => {
    const id = ids();
    const own = addLine([], BEER, {}, id);
    const { lines, skipped } = cartToPad(own, [
      cartLine({}),
      cartLine({ client_line_id: 'c2', menu_item_id: 'latte', name: 'Latte', quantity: 1, unit_price_minor: 430, guest_label: 'Kenan', notes: 'hot',
        line: { menu_item_id: 'latte', quantity: 1, modifiers: [{ option_id: 'large' }], client_line_id: 'c2' },
        modifiers: [{ group_id: 'g', group_name: 'Size', option_id: 'large', name: 'Large', name_bs: null, name_ar: null, quantity: 1, price_delta_minor: 80 as never }] }),
      cartLine({ client_line_id: 'c3', menu_item_id: 'spritz', name: 'Aperol Spritz', unit_price_minor: null, problem: 'sold_out' }),
    ]);
    expect(lines.map((l) => [l.id, l.quantity, l.guest_label, l.from_cart])).toEqual([
      ['line-1', 1, undefined, undefined], ['c1', 2, 'Amina', true], ['c2', 1, 'Kenan', true]]);
    expect(skipped.map((s) => s.client_line_id)).toEqual(['c3']);
    expect(toOrderInput(lines)[1]).toEqual({ menu_item_id: 'beer', quantity: 2, client_line_id: 'c1', guest_label: 'Amina' });
    expect(toOrderInput(lines)[2]).toMatchObject({ notes: 'hot', modifiers: [{ option_id: 'large', quantity: 1 }], client_line_id: 'c2' });

    // A tap on beer after that is the waiter's own line again, not one more of Amina's.
    const tapped = addLine(lines, BEER, {}, id);
    expect(tapped.map((l) => [l.id, l.quantity])).toEqual([['line-1', 2], ['c1', 2], ['c2', 1]]);
    // Loading the cart twice adds nothing twice.
    expect(cartToPad(lines, [cartLine({})]).lines).toHaveLength(3);
  });
});

describe('quick keys and sections', () => {
  it('quick keys are the dishes sold most that can be ordered now', () => {
    const keys = [{ menu_item_id: 'duvec', units: 90 }, { menu_item_id: 'beer', units: 50 }, { menu_item_id: 'gone', units: 40 },
      { menu_item_id: 'cola', units: 30 }, { menu_item_id: 'beer', units: 1 }, { menu_item_id: 'latte', units: 0 }];
    expect(quickKeyItems(keys, MENU, 12).map((i) => i.id)).toEqual(['beer', 'cola', 'latte']);
    expect(quickKeyItems(keys, MENU, 2).map((i) => i.id)).toEqual(['beer', 'cola']);
  });

  it('sections follow the menu: one per category, dishes in order', () => {
    expect(sections(MENU).map((s) => [s.name, s.items.map((i) => i.id)])).toEqual([
      ['Drinks', ['latte', 'beer', 'cola']], ['Food', ['cevapi', 'duvec']]]);
  });
});

describe('the options shown on an ordered line', () => {
  it('leaves out a free default and keeps what was picked on purpose', () => {
    const mods = [
      { name: 'Regular', is_default: true, price_delta_minor: 0 },
      { name: 'Oat milk', is_default: false, price_delta_minor: 50 },
      { name: 'No onion', price_delta_minor: 0 },
      { name: 'House sauce', is_default: true, price_delta_minor: '30' },
    ];
    expect(shownOptions(mods).map((m) => m.name)).toEqual(['Oat milk', 'No onion', 'House sauce']);
    expect(shownOptions(null)).toEqual([]);
  });
});

describe('what a refused send says', () => {
  it('names the dish and what to do', () => {
    expect(sendErrorMessage({ message: 'Unavailable: Aperol Spritz' })).toBe('Not sent: Aperol Spritz cannot be ordered right now. Take it off and send again.');
    expect(sendErrorMessage({ message: 'Invalid options: Latte (Size)' })).toBe('Not sent: Latte (Size) needs its options chosen again.');
    expect(sendErrorMessage({ message: 'This table has been freed: open it again to order' })).toMatch(/has been freed/);
    expect(sendErrorMessage({ message: 'TypeError: Failed to fetch' })).toMatch(/kept/);
    // Safari (every iPhone) words a dropped connection differently.
    expect(sendErrorMessage({ message: 'TypeError: Load failed' })).toMatch(/kept/);
    expect(sendErrorMessage({ message: 'The network connection was lost.' })).toMatch(/kept/);
    expect(sendErrorMessage({ message: 'You are not allowed to do this (order.take): ask a manager' })).toMatch(/manager/);
    expect(sendErrorMessage({ message: 'idempotency_in_progress' })).toMatch(/Still sending/);
    expect(sendErrorMessage({ message: 'Waiter ordering is switched off' })).toMatch(/switched off/);
    expect(sendErrorMessage({ message: 'Too many orders — please wait a moment' })).toMatch(/Wait a moment/);
    expect(sendErrorMessage({ message: 'boom' })).toBe('Not sent: boom');
    expect(sendErrorMessage(null)).toBe('Not sent. Try again.');
  });
});

/** Compile-time: PadLine is what the tests build. */
const _typed: PadLine = { id: 'x', menu_item_id: 'y', name: 'z', quantity: 1, unit_minor: 0 };
void _typed;
