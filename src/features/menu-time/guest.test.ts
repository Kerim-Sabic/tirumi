import { describe, expect, it } from 'vitest';
import type { MenuTimeItem } from '@/lib/availability';
import { dailyMenuNote, dailyMenuTitle, detailLabel, dishTime, fromLabel, menuTimeZone, nextRefreshDelay } from './guest';
import type { GuestDaypart, ItemTimeState, MenuTimeState } from './model';
import { MENU_TIME_STRINGS, mt, WEEKDAY_NAMES } from './strings';

const TZ = 'Europe/Sarajevo';
/** A Sarajevo wall-clock time on Friday 4 December 2026 (UTC+1). */
const at = (local: string, day = '04') => new Date(`2026-12-${day}T${local}:00+01:00`);
const iso = (local: string, day = '04') => at(local, day).toISOString();
const row = { id: 'burger', is_available: true, available_from: null, available_to: null };
const opts = { timeZone: TZ, locale: 'en' as const };

const daypartHeld = (from: string | null): MenuTimeItem => ({ orderable: false, reason: 'daypart', until: null, available_from: from });

describe('fromLabel: when a dish held off by its dayparts is served', () => {
  it('says today, tomorrow or the weekday, on the restaurant\'s clock, in each language', () => {
    expect(fromLabel(iso('11:30'), at('09:00'), TZ, 'en')).toBe('Available from 11:30');
    expect(fromLabel(iso('11:30'), at('09:00'), TZ, 'bs')).toBe('Dostupno od 11:30');
    expect(fromLabel(iso('11:30'), at('09:00'), TZ, 'ar')).toBe('متاح من 11:30');
    expect(fromLabel(iso('07:00', '05'), at('23:30'), TZ, 'en')).toBe('Tomorrow from 07:00');
    expect(fromLabel(iso('07:00', '05'), at('23:30'), TZ, 'bs')).toBe('Sutra od 07:00');
    // Monday 7 December from Friday.
    expect(fromLabel(iso('07:00', '07'), at('12:00'), TZ, 'en')).toBe('Monday from 07:00');
    expect(fromLabel(iso('07:00', '07'), at('12:00'), TZ, 'bs')).toBe('Ponedjeljak od 07:00');
    expect(fromLabel(iso('07:00', '07'), at('12:00'), TZ, 'ar')).toBe('يوم الاثنين من 07:00');
  });

  it('reads the restaurant\'s clock, not the phone\'s: 11:30 in Sarajevo is 11:30 whatever the time zone of the instant', () => {
    expect(fromLabel('2026-12-04T10:30:00Z', new Date('2026-12-04T08:00:00Z'), TZ, 'en')).toBe('Available from 11:30');
  });
});

describe('dishTime: label, hidden, only N left', () => {
  it('an orderable dish has no label; a low count shows "only N left"', () => {
    expect(dishTime(row, undefined, at('12:00'), opts)).toEqual({ detail: null, label: null, hidden: false, left: null });
    const low: MenuTimeItem = { orderable: true, reason: null, until: null, available_from: null, remaining: 3, low_stock: true };
    expect(dishTime(row, low, at('12:00'), opts).left).toBe(3);
    expect(dishTime(row, { ...low, low_stock: false }, at('12:00'), opts).left).toBeNull();
  });

  it('outside its dayparts: shown with the time by default, hidden where the pack says hide', () => {
    const held = daypartHeld(iso('11:30'));
    expect(dishTime(row, held, at('09:00'), opts)).toMatchObject({ label: 'Available from 11:30', hidden: false, left: null });
    expect(dishTime(row, held, at('09:00'), { ...opts, outOfDaypart: 'show' }).hidden).toBe(false);
    expect(dishTime(row, held, at('09:00'), { ...opts, outOfDaypart: 'hide' }).hidden).toBe(true);
  });

  it('flips to orderable at the daypart\'s start without a new answer from the server', () => {
    const held = daypartHeld(iso('11:30'));
    expect(dishTime(row, held, at('11:29'), { ...opts, outOfDaypart: 'hide' })).toMatchObject({ hidden: true });
    expect(dishTime(row, held, at('11:30'), { ...opts, outOfDaypart: 'hide' })).toEqual({ detail: null, label: null, hidden: false, left: null });
  });

  it('a daypart with no next start says "not served now"', () => {
    expect(dishTime(row, daypartHeld(null), at('09:00'), { ...opts, locale: 'bs' }).label).toBe('Trenutno se ne služi');
  });

  it('sold out by its count or by a person: the menu\'s own "Sold out", never hidden', () => {
    const stock: MenuTimeItem = { orderable: false, reason: 'stock', until: null, available_from: null };
    expect(dishTime(row, stock, at('12:00'), { ...opts, outOfDaypart: 'hide' })).toMatchObject({ label: 'Sold out', hidden: false });
    expect(dishTime({ ...row, is_available: false }, undefined, at('12:00'), { ...opts, locale: 'bs' }).label).toBe('Trenutno nema');
  });

  it('"until end of service": back at a time today, back tomorrow, or just sold out further off', () => {
    const until = (local: string, day = '04'): MenuTimeItem => ({ orderable: false, reason: 'until', until: iso(local, day), available_from: null });
    expect(dishTime(row, until('16:00'), at('13:00'), opts).label).toBe('Sold out · back at 16:00');
    expect(dishTime(row, until('16:00'), at('13:00'), { ...opts, locale: 'bs' }).label).toBe('Trenutno nema · ponovo od 16:00');
    expect(dishTime(row, until('05:00', '05'), at('22:00'), opts).label).toBe('Sold out · back tomorrow');
    expect(dishTime(row, until('05:00', '07'), at('22:00'), opts).label).toBe('Sold out');
    // Passed: orderable again.
    expect(dishTime(row, until('16:00'), at('16:00'), opts).label).toBeNull();
    // On the dish row itself (unavailable_until), with no D state.
    expect(dishTime({ ...row, unavailable_until: iso('16:00') } as typeof row, undefined, at('13:00'), opts).label).toBe('Sold out · back at 16:00');
  });

  it('the dish\'s own window keeps its old label', () => {
    const windowed = { ...row, available_from: '07:00', available_to: '11:30' };
    expect(detailLabel(windowed, { reason: 'off_hours', cause: 'window', until: null, from: null }, at('12:00'), TZ, 'en')).toBe('Available 07:00–11:30');
  });
});

const daypart = (over: Partial<GuestDaypart>): GuestDaypart => ({
  id: 'd', venue_id: 'v', name: 'Lunch', name_bs: null, name_ar: null, days_of_week: null, starts_at: '11:30', ends_at: '16:00',
  priority: 0, is_active: true, item_ids: [], on_now: false, current_ends_at: null, next_starts_at: null, ...over,
});
const item = (over: Partial<ItemTimeState>): ItemTimeState => ({
  menu_item_id: 'i', orderable: true, reason: null, until: null, available_from: null, remaining: null, low_stock: false, on_daily_menu: false, ...over,
});
const state = (over: Partial<MenuTimeState>): MenuTimeState => ({
  venue_id: 'v', now: iso('09:00'), business_day: '2026-12-04', time_zone: TZ, dayparts_enabled: true, stock_enabled: true,
  dayparts: [], items: [], daily_menu: null, ...over,
});

describe('nextRefreshDelay: when to read the state again', () => {
  it('every minute when nothing changes on its own, and with no state yet', () => {
    expect(nextRefreshDelay(null, at('09:00'))).toBe(60_000);
    expect(nextRefreshDelay(state({}), at('09:00'))).toBe(60_000);
  });

  it('just after the next daypart start or end, a "from" or a "sold out until", when that is sooner', () => {
    const now = at('11:29');
    expect(nextRefreshDelay(state({ dayparts: [daypart({ next_starts_at: iso('11:30') })] }), now)).toBe(60_000); // 60.5 s away: the minute comes first
    expect(nextRefreshDelay(state({ dayparts: [daypart({ next_starts_at: iso('11:30') })] }), new Date(now.getTime() + 30_000))).toBe(30_500);
    expect(nextRefreshDelay(state({ dayparts: [daypart({ on_now: true, current_ends_at: iso('11:29') })] }), now)).toBe(60_000);
    const soon = new Date(at('11:30').getTime() - 10_000);
    expect(nextRefreshDelay(state({ items: [item({ available_from: iso('11:30') })] }), soon)).toBe(10_500);
    expect(nextRefreshDelay(state({ items: [item({ until: iso('11:30') })] }), soon)).toBe(10_500);
  });

  it('ignores times already past and never polls faster than once a second', () => {
    const now = at('12:00');
    expect(nextRefreshDelay(state({ items: [item({ until: iso('11:00') })] }), now)).toBe(60_000);
    expect(nextRefreshDelay(state({ items: [item({ until: new Date(now.getTime() + 100).toISOString() })] }), now)).toBe(1_000);
  });
});

describe('words', () => {
  it('every string has English, Bosnian and Arabic, and fills its placeholders', () => {
    for (const entry of Object.values(MENU_TIME_STRINGS)) {
      for (const l of ['en', 'bs', 'ar'] as const) expect(entry[l].trim()).not.toBe('');
    }
    expect(mt('only_left', 'en', { n: 2 })).toBe('Only 2 left');
    expect(mt('only_left', 'bs', { n: 2 })).toBe('Još samo 2');
    expect(mt('only_left', 'ar', { n: 2 })).toBe('بقي 2 فقط');
    expect(Object.values(WEEKDAY_NAMES.bs)).toEqual(['Ponedjeljak', 'Utorak', 'Srijeda', 'Četvrtak', 'Petak', 'Subota', 'Nedjelja']);
  });

  it('the daily menu\'s title in the guest\'s language, else English, else "Daily menu"', () => {
    const menu = { title: 'Daily menu', title_bs: 'Dnevni meni', title_ar: 'قائمة اليوم' };
    expect(dailyMenuTitle(menu, 'bs')).toBe('Dnevni meni');
    expect(dailyMenuTitle(menu, 'ar')).toBe('قائمة اليوم');
    expect(dailyMenuTitle({ ...menu, title_bs: null }, 'bs')).toBe('Daily menu');
    expect(dailyMenuTitle({ title: ' ', title_bs: null }, 'bs')).toBe('Dnevni meni');
  });

  it('the daily menu\'s note in the guest\'s language, else the English one', () => {
    const menu = { note: 'Soup, main and dessert.', note_bs: 'Juha, glavno jelo i desert.', note_ar: null };
    expect(dailyMenuNote(menu, 'bs')).toBe('Juha, glavno jelo i desert.');
    expect(dailyMenuNote(menu, 'ar')).toBe('Soup, main and dessert.');
    expect(dailyMenuNote(menu, 'en')).toBe('Soup, main and dessert.');
    expect(dailyMenuNote({ note: null, note_bs: ' ' }, 'bs')).toBeNull();
    expect(dailyMenuNote({ note: 'x' }, 'bs')).toBe('x');
  });

  it('the clock is the server\'s time zone, else the pack\'s', () => {
    expect(menuTimeZone(state({ time_zone: 'Europe/Zagreb' }))).toBe('Europe/Zagreb');
    expect(menuTimeZone(null)).toBeTruthy();
  });
});
