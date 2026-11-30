import { describe, expect, it } from 'vitest';
import {
  aheadLabel, dayText, daysBetween, localDate, pickupDays, whenText,
  clock, copyDayToAll, counterSection, formProblems, fromWeekHours, hoursProblems, minutesUntil, normalizePhone, phoneValid,
  pickupErrorKey, pickupStatusPath, slotsByHour, statusIndex, toOrderLines, toWeekHours,
} from './model';
import { PICKUP_STRINGS, pt } from './strings';
import type { CartItem } from '@/lib/cart-store';

const TZ = 'Europe/Sarajevo';

describe('time', () => {
  it('writes the restaurant\'s wall clock in 24 hours, whatever the device zone', () => {
    expect(clock('2026-12-04T11:15:00Z', TZ)).toBe('12:15');
    expect(clock('2026-07-04T22:05:00Z', TZ)).toBe('00:05'); // summer time, past midnight
    expect(clock(null, TZ)).toBe('');
    expect(clock('nope', TZ)).toBe('');
  });

  it('counts minutes up to a time, never below 0', () => {
    const now = new Date('2026-12-04T11:00:00Z');
    expect(minutesUntil('2026-12-04T11:14:01Z', now)).toBe(15);
    expect(minutesUntil('2026-12-04T10:00:00Z', now)).toBe(0);
  });

  it("tells the restaurant's calendar date and the days between two dates", () => {
    expect(localDate('2026-12-04T22:30:00Z', TZ)).toBe('2026-12-04'); // 23:30 in Sarajevo
    expect(localDate('2026-12-04T23:30:00Z', TZ)).toBe('2026-12-05'); // 00:30 the next day there
    expect(daysBetween('2026-12-04', '2026-12-05')).toBe(1);
    expect(daysBetween('2026-12-28', '2027-01-02')).toBe(5);
    expect(daysBetween('2026-12-04', '2026-12-04')).toBe(0);
  });

  it('names a day as today, tomorrow or a short date, in Latin digits', () => {
    const words = { today: 'Danas', tomorrow: 'Sutra' };
    expect(dayText('2026-12-04', '2026-12-04', 'bs', words)).toBe('Danas');
    expect(dayText('2026-12-05', '2026-12-04', 'bs', words)).toBe('Sutra');
    expect(dayText('2026-12-07', '2026-12-04', 'en')).toMatch(/Mon.*7.*Dec|Mon.*Dec.*7/);
    expect(dayText('2026-12-07', '2026-12-04', 'ar')).toMatch(/[0-9]/);
    expect(dayText('2026-12-07', '2026-12-04', 'ar')).not.toMatch(/[٠-٩]/);
  });

  it('writes a time with its day only when it is not today', () => {
    const now = '2026-12-04T10:00:00Z';
    expect(whenText('2026-12-04T11:15:00Z', TZ, now)).toBe('12:15');
    expect(whenText('2026-12-05T11:15:00Z', TZ, now)).toBe('Tomorrow 12:15');
    expect(whenText('2026-12-09T11:15:00Z', TZ, now)).toMatch(/Wed.*9.*Dec 12:15|Wed.*Dec.*9 12:15/);
    expect(whenText(null, TZ, now)).toBe('');
  });

  it('lists today (while it has slots) and the coming days that have slots', () => {
    const s = (iso: string) => ({ start: iso, end: iso, available: true, full: false });
    const state = { now: '2026-12-04T10:00:00Z', slots: [s('2026-12-04T11:00:00Z')], days: [{ date: '2026-12-05', slots: [s('2026-12-05T08:00:00Z')] }, { date: '2026-12-06', slots: [] }] };
    expect(pickupDays(state, TZ).map((d) => d.date)).toEqual(['2026-12-04', '2026-12-05']);
    expect(pickupDays({ ...state, slots: [] }, TZ).map((d) => d.date)).toEqual(['2026-12-05']);
    expect(pickupDays({ now: state.now, slots: state.slots }, TZ).map((d) => d.date)).toEqual(['2026-12-04']);
    expect(pickupDays(undefined, TZ)).toEqual([]);
    expect([aheadLabel(0), aheadLabel(1), aheadLabel(3)]).toEqual(['Today only', 'Today and tomorrow', 'Today and the next 3 days']);
  });

  it('groups slots by hour, in order', () => {
    const s = (iso: string) => ({ start: iso, end: iso, available: true, full: false });
    const g = slotsByHour([s('2026-12-04T11:45:00Z'), s('2026-12-04T12:00:00Z'), s('2026-12-04T12:15:00Z')], TZ);
    expect(g.map((h) => [h.hour, h.slots.length])).toEqual([['12', 1], ['13', 2]]);
  });
});

describe('the guest\'s form', () => {
  it('keeps the digits and one leading +', () => {
    expect(normalizePhone('+387 (61) 234-567')).toBe('+38761234567');
    expect(normalizePhone('061 2+34')).toBe('061234');
    expect(phoneValid('061 234 567')).toBe(true);
    expect(phoneValid('12345')).toBe(false);
    expect(phoneValid('+1234567890123456')).toBe(false);
  });

  it('asks for a time, a name, and a phone number when the restaurant wants one', () => {
    expect(formProblems({ name: '', phone: '', when: null }, true)).toEqual(['time', 'name', 'phone']);
    expect(formProblems({ name: 'Amra', phone: '', when: 'asap' }, false)).toEqual([]);
    expect(formProblems({ name: 'Amra', phone: '12', when: 'asap' }, false)).toEqual(['phone']);
    expect(formProblems({ name: ' Amra ', phone: '061 234 567', when: '2026-12-04T12:00:00Z' }, true)).toEqual([]);
  });

  it('sends the cart as the table\'s checkout does: options, combos, notes, the price seen', () => {
    const items = [
      { id: 'a', menuItemId: 'm1', name: 'Latte', price: 4.5, quantity: 2, modifiers: [{ group_id: 'g', option_id: 'o1', name: 'Oat', quantity: 1, price_delta_minor: 50 }] },
      { id: 'b', name: 'Combo', price: 12, quantity: 1, notes: 'no ice', combo: { components: [{ slot_id: 's', item_id: 'i', name: 'Fries' }] } },
    ] as unknown as CartItem[];
    const lines = toOrderLines(items);
    expect(lines[0]).toMatchObject({ menu_item_id: 'm1', quantity: 2, notes: null, unit_price_seen: 4.5 });
    expect(lines[0].modifiers).toEqual([{ option_id: 'o1', quantity: 1 }]);
    expect(lines[1]).toMatchObject({ menu_item_id: 'b', notes: 'no ice', choices: [{ slot_id: 's', item_id: 'i' }] });
  });
});

describe('errors', () => {
  it('maps every server refusal to its sentence, with the time it names', () => {
    expect(pickupErrorKey({ message: 'Pickup slot full', details: '13:00' })).toEqual({ key: 'err_full', detail: '13:00' });
    expect(pickupErrorKey({ message: 'Pickup paused', details: '12:30' }).key).toBe('err_paused');
    expect(pickupErrorKey({ message: 'Pickup off' }).key).toBe('err_off');
    expect(pickupErrorKey({ message: 'Pickup slot unavailable' }).key).toBe('err_slot');
    expect(pickupErrorKey({ message: 'Pickup name required' }).key).toBe('err_name');
    expect(pickupErrorKey({ message: 'Pickup phone invalid' }).key).toBe('err_phone');
    expect(pickupErrorKey({ message: 'Pickup too many open orders' }).key).toBe('err_too_many');
    expect(pickupErrorKey({ message: 'Unavailable: Lava Cake', code: 'P0002' }).key).toBe('err_unavailable');
    expect(pickupErrorKey({ message: 'Prices changed' }).key).toBe('err_prices');
    expect(pickupErrorKey({ message: 'Ordering is paused' }).key).toBe('err_ordering_paused');
    expect(pickupErrorKey(new Error('boom')).key).toBe('err_generic');
    expect(pickupErrorKey(null).key).toBe('err_generic');
  });
});

describe('status and the counter', () => {
  it('orders the four steps and sorts the counter\'s sections', () => {
    expect(['received', 'preparing', 'ready', 'collected', 'cancelled'].map((s) => statusIndex(s as never))).toEqual([0, 1, 2, 3, -1]);
    expect(counterSection({ status: 'ready', scheduled: false })).toBe('ready');
    expect(counterSection({ status: 'received', scheduled: true })).toBe('later');
    expect(counterSection({ status: 'preparing', scheduled: false })).toBe('now');
    expect(counterSection({ status: 'cancelled', scheduled: false })).toBe('done');
    expect(pickupStatusPath('ab cd')).toBe('/pickup/order/ab%20cd');
  });
});

describe('admin hours', () => {
  it('round-trips the week, copies a day, and finds windows that close early or overlap', () => {
    const hours = [{ day_of_week: 1, opens_at: '08:00', closes_at: '12:00' }, { day_of_week: 1, opens_at: '16:00', closes_at: '20:00' }];
    const week = toWeekHours(hours);
    expect(fromWeekHours(week)).toEqual(hours);
    expect(Object.values(copyDayToAll(week, 1)).every((d) => d.length === 2)).toBe(true);
    expect(hoursProblems(week)).toEqual([]);
    expect(hoursProblems({ ...week, 2: [{ opens_at: '12:00', closes_at: '09:00' }] })).toEqual(['day:2:order']);
    expect(hoursProblems({ ...week, 3: [{ opens_at: '08:00', closes_at: '12:00' }, { opens_at: '11:00', closes_at: '13:00' }] })).toEqual(['day:3:overlap']);
  });
});

describe('words', () => {
  it('has every sentence in English, Bosnian and Arabic, and fills in its blanks', () => {
    for (const [key, entry] of Object.entries(PICKUP_STRINGS)) {
      for (const lang of ['en', 'bs', 'ar'] as const) expect(entry[lang].trim(), `${key}.${lang}`).not.toBe('');
      const blanks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
      expect(blanks(entry.bs), key).toBe(blanks(entry.en));
      expect(blanks(entry.ar), key).toBe(blanks(entry.en));
    }
    expect(pt('err_full', 'bs', { time: '13:00' })).toBe('Termin 13:00 se upravo popunio. Izaberite drugo vrijeme.');
  });

  it('never says the guest pays by card in the app', () => {
    for (const entry of Object.values(PICKUP_STRINGS)) {
      expect(entry.en).not.toMatch(/pay (online|by phone|in the app)|card details/i);
    }
  });
});
