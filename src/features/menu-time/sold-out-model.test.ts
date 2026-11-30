import { describe, expect, it } from 'vitest';
import {
  applyChange, businessDayOf, canStep, clockTime, deriveStatus, describeStatus, endOfBusinessDay, errorText, filterDishes,
  groupDishes, isRetryableError, makeClock, matchesQuery, nextRemaining, projectDish, rowActions, settleDish, untilWord,
  type Clock, type DishContext, type DishInput,
} from './sold-out-model';

const TZ = 'Europe/Sarajevo';
// 1 Dec 2026, 12:00 in Sarajevo (UTC+1 in winter): business day 2026-12-01, ends 05:00 on 2 Dec = 04:00Z.
const clock: Clock = makeClock(new Date('2026-12-01T11:00:00Z'), TZ);
const DAY_END = '2026-12-02T04:00:00.000Z';
const TOMORROW_END = '2026-12-03T04:00:00.000Z';
const CTX: DishContext = { hours: null, dailyMenu: false, stockOn: true };

const dish = (over: Partial<DishInput> = {}): DishInput => ({
  id: 'soup', name: 'Tomato soup', categoryId: 'starters', categoryName: 'Starters', order: [1, 1, 1],
  isAvailable: true, unavailableUntil: null, stock: null, ...over,
});

describe('the business day and the clock', () => {
  it('starts at 05:00 on the restaurant\'s clock', () => {
    expect(businessDayOf(new Date('2026-12-02T01:00:00Z'), TZ)).toBe('2026-12-01'); // 02:00 local: still yesterday
    expect(businessDayOf(new Date('2026-12-02T05:00:00Z'), TZ)).toBe('2026-12-02'); // 06:00 local
  });

  it('ends a business day at 05:00 the next morning', () => {
    expect(endOfBusinessDay('2026-12-01', TZ).toISOString()).toBe(DAY_END);
  });

  it('names a sold-out time by the day it ends, or as end of service', () => {
    expect(untilWord(DAY_END, clock)).toBe('day');
    expect(untilWord(TOMORROW_END, clock)).toBe('tomorrow');
    expect(untilWord('2026-12-01T20:30:00Z', clock)).toBe('service'); // 21:30 local
  });

  it('shows the clock time of a sold-out time', () => {
    expect(clockTime(DAY_END, TZ)).toBe('05:00');
    expect(clockTime('2026-12-01T20:30:00Z', TZ)).toBe('21:30');
  });
});

describe('the state of a dish, in the server\'s order of reasons', () => {
  it('is on, and says so; a counted dish says how many are left', () => {
    expect(deriveStatus(dish(), clock, CTX)).toMatchObject({ kind: 'on', counted: false });
    expect(describeStatus(deriveStatus(dish(), clock, CTX), clock).text).toBe('On');
    const counted = dish({ stock: { remaining: 4, closedByStock: false, lowThreshold: null } });
    expect(describeStatus(deriveStatus(counted, clock, CTX), clock).text).toBe('On · 4 left');
  });

  it('says a counted dish is running low at its threshold', () => {
    const low = dish({ stock: { remaining: 2, closedByStock: false, lowThreshold: 2 } });
    expect(describeStatus(deriveStatus(low, clock, CTX), clock).text).toBe('On · 2 left · running low');
  });

  it('is sold out by stock at 0, and by stock when the count closed it', () => {
    const zero = dish({ isAvailable: false, stock: { remaining: 0, closedByStock: true, lowThreshold: null } });
    expect(deriveStatus(zero, clock, CTX).kind).toBe('stock');
    expect(describeStatus(deriveStatus(zero, clock, CTX), clock).text).toBe('Sold out by stock · 0 left');
    const closed = dish({ isAvailable: false, stock: { remaining: null, closedByStock: true, lowThreshold: null } });
    expect(describeStatus(deriveStatus(closed, clock, CTX), clock).text).toBe('Sold out by stock');
  });

  it('ignores counts when the restaurant does not count stock', () => {
    const counted = dish({ stock: { remaining: 0, closedByStock: false, lowThreshold: null } });
    expect(deriveStatus(counted, clock, { ...CTX, stockOn: false })).toMatchObject({ kind: 'on', counted: false });
  });

  it('is switched off by staff until they switch it back on, even with a count at 0 that did not close it', () => {
    expect(describeStatus(deriveStatus(dish({ isAvailable: false }), clock, CTX), clock).text).toBe('Sold out until I switch it back on');
    const manualZero = dish({ isAvailable: false, stock: { remaining: 0, closedByStock: false, lowThreshold: null } });
    expect(deriveStatus(manualZero, clock, CTX).kind).toBe('manual');
  });

  it('is sold out until a named time, with its clock time', () => {
    const day = dish({ unavailableUntil: DAY_END });
    expect(describeStatus(deriveStatus(day, clock, CTX), clock).text).toBe('Sold out until end of day (05:00)');
    const tomorrow = dish({ unavailableUntil: TOMORROW_END });
    expect(describeStatus(deriveStatus(tomorrow, clock, CTX), clock).text).toBe('Sold out until tomorrow (05:00)');
    const service = dish({ unavailableUntil: '2026-12-01T20:30:00Z' });
    expect(describeStatus(deriveStatus(service, clock, CTX), clock).text).toBe('Sold out until end of service (21:30)');
  });

  it('is on again once a sold-out time has passed', () => {
    expect(deriveStatus(dish({ unavailableUntil: '2026-12-01T10:00:00Z' }), clock, CTX).kind).toBe('on');
  });

  it('is outside its hours when a daypart is off, and says when it starts', () => {
    const today = { ...CTX, hours: { from: '2026-12-01T11:00:00Z' } }; // 12:00 today
    expect(describeStatus(deriveStatus(dish(), clock, today), clock).text).toBe('Outside its hours · from 12:00');
    const tomorrow = { ...CTX, hours: { from: '2026-12-02T06:00:00Z' } }; // 07:00 tomorrow
    expect(describeStatus(deriveStatus(dish(), clock, tomorrow), clock).text).toBe('Outside its hours · tomorrow from 07:00');
  });

  it('reports a daily menu entry', () => {
    expect(deriveStatus(dish(), clock, { ...CTX, dailyMenu: true }).dailyMenu).toBe(true);
  });
});

describe('which controls a row offers', () => {
  it('offers 86 on a dish that is on, and the count when it is counted', () => {
    expect(rowActions(deriveStatus(dish(), clock, CTX))).toEqual({ stepper: false, eightySix: true, backOn: false });
    const counted = dish({ stock: { remaining: 3, closedByStock: false, lowThreshold: null } });
    expect(rowActions(deriveStatus(counted, clock, CTX))).toEqual({ stepper: true, eightySix: true, backOn: false });
  });

  it('offers back on for a dish sold out until a time, or switched off', () => {
    expect(rowActions(deriveStatus(dish({ unavailableUntil: DAY_END }), clock, CTX))).toMatchObject({ backOn: true, eightySix: true });
    expect(rowActions(deriveStatus(dish({ isAvailable: false }), clock, CTX))).toMatchObject({ backOn: true });
  });

  it('offers the count, not 86, for a dish sold out by its count', () => {
    const zero = dish({ isAvailable: false, stock: { remaining: 0, closedByStock: true, lowThreshold: null } });
    expect(rowActions(deriveStatus(zero, clock, CTX))).toEqual({ stepper: true, eightySix: false, backOn: false });
    const uncounted = dish({ isAvailable: false, stock: { remaining: null, closedByStock: true, lowThreshold: null } });
    expect(rowActions(deriveStatus(uncounted, clock, CTX))).toEqual({ stepper: false, eightySix: false, backOn: true });
  });

  it('steps a count without going below 0', () => {
    expect(nextRemaining(0, -1)).toBe(0);
    expect(nextRemaining(3, -1)).toBe(2);
    expect(nextRemaining(3, 5)).toBe(8);
    expect(canStep(0, -1)).toBe(false);
    expect(canStep(0, 1)).toBe(true);
    expect(canStep(null, 1)).toBe(false);
  });
});

describe('the sheet\'s guess while a change is on its way', () => {
  it('shows an 86 until a time at once, without the time the server has not given yet', () => {
    const status = projectDish(dish(), [{ type: 'until', until: 'service' }], clock, CTX);
    expect(status).toMatchObject({ kind: 'until', until: null, untilWord: 'service' });
    expect(describeStatus(status, clock).text).toBe('Sold out until end of service');
  });

  it('names the day for an 86 until end of day or tomorrow', () => {
    expect(projectDish(dish(), [{ type: 'until', until: 'day' }], clock, CTX).untilWord).toBe('day');
    expect(projectDish(dish(), [{ type: 'until', until: 'tomorrow' }], clock, CTX).untilWord).toBe('tomorrow');
  });

  it('switches a dish off or back on at once', () => {
    expect(projectDish(dish(), [{ type: 'until', until: 'manual' }], clock, CTX).kind).toBe('manual');
    expect(projectDish(dish({ isAvailable: false }), [{ type: 'until', until: 'on' }], clock, CTX).kind).toBe('on');
  });

  it('keeps a dish sold out by its count when it is 86\'d (the count still says so)', () => {
    const zero = dish({ stock: { remaining: 0, closedByStock: false, lowThreshold: null } });
    expect(projectDish(zero, [{ type: 'until', until: 'service' }], clock, CTX).kind).toBe('stock');
  });

  it('adds a portion back to a dish sold out by stock, and it is on again', () => {
    const zero = dish({ isAvailable: false, stock: { remaining: 0, closedByStock: true, lowThreshold: null } });
    const status = projectDish(zero, [{ type: 'stock', delta: 1 }], clock, CTX);
    expect(describeStatus(status, clock).text).toBe('On · 1 left');
  });

  it('closes a counted dish when its last portion is taken', () => {
    const one = dish({ stock: { remaining: 1, closedByStock: false, lowThreshold: null } });
    expect(describeStatus(projectDish(one, [{ type: 'stock', delta: -1 }], clock, CTX), clock).text).toBe('Sold out by stock · 0 left');
  });

  it('applies several changes in the order they were made', () => {
    const status = projectDish(dish(), [{ type: 'until', until: 'day' }, { type: 'until', until: 'on' }], clock, CTX);
    expect(status.kind).toBe('on');
    expect(status.untilWord).toBeNull();
  });

  it('leaves a dish as it is for a count change it cannot make', () => {
    expect(applyChange(dish(), { type: 'stock', delta: 1 }, DAY_END)).toEqual(dish());
  });
});

describe('the server\'s answer replaces the guess', () => {
  it('takes the sold-out time the server gave', () => {
    const settled = settleDish(dish(), { type: 'until', until: 'day' }, { until: DAY_END }, clock.now);
    expect(describeStatus(deriveStatus(settled, clock, CTX), clock).text).toBe('Sold out until end of day (05:00)');
  });

  it('takes the dish\'s stock state from a count change', () => {
    const settled = settleDish(
      dish({ stock: { remaining: 1, closedByStock: false, lowThreshold: null } }),
      { type: 'stock', delta: -1 },
      { remaining: 0, closed_by_stock: true, is_available: false, unavailable_until: null, low_threshold: null },
      clock.now,
    );
    expect(deriveStatus(settled, clock, CTX).kind).toBe('stock');
  });
});

describe('grouping and search', () => {
  const dishes = [
    dish({ id: 'b', name: 'Bruschetta', categoryId: 'starters', categoryName: 'Starters', order: [1, 1, 2] }),
    dish({ id: 'a', name: 'Tomato soup', categoryId: 'starters', categoryName: 'Starters', order: [1, 1, 1] }),
    dish({ id: 'c', name: 'Grilled trout', categoryId: 'mains', categoryName: 'Mains', order: [2, 1, 1] }),
  ];

  it('groups dishes by category, in the menu\'s order', () => {
    const groups = groupDishes(dishes);
    expect(groups.map((g) => g.categoryName)).toEqual(['Starters', 'Mains']);
    expect(groups[0].dishes.map((d) => d.name)).toEqual(['Tomato soup', 'Bruschetta']);
  });

  it('matches every word of the search, in the name or the category', () => {
    expect(matchesQuery(dishes[1], '')).toBe(true);
    expect(matchesQuery(dishes[1], '  TOMATO  soup ')).toBe(true);
    expect(matchesQuery(dishes[1], 'soup starters')).toBe(true);
    expect(matchesQuery(dishes[1], 'soup mains')).toBe(false);
    expect(filterDishes(dishes, 'trout').map((g) => g.categoryName)).toEqual(['Mains']);
    expect(filterDishes(dishes, 'nothing here')).toEqual([]);
  });
});

describe('errors', () => {
  it('treats a dropped connection as retryable, and any other refusal as final', () => {
    expect(isRetryableError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isRetryableError(new Error('NetworkError when attempting to fetch resource.'))).toBe(true);
    expect(isRetryableError({ message: 'idempotency_in_progress' })).toBe(true);
    expect(isRetryableError({ message: 'You do not work at this restaurant' })).toBe(false);
  });

  it('says in words what happened', () => {
    expect(errorText(new TypeError('Failed to fetch'))).toBe('No connection: not confirmed yet. Trying again is safe.');
    expect(errorText({ message: 'You do not work at this restaurant' })).toBe('Not saved: You do not work at this restaurant');
  });
});
