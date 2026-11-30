import { describe, expect, it } from 'vitest';
import {
  alwaysOnCount, businessDayEnd, createActionKey, dailyDraftErrors, dailyDraftFrom, dailyDraftToInput, dayLabel,
  daypartDraftErrors, daypartOnNow, daysLabel, draftFromDaypart, draftToForm, emptyDaypartDraft, errorText, fold,
  groupDishes, hoursHint, namesList, hoursLabel, isHeldOff, moveEntry, sameDailyDraft, sameDaypart, serviceEnd, shiftDay, stableJson,
  startsLabel, stockDraftErrors, stockDraftToInput, stockStatus, toggleEntry, untilLabel, type PickerDish, type StockLine,
} from './admin-model';
import type { Daypart } from './model';

const TZ = 'Europe/Sarajevo';
/** Wednesday 2 December 2026 at hh:mm in Sarajevo (UTC+1 in winter). */
const wed = (hh: number, mm = 0) => new Date(Date.UTC(2026, 11, 2, hh - 1, mm));

const dp = (over: Partial<Daypart> = {}): Daypart => ({
  id: 'd1', venue_id: 'v', name: 'Lunch', name_bs: 'Ručak', name_ar: null, days_of_week: null,
  starts_at: '11:30', ends_at: '16:00', priority: 0, is_active: true, item_ids: [], ...over,
});

describe('days and hours in words', () => {
  it('says the days the way a person does', () => {
    expect(daysLabel(null)).toBe('Every day');
    expect(daysLabel([1, 2, 3, 4, 5, 6, 7])).toBe('Every day');
    expect(daysLabel([])).toBe('No day');
    expect(daysLabel([5, 1, 2, 3, 4])).toBe('Mon–Fri');
    expect(daysLabel([6, 7])).toBe('Sat, Sun');
    expect(daysLabel([1, 3, 5])).toBe('Mon, Wed, Fri');
    expect(daysLabel([1, 2, 3, 4, 7])).toBe('Mon–Thu, Sun');
  });

  it('says the hours, crossing midnight and all day included', () => {
    expect(hoursLabel({ starts_at: '07:00', ends_at: '11:30' })).toBe('07:00–11:30');
    expect(hoursLabel({ starts_at: '22:00:00', ends_at: '02:00:00' })).toBe('22:00–02:00 (next day)');
    expect(hoursLabel({ starts_at: '09:00', ends_at: '09:00' })).toBe('All day');
    expect(hoursLabel({ starts_at: '', ends_at: '' })).toBe('');
    expect(hoursHint({ starts_at: '22:00', ends_at: '02:00' })).toMatch(/crosses midnight.*Friday 22:00–02:00 still runs early on Saturday/);
    expect(hoursHint({ starts_at: '07:00', ends_at: '11:30' })).toMatch(/the same day/);
    expect(hoursHint({ starts_at: '10:00', ends_at: '10:00' })).toMatch(/whole day/);
    expect(hoursHint({ starts_at: '', ends_at: '' })).toMatch(/crosses midnight/);
  });

  it('knows what runs now, and when the next one starts', () => {
    expect(daypartOnNow(dp(), wed(12), TZ)).toBe(true);
    expect(daypartOnNow(dp({ is_active: false }), wed(12), TZ)).toBe(false);
    expect(daypartOnNow(dp(), wed(17), TZ)).toBe(false);
    // Tuesday 22:00-02:00 still runs at 01:30 on Wednesday.
    expect(daypartOnNow(dp({ days_of_week: [2], starts_at: '22:00', ends_at: '02:00' }), wed(1, 30), TZ)).toBe(true);
    expect(startsLabel(wed(16), wed(12), TZ)).toBe('starts at 16:00');
    expect(startsLabel(new Date(Date.UTC(2026, 11, 3, 6)), wed(12), TZ)).toBe('starts tomorrow at 07:00');
    expect(startsLabel(new Date(Date.UTC(2026, 11, 7, 6)), wed(12), TZ)).toBe('starts Mon at 07:00');
  });

  it('counts the dishes no active menu time limits', () => {
    const parts = [dp({ item_ids: ['a', 'b'] }), dp({ id: 'd2', is_active: false, item_ids: ['c'] })];
    expect(alwaysOnCount(['a', 'b', 'c', 'd'], parts)).toBe(2);
  });
});

describe('the menu time editor', () => {
  it('round-trips a daypart and sends all seven days as every day', () => {
    const d = draftFromDaypart(dp({ days_of_week: null, item_ids: ['z', 'a'], priority: 2 }));
    expect(d.days).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(d.item_ids).toEqual(['a', 'z']);
    expect(draftToForm(d)).toMatchObject({ id: 'd1', days_of_week: null, priority: 2, starts_at: '11:30', ends_at: '16:00' });
    expect(draftToForm({ ...d, days: [3, 1, 1] }).days_of_week).toEqual([1, 3]);
    expect(draftToForm({ ...d, days: [] }).days_of_week).toEqual([]);
    expect(draftToForm({ ...emptyDaypartDraft(), name: 'X' })).not.toHaveProperty('id');
  });

  it('explains what is wrong, field by field', () => {
    const empty = daypartDraftErrors(emptyDaypartDraft());
    expect(empty.name).toBe('Give it a name in English, for example Lunch.');
    expect(empty.starts_at).toBe('Choose when it starts.');
    expect(empty.ends_at).toBe('Choose when it ends.');
    const bad = daypartDraftErrors({ ...emptyDaypartDraft(), name: 'x'.repeat(61), starts_at: '25:00', ends_at: '7', priority: 'high' });
    expect(bad.name).toMatch(/60 characters/);
    expect(bad.starts_at).toMatch(/like 07:00/);
    expect(bad.ends_at).toMatch(/like 16:00/);
    expect(bad.priority).toMatch(/whole number/);
    expect(daypartDraftErrors({ ...emptyDaypartDraft(), name: 'Late', starts_at: '22:00', ends_at: '02:00' })).toEqual({});
  });

  it('tells a changed draft from an unchanged one', () => {
    const a = draftFromDaypart(dp({ item_ids: ['a', 'b'] }));
    expect(sameDaypart(a, { ...a, item_ids: ['b', 'a'] })).toBe(false);
    expect(sameDaypart(a, { ...a })).toBe(true);
    expect(sameDaypart(a, { ...a, starts_at: '11:00' })).toBe(false);
  });
});

const dish = (over: Partial<PickerDish>): PickerDish => ({
  id: 'x', name: 'X', name_bs: null, name_ar: null, price: 5, is_available: true, unavailable_until: null,
  category: 'Food', section: 'Mains', categoryOrder: 0, sectionOrder: 0, order: 0, ...over,
});

describe('the dish picker', () => {
  const dishes = [
    dish({ id: 'c', name: 'Ćevapi', name_bs: 'Ćevapi', category: 'Food', section: 'Grill', order: 2 }),
    dish({ id: 'l', name: 'Lemonade', category: 'Drinks', section: 'Cold', categoryOrder: 1 }),
    dish({ id: 'b', name: 'Burger', category: 'Food', section: 'Grill', order: 1 }),
    dish({ id: 's', name: 'Soup', name_bs: 'Čorba', category: 'Food', section: 'Starters', sectionOrder: -1 }),
  ];

  it('groups by category in menu order', () => {
    expect(groupDishes(dishes).map((g) => [g.category, g.dishes.map((d) => d.id)])).toEqual([
      ['Food', ['s', 'b', 'c']],
      ['Drinks', ['l']],
    ]);
  });

  it('finds without accents, in any name or the section, every word', () => {
    expect(fold('Ćevapi Đuveč')).toBe('cevapi duvec');
    expect(groupDishes(dishes, 'cevapi').flatMap((g) => g.dishes.map((d) => d.id))).toEqual(['c']);
    expect(groupDishes(dishes, 'corba').flatMap((g) => g.dishes.map((d) => d.id))).toEqual(['s']);
    expect(groupDishes(dishes, 'grill bur').flatMap((g) => g.dishes.map((d) => d.id))).toEqual(['b']);
    expect(groupDishes(dishes, 'nothing')).toEqual([]);
    expect(groupDishes(dishes, '', new Set(['l'])).flatMap((g) => g.dishes.map((d) => d.id))).toEqual(['l']);
  });

  it('matches the start of words, and puts dishes found by name first', () => {
    const more = [
      dish({ id: 'cake', name: 'Chocolate Lava Cake', category: 'Desserts', section: 'Desserts', categoryOrder: 2 }),
      dish({ id: 'cola', name: 'Coca-Cola', category: 'Drinks', section: 'Soft drinks', categoryOrder: 1 }),
      dish({ id: 'penne', name: 'Penne Arrabbiata', category: 'Mains', section: 'Pasta & Risotto', categoryOrder: 3 }),
      dish({ id: 'ris', name: 'Truffle Risotto', category: 'Mains', section: 'Pasta & Risotto', categoryOrder: 3, order: 5 }),
    ];
    expect(groupDishes(more, 'cola').flatMap((g) => g.dishes.map((d) => d.id))).toEqual(['cola']);
    expect(groupDishes(more, 'risotto').flatMap((g) => g.dishes.map((d) => d.id))).toEqual(['ris', 'penne']);
    expect(groupDishes(more, 'LAVA c').flatMap((g) => g.dishes.map((d) => d.id))).toEqual(['cake']);
  });

  it('lists names the way a sentence does', () => {
    expect(namesList([])).toBe('');
    expect(namesList(['Soup'])).toBe('Soup');
    expect(namesList(['Soup', 'Cake'])).toBe('Soup and Cake');
    expect(namesList(['A', 'B', 'C'])).toBe('A, B, C');
    expect(namesList(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more');
  });
});

describe('the daily menu draft', () => {
  const row = {
    day: '2026-12-02', title: 'Daily menu', title_bs: 'Dnevni meni', title_ar: null, note: null, note_bs: 'Juha i glavno jelo', note_ar: null,
    entries: [{ menu_item_id: 'b', sort_order: 2, price_override_minor: 900 }, { menu_item_id: 'a', sort_order: 1, price_override_minor: null }],
  };

  it('starts a new day with the usual titles and no dishes', () => {
    expect(dailyDraftFrom(null, '2026-12-03')).toEqual({ day: '2026-12-03', title: 'Daily menu', title_bs: 'Dnevni meni', title_ar: 'قائمة اليوم', note: '', note_bs: '', note_ar: '', entries: [] });
  });

  it('sends every field, the dishes numbered in order, and keeps a price set before', () => {
    const d = dailyDraftFrom(row, row.day);
    expect(d.entries.map((e) => e.menu_item_id)).toEqual(['a', 'b']);
    expect(dailyDraftToInput({ ...d, note: '  Soup and a main  ' })).toEqual({
      day: '2026-12-02', title: 'Daily menu', title_bs: 'Dnevni meni', title_ar: null, note: 'Soup and a main',
      note_bs: 'Juha i glavno jelo', note_ar: null,
      entries: [{ menu_item_id: 'a', sort_order: 1 }, { menu_item_id: 'b', sort_order: 2, price_override_minor: 900 }],
    });
    expect(dailyDraftToInput(d, false).published).toBe(false);
    expect(dailyDraftToInput(d)).not.toHaveProperty('published');
  });

  it('refuses to publish an empty menu, and says what is too long', () => {
    const d = dailyDraftFrom(null, '2026-12-02');
    expect(dailyDraftErrors(d)).toEqual({});
    expect(dailyDraftErrors(d, true).entries).toBe('Add at least one dish before you publish.');
    const long = dailyDraftErrors({ ...d, title: ' ', note: 'n'.repeat(501), title_ar: 'a'.repeat(81) });
    expect(long.title).toMatch(/title in English/);
    expect(long.note).toMatch(/500 characters \(it has 501\)/);
    expect(dailyDraftErrors({ ...d, note_ar: 'n'.repeat(501) }).note_ar).toMatch(/500 characters/);
    expect(long.title_ar).toMatch(/80 characters/);
    expect(dailyDraftErrors({ ...d, day: '' }).day).toBe('Choose a day.');
  });

  it('moves, adds and takes off dishes', () => {
    expect(moveEntry(['a', 'b', 'c'], 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moveEntry(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveEntry(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
    const e = toggleEntry([], 'a');
    expect(e).toEqual([{ menu_item_id: 'a', price_override_minor: null }]);
    expect(toggleEntry(e, 'a')).toEqual([]);
    const d = dailyDraftFrom(row, row.day);
    expect(sameDailyDraft(d, { ...d })).toBe(true);
    expect(sameDailyDraft(d, { ...d, entries: [...d.entries].reverse() })).toBe(false);
  });

  it('names the days around today', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(dayLabel('2026-12-02', '2026-12-02')).toBe('Today');
    expect(dayLabel('2026-12-03', '2026-12-02')).toBe('Tomorrow');
    expect(dayLabel('2026-12-01', '2026-12-02')).toBe('Yesterday');
    expect(dayLabel('2026-12-09', '2026-12-02')).toBe('Wed 9 Dec');
  });
});

describe('stock in words', () => {
  const line = (over: Partial<StockLine>): StockLine => ({
    remaining: null, low_threshold: null, closed_by_stock: false, is_available: true, unavailable_until: null, ...over,
  });
  const now = wed(12);

  it('says every state in words, not colour', () => {
    expect(stockStatus(line({}), now, TZ)).toEqual({ tone: 'uncounted', text: 'Not counted' });
    expect(stockStatus(line({ remaining: 12, low_threshold: 3 }), now, TZ)).toEqual({ tone: 'ok', text: '12 left' });
    expect(stockStatus(line({ remaining: 3, low_threshold: 3 }), now, TZ)).toEqual({ tone: 'low', text: 'Low: 3 left' });
    expect(stockStatus(line({ remaining: 0 }), now, TZ)).toEqual({ tone: 'out', text: 'None left' });
    expect(stockStatus(line({ remaining: 0, is_available: false, closed_by_stock: true }), now, TZ)).toEqual({ tone: 'out', text: 'Sold out: none left' });
    expect(stockStatus(line({ is_available: false }), now, TZ)).toEqual({ tone: 'off', text: 'Sold out until switched back' });
    expect(stockStatus(line({ unavailable_until: wed(16).toISOString() }), now, TZ)).toEqual({ tone: 'off', text: 'Sold out until 16:00' });
    // A "sold out until" that has passed is over.
    expect(stockStatus(line({ remaining: 5, unavailable_until: wed(11).toISOString() }), now, TZ).text).toBe('5 left');
    expect(isHeldOff(line({ unavailable_until: wed(16).toISOString() }), now)).toBe(true);
    expect(isHeldOff(line({ unavailable_until: wed(11).toISOString() }), now)).toBe(false);
    expect(isHeldOff(line({ is_available: false }), now)).toBe(true);
  });

  it('says until when, today, tomorrow or on a weekday', () => {
    expect(untilLabel(wed(16).toISOString(), now, TZ)).toBe('until 16:00');
    expect(untilLabel(new Date(Date.UTC(2026, 11, 3, 4)), now, TZ)).toBe('until tomorrow 05:00');
    expect(untilLabel(new Date(Date.UTC(2026, 11, 5, 4)), now, TZ)).toBe('until Sat 05:00');
  });

  it('reckons end of service and end of day as the server does', () => {
    const lunch = dp({ item_ids: ['soup'] });
    const dinner = dp({ id: 'd2', name: 'Dinner', starts_at: '16:00', ends_at: '23:00', item_ids: ['steak'] });
    const all = dp({ id: 'd3', name: 'Bar', starts_at: '10:00', ends_at: '18:00', item_ids: ['soup'] });
    // The dish's own menu times running now: the latest end.
    expect(serviceEnd('soup', [lunch, dinner, all], wed(12), TZ)).toEqual(wed(18));
    // A dish in none: the restaurant's running menu times, the earliest end.
    expect(serviceEnd('bread', [lunch, dinner, all], wed(12), TZ)).toEqual(wed(16));
    // Nothing running: the end of the business day, 05:00 tomorrow.
    expect(serviceEnd('bread', [lunch, dinner], wed(23, 30), TZ)).toEqual(new Date(Date.UTC(2026, 11, 3, 4)));
    expect(serviceEnd('soup', [{ ...lunch, is_active: false }], wed(12), TZ)).toEqual(new Date(Date.UTC(2026, 11, 3, 4)));
    // Before 05:00 the business day is still yesterday's.
    expect(businessDayEnd(wed(3), TZ)).toEqual(new Date(Date.UTC(2026, 11, 2, 4)));
    expect(businessDayEnd(wed(12), TZ, 1)).toEqual(new Date(Date.UTC(2026, 11, 4, 4)));
  });

  it('checks a count before it is sent', () => {
    expect(stockDraftErrors({ remaining: '', reset_to: '', reset_policy: 'none', low_threshold: '' }).remaining).toMatch(/whole number/);
    expect(stockDraftErrors({ remaining: '-1', reset_to: '', reset_policy: 'none', low_threshold: '' }).remaining).toBeDefined();
    expect(stockDraftErrors({ remaining: '4', reset_to: '', reset_policy: 'daily', low_threshold: '' }).reset_to).toMatch(/goes back to/);
    expect(stockDraftErrors({ remaining: '4', reset_to: 'x', reset_policy: 'none', low_threshold: '2.5' })).toEqual({
      reset_to: 'Use a whole number, or leave it empty.', low_threshold: 'Use a whole number, or leave it empty.',
    });
    expect(stockDraftErrors({ remaining: '0', reset_to: '20', reset_policy: 'service', low_threshold: '3' })).toEqual({});
    expect(stockDraftToInput({ remaining: ' 7 ', reset_to: '', reset_policy: 'none', low_threshold: '2' }))
      .toEqual({ remaining: 7, resetTo: null, resetPolicy: 'none', lowThreshold: 2 });
  });
});

describe('one idempotency key per press', () => {
  it('keeps the key for the same request until it goes through', () => {
    let n = 0;
    const key = createActionKey(() => `k${++n}`);
    expect(key.keyFor({ a: 1, b: [1, 2] })).toBe('k1');
    // The same request again (a retry), keys in another order: the same key.
    expect(key.keyFor({ b: [1, 2], a: 1 })).toBe('k1');
    // A changed request is a new action.
    expect(key.keyFor({ a: 2, b: [1, 2] })).toBe('k2');
    key.done();
    expect(key.keyFor({ a: 2, b: [1, 2] })).toBe('k3');
  });

  it('compares requests by content', () => {
    expect(stableJson({ b: 1, a: { d: 1, c: 2 } })).toBe('{"a":{"c":2,"d":1},"b":1}');
    expect(stableJson([{ b: 1, a: 2 }])).toBe('[{"a":2,"b":1}]');
  });

  it('says what went wrong in words a manager can act on', () => {
    expect(errorText(new Error('TypeError: Failed to fetch'))).toMatch(/connection dropped/);
    expect(errorText({ message: 'idempotency_conflict' })).toMatch(/already sent/);
    expect(errorText({ message: 'A daypart needs a name of 1 to 60 characters' })).toBe('A daypart needs a name of 1 to 60 characters');
    expect(errorText(null)).toBe('Something went wrong.');
  });
});
