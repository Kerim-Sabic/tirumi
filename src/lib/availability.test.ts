import { describe, expect, it } from 'vitest';
import { isOrderable, lowStockLeft, unorderableDetail, unorderableReason, windowLabel, type MenuTimeItem } from '@/lib/availability';

/** A Sarajevo wall-clock time in December (UTC+1). */
const at = (local: string) => new Date(`2026-12-04T${local}:00+01:00`);
const dish = { is_available: true, available_from: null, available_to: null };

describe('availability without workstream D\'s data (as before)', () => {
  it('sold out, outside its window, or orderable', () => {
    expect(unorderableReason({ ...dish, is_available: false }, at('12:00'))).toBe('sold_out');
    expect(unorderableReason({ ...dish, available_from: '07:00', available_to: '11:30' }, at('12:00'))).toBe('off_hours');
    expect(unorderableReason({ ...dish, available_from: '22:00', available_to: '02:00' }, at('01:00'))).toBeNull();
    expect(unorderableReason(dish, at('12:00'))).toBeNull();
    expect(windowLabel({ ...dish, available_from: '07:00', available_to: '11:30' })).toBe('Available 07:00–11:30');
    expect(windowLabel(dish)).toBeNull();
  });
});

describe('with D\'s data', () => {
  it('honours unavailable_until on the dish row until it has passed', () => {
    const until = '2026-12-04T15:00:00.000Z'; // 16:00 in Sarajevo
    expect(unorderableDetail({ ...dish, unavailable_until: until }, at('13:00')))
      .toEqual({ reason: 'sold_out', cause: 'until', until, from: null });
    expect(unorderableReason({ ...dish, unavailable_until: until }, at('16:00'))).toBeNull();
  });

  it('stock at 0 and a person\'s "off" are sold out', () => {
    const stock: MenuTimeItem = { orderable: false, reason: 'stock', until: null, available_from: null };
    expect(unorderableDetail(dish, at('12:00'), stock)).toMatchObject({ reason: 'sold_out', cause: 'stock' });
    expect(unorderableDetail({ ...dish, is_available: false }, at('12:00'), stock)).toMatchObject({ cause: 'stock' });
    expect(unorderableDetail({ ...dish, is_available: false }, at('12:00'))).toMatchObject({ cause: 'manual' });
    expect(isOrderable(dish, at('12:00'), stock)).toBe(false);
  });

  it('a daypart is off_hours, labelled with its next start, and over once that has passed', () => {
    const daypart: MenuTimeItem = { orderable: false, reason: 'daypart', until: null, available_from: '2026-12-04T17:00:00.000Z' };
    expect(unorderableDetail(dish, at('12:00'), daypart)).toEqual({ reason: 'off_hours', cause: 'daypart', until: null, from: '2026-12-04T17:00:00.000Z' });
    expect(windowLabel(dish, daypart, at('12:00'))).toBe('Available from 18:00');
    expect(unorderableReason(dish, at('18:01'), daypart)).toBeNull();
    // A daypart with no next start (a daily-menu-only dish): off, no label.
    expect(unorderableReason(dish, at('12:00'), { ...daypart, available_from: null })).toBe('off_hours');
    expect(windowLabel(dish, { ...daypart, available_from: null }, at('12:00'))).toBeNull();
  });

  it('"sold out until" from D ends by itself; an orderable state changes nothing', () => {
    const until: MenuTimeItem = { orderable: false, reason: 'until', until: '2026-12-04T15:00:00.000Z', available_from: null };
    expect(unorderableReason(dish, at('15:59'), until)).toBe('sold_out');
    expect(unorderableReason(dish, at('16:00'), until)).toBeNull();
    const fine: MenuTimeItem = { orderable: true, reason: null, until: null, available_from: null, remaining: 2, low_stock: true };
    expect(unorderableReason({ ...dish, available_from: '07:00', available_to: '11:30' }, at('12:00'), fine)).toBe('off_hours');
    expect(lowStockLeft(fine)).toBe(2);
    expect(lowStockLeft({ ...fine, low_stock: false })).toBeNull();
    expect(lowStockLeft(null)).toBeNull();
  });
});
