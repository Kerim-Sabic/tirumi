import { describe, expect, it } from 'vitest';
import {
  daypartCurrentEnd, daypartNextStart, daypartOccurrences, daypartShape, fromLabelData, isDaypartOn, isLowStock, isStockOut,
  itemDaypartOk, itemNextStart, itemStateMap, localParts, parseTime, toDaypartPayload, validateDaypartForm, zonedToUtc,
  type DaypartForm, type MenuTimeState,
} from './model';

const TZ = 'Europe/Sarajevo';
/** A Sarajevo wall-clock time in December (UTC+1). */
const sa = (local: string) => new Date(`${local.replace(' ', 'T')}:00+01:00`);

const breakfast = { days_of_week: null, starts_at: '07:00', ends_at: '11:30', is_active: true, item_ids: ['eggs'] };
const late = { days_of_week: [5 as const], starts_at: '22:00', ends_at: '02:00', is_active: true, item_ids: ['soup'] };

describe('the clock', () => {
  it('parses times and reads the restaurant\'s wall clock', () => {
    expect(parseTime('07:30')).toBe(450);
    expect(parseTime('23:59:59')).toBe(1439);
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('')).toBeNull();
    expect(localParts(sa('2026-12-04 23:30'), TZ)).toMatchObject({ date: '2026-12-04', isoDow: 5, minutes: 1410 });
  });

  it('turns a wall-clock time into an instant, in winter and in summer', () => {
    expect(zonedToUtc(2026, 12, 4, 7 * 60, TZ).toISOString()).toBe('2026-12-04T06:00:00.000Z');
    expect(zonedToUtc(2026, 7, 4, 7 * 60, TZ).toISOString()).toBe('2026-07-04T05:00:00.000Z');
  });
});

describe('dayparts (as the SQL)', () => {
  it('runs from its start up to, not including, its end', () => {
    expect(isDaypartOn(breakfast, sa('2026-12-04 06:59'), TZ)).toBe(false);
    expect(isDaypartOn(breakfast, sa('2026-12-04 07:00'), TZ)).toBe(true);
    expect(isDaypartOn(breakfast, sa('2026-12-04 11:29'), TZ)).toBe(true);
    expect(isDaypartOn(breakfast, sa('2026-12-04 11:30'), TZ)).toBe(false);
  });

  it('crosses midnight; the night belongs to the day it started on', () => {
    expect(isDaypartOn(late, sa('2026-12-04 23:00'), TZ)).toBe(true); // Friday
    expect(isDaypartOn(late, sa('2026-12-05 01:30'), TZ)).toBe(true); // Saturday night-time, Friday's run
    expect(isDaypartOn(late, sa('2026-12-05 23:00'), TZ)).toBe(false);
    expect(isDaypartOn(late, sa('2026-12-04 01:30'), TZ)).toBe(false); // Thursday's night: not a Friday run
    expect(daypartCurrentEnd(late, sa('2026-12-05 01:30'), TZ)?.toISOString()).toBe('2026-12-05T01:00:00.000Z');
  });

  it('knows the next start, and has none without a day', () => {
    expect(daypartNextStart(breakfast, sa('2026-12-04 12:00'), TZ)?.toISOString()).toBe('2026-12-05T06:00:00.000Z');
    expect(daypartNextStart(late, sa('2026-12-05 12:00'), TZ)?.toISOString()).toBe('2026-12-11T21:00:00.000Z');
    expect(daypartNextStart({ ...breakfast, days_of_week: [] }, sa('2026-12-04 12:00'), TZ)).toBeNull();
    expect(daypartCurrentEnd(breakfast, sa('2026-12-04 12:00'), TZ)).toBeNull();
  });

  it('runs all day when start and end are equal', () => {
    const allDay = { days_of_week: [6, 7] as (6 | 7)[], starts_at: '00:00', ends_at: '00:00' };
    expect(isDaypartOn(allDay, sa('2026-12-05 15:00'), TZ)).toBe(true);
    expect(isDaypartOn(allDay, sa('2026-12-04 15:00'), TZ)).toBe(false);
    expect(daypartOccurrences(allDay, sa('2026-12-05 15:00'), TZ, 0, 1)).toHaveLength(2);
    expect(daypartShape(allDay)).toBe('all_day');
    expect(daypartShape(late)).toBe('overnight');
    expect(daypartShape(breakfast)).toBe('same_day');
    expect(daypartShape({ starts_at: 'x', ends_at: '10:00' })).toBe('invalid');
  });

  it('a dish: always on without dayparts, on in any of its dayparts, on all day from the daily menu', () => {
    const dinner = { days_of_week: null, starts_at: '18:00', ends_at: '23:00', is_active: true, item_ids: ['soup', 'eggs'] };
    const off = { ...breakfast, is_active: false, item_ids: ['burger'] };
    const all = [breakfast, dinner, off];
    const noon = sa('2026-12-04 12:00');
    expect(itemDaypartOk('burger', all, noon, TZ)).toBe(true); // only on an inactive daypart
    expect(itemDaypartOk('eggs', all, noon, TZ)).toBe(false);
    expect(itemDaypartOk('eggs', all, sa('2026-12-04 19:00'), TZ)).toBe(true);
    expect(itemDaypartOk('eggs', all, noon, TZ, true)).toBe(true);
    expect(itemNextStart('eggs', all, noon, TZ)?.toISOString()).toBe('2026-12-04T17:00:00.000Z');
    expect(itemNextStart('burger', all, noon, TZ)).toBeNull();
  });
});

describe('labels and stock', () => {
  it('gives what a "from 12:00" label needs', () => {
    const now = sa('2026-12-04 20:00');
    expect(fromLabelData(sa('2026-12-04 22:00'), now, TZ)).toEqual({ time: '22:00', daysAway: 0, weekday: 5 });
    expect(fromLabelData('2026-12-05T06:00:00.000Z', now, TZ)).toEqual({ time: '07:00', daysAway: 1, weekday: 6 });
    expect(fromLabelData(sa('2026-12-07 07:00'), now, TZ)).toMatchObject({ daysAway: 3, weekday: 1 });
  });

  it('low and out of stock', () => {
    expect(isLowStock({ remaining: 2, low_threshold: 2 })).toBe(true);
    expect(isLowStock({ remaining: 3, low_threshold: 2 })).toBe(false);
    expect(isLowStock({ remaining: null, low_threshold: 2 })).toBe(false);
    expect(isLowStock({ remaining: 1, low_threshold: null })).toBe(false);
    expect(isLowStock(null)).toBe(false);
    expect(isStockOut({ remaining: 0 })).toBe(true);
    expect(isStockOut({ remaining: null })).toBe(false);
    const state = { items: [{ menu_item_id: 'a', orderable: false }] } as unknown as MenuTimeState;
    expect(itemStateMap(state).get('a')?.orderable).toBe(false);
    expect(itemStateMap(null).size).toBe(0);
  });
});

describe('the daypart form', () => {
  const form: DaypartForm = { name: ' Breakfast ', name_bs: 'Doručak', days_of_week: [3, 1, 1], starts_at: '07:00:00', ends_at: '11:30', item_ids: ['a', 'a'] };

  it('says what is wrong', () => {
    expect(validateDaypartForm({ ...form, days_of_week: [1, 2], item_ids: ['a'] })).toEqual([]);
    expect(validateDaypartForm({ name: '', days_of_week: [0 as 1], starts_at: '7', ends_at: '25:00', item_ids: ['a', 'a'], name_ar: 'x'.repeat(61) }))
      .toEqual([
        { field: 'name', problem: 'required' }, { field: 'name_ar', problem: 'too_long' },
        { field: 'starts_at', problem: 'invalid_time' }, { field: 'ends_at', problem: 'invalid_time' },
        { field: 'days_of_week', problem: 'invalid_day' }, { field: 'item_ids', problem: 'duplicate_item' },
      ]);
    expect(validateDaypartForm({ ...form, name: 'x'.repeat(61), item_ids: [] })).toEqual([
      { field: 'name', problem: 'too_long' }, { field: 'days_of_week', problem: 'duplicate_day' },
    ]);
  });

  it('becomes the payload admin_save_daypart takes', () => {
    expect(toDaypartPayload(form)).toEqual({
      name: 'Breakfast', name_bs: 'Doručak', name_ar: null, days_of_week: [1, 3], starts_at: '07:00', ends_at: '11:30',
      priority: 0, is_active: true, item_ids: ['a'],
    });
    expect(toDaypartPayload({ ...form, id: 'x', days_of_week: null, is_active: false })).toMatchObject({ id: 'x', days_of_week: null, is_active: false });
  });
});
