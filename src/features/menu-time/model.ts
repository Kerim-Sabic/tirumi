/**
 * Workstream D: dayparts, the daily menu and stock-based 86ing. The shapes
 * the database returns (supabase/migrations/20261206000100_d_menu_time.sql)
 * and the pure rules the screens need, written to agree with the SQL:
 *
 *   - A daypart runs on its days_of_week (1 = Monday … 7 = Sunday; null =
 *     every day; [] = no day, its dishes only through a daily menu) from
 *     starts_at up to, not including, ends_at, on the restaurant's wall clock.
 *     ends_at <= starts_at crosses midnight and the night belongs to the day
 *     it started on; starts_at = ends_at is the whole day.
 *   - A dish on no active daypart is always on; on some, while any runs; and
 *     all of today (business day) when it is on the published daily menu.
 *   - The daily menu's price for the day (price_override_minor) is charged
 *     while the menu is published and it is its business day
 *     (supabase/migrations/20261217000100_daily_menu_price.sql): it replaces
 *     the dish's price, a sale included; options and surcharges go on top.
 *     Guests are shown price_minor (what they are charged) and
 *     regular_price_minor (the menu price, struck through when higher).
 *   - "Until end of service": the end of the dish's running daypart, else of
 *     the venue's, else the end of the business day (05:00). 'day' = end of
 *     the business day; 'tomorrow' = end of tomorrow's business day.
 *
 * No React, no network: unit-tested in model.test.ts.
 */

// ------------------------------------------------------------------ shapes

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/** A daypart as admin_save_daypart returns it and menu_dayparts holds it. */
export interface Daypart {
  id: string;
  venue_id: string;
  name: string;
  name_bs: string | null;
  name_ar: string | null;
  /** null = every day; [] = no day (dishes only through a daily menu). */
  days_of_week: Weekday[] | null;
  /** 'HH:MM' on the restaurant's clock. */
  starts_at: string;
  /** 'HH:MM'; earlier than or equal to starts_at = past midnight / all day. */
  ends_at: string;
  priority: number;
  is_active: boolean;
  item_ids: string[];
}

/** A daypart in guest_get_menu_time(): with where it stands now. */
export interface GuestDaypart extends Daypart {
  on_now: boolean;
  /** When the run going on now ends (ISO), null when off. */
  current_ends_at: string | null;
  /** The next start after now (ISO), within eight days; null when it has no day. */
  next_starts_at: string | null;
}

/** Why D holds a dish off: a person, the count, "sold out until", or its dayparts. */
export type AvailabilityReason = 'manual' | 'stock' | 'until' | 'daypart';

/** One dish in guest_get_menu_time().items (only dishes D affects are listed). */
export interface ItemTimeState {
  menu_item_id: string;
  orderable: boolean;
  reason: AvailabilityReason | null;
  /** Sold out until (ISO) when reason = 'until'. */
  until: string | null;
  /** Next time its dayparts make it orderable (ISO) when reason = 'daypart'. */
  available_from: string | null;
  /** Portions left: shown to guests only when low. */
  remaining: number | null;
  low_stock: boolean;
  on_daily_menu: boolean;
}

export interface DailyMenuEntry {
  menu_item_id: string;
  sort_order: number;
  name?: string;
  name_bs?: string;
  name_ar?: string;
  description?: string;
  description_bs?: string;
  description_ar?: string;
  image_url?: string;
  /** What a guest pays for the dish on this menu's day, minor units: its price for the day, else its price now. */
  price_minor: number;
  /** The menu price (no sale, no price for the day), minor units; absent from answers made before 20261217000100. */
  regular_price_minor?: number;
  /** The price for the day, minor units; absent when the dish has none. */
  day_price_minor?: number | null;
  /** Staff reads only: the price for the day as stored (null = the menu price). */
  price_override_minor?: number | null;
}

export interface DailyMenu {
  id: string;
  venue_id: string;
  /** 'YYYY-MM-DD', a business day. */
  day: string;
  title: string;
  title_bs: string | null;
  title_ar: string | null;
  note: string | null;
  note_bs: string | null;
  note_ar: string | null;
  published: boolean;
  published_at: string | null;
  currency: string;
  entries: DailyMenuEntry[];
}

/** guest_get_menu_time(): everything the guest menu needs from D. */
export interface MenuTimeState {
  venue_id: string;
  now: string;
  business_day: string;
  time_zone: string;
  dayparts_enabled: boolean;
  stock_enabled: boolean;
  dayparts: GuestDaypart[];
  items: ItemTimeState[];
  daily_menu: DailyMenu | null;
}

export type ResetPolicy = 'none' | 'daily' | 'service';
export const RESET_POLICIES: readonly ResetPolicy[] = ['none', 'daily', 'service'];

/** admin_set_stock / staff_adjust_stock result. */
export interface StockState {
  menu_item_id: string;
  /** null = not counted. */
  remaining: number | null;
  reset_to: number | null;
  reset_policy: ResetPolicy;
  low_threshold: number | null;
  /** Stock switched the dish off; only stock switches it back on. */
  closed_by_stock: boolean;
  is_available: boolean;
  unavailable_until: string | null;
  low_stock: boolean;
  orderable: boolean;
  updated_at: string | null;
}

/** staff_set_item_availability's _until. */
export type SoldOutUntil = 'service' | 'day' | 'tomorrow' | 'manual' | 'on';
export const SOLD_OUT_UNTIL: readonly SoldOutUntil[] = ['service', 'day', 'tomorrow', 'manual', 'on'];

export interface ItemAvailabilityResult {
  menu_item_id: string;
  available: boolean;
  until: string | null;
  reason: 'manual';
  orderable: boolean;
}

/** stock_restore() result (workstream E calls it; listed for completeness). */
export interface StockRestoreResult {
  order_item_id: string;
  restored: number;
  remaining: number | null;
  reopened: boolean;
  reason?: 'not_counted' | 'nothing_left_to_restore' | 'counted_again_since';
}

/** What an admin edits; admin_save_daypart's _daypart. */
export interface DaypartForm {
  id?: string;
  name: string;
  name_bs?: string | null;
  name_ar?: string | null;
  days_of_week: Weekday[] | null;
  starts_at: string;
  ends_at: string;
  priority?: number;
  is_active?: boolean;
  item_ids: string[];
}

/** admin_save_daily_menu's _menu. */
export interface DailyMenuInput {
  day?: string;
  title?: string;
  title_bs?: string | null;
  title_ar?: string | null;
  note?: string | null;
  note_bs?: string | null;
  note_ar?: string | null;
  published?: boolean;
  entries?: { menu_item_id: string; price_override_minor?: number | null; sort_order?: number }[];
}

/** Any RPC response may come back as a replay. */
export type Replayable<T> = T & { replayed?: boolean };

// ------------------------------------------------------------------ clock

const TIME = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

/** Minutes since midnight for 'HH:MM[:SS]', or null. */
export function parseTime(value: string | null | undefined): number | null {
  const m = value ? TIME.exec(value) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

/** The wall clock in `timeZone` at `at`. */
export function localParts(at: Date, timeZone: string) {
  const p = Object.fromEntries(formatter(timeZone).formatToParts(at).map((x) => [x.type, x.value]));
  const year = Number(p.year); const month = Number(p.month); const day = Number(p.day);
  const hour = Number(p.hour); const minute = Number(p.minute); const second = Number(p.second);
  const isoDow = (((new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7) + 1) as Weekday;
  return { year, month, day, hour, minute, second, isoDow, minutes: hour * 60 + minute, date: `${p.year}-${p.month}-${p.day}` };
}

/** The instant a wall-clock time in `timeZone` happens (DST-safe for the hours a menu uses). */
export function zonedToUtc(year: number, month: number, day: number, minutes: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, day, Math.floor(minutes / 60), minutes % 60);
  const offset = (ms: number) => {
    const l = localParts(new Date(ms), timeZone);
    return Date.UTC(l.year, l.month - 1, l.day, l.hour, l.minute, l.second) - ms;
  };
  const first = guess - offset(guess);
  const second = guess - offset(first);
  return new Date(second);
}

const addDays = (year: number, month: number, day: number, n: number) => {
  const d = new Date(Date.UTC(year, month - 1, day + n));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), isoDow: (((d.getUTCDay() + 6) % 7) + 1) as Weekday };
};

type DaypartTimes = Pick<Daypart, 'days_of_week' | 'starts_at' | 'ends_at'>;

/** Each run of a daypart on the local days from `back` days before to `ahead` days after `at`. */
export function daypartOccurrences(dp: DaypartTimes, at: Date, timeZone: string, back = 1, ahead = 0): { start: Date; end: Date }[] {
  const starts = parseTime(dp.starts_at);
  const ends = parseTime(dp.ends_at);
  if (starts === null || ends === null) return [];
  const today = localParts(at, timeZone);
  const out: { start: Date; end: Date }[] = [];
  for (let k = -back; k <= ahead; k += 1) {
    const d = addDays(today.year, today.month, today.day, k);
    if (dp.days_of_week && !dp.days_of_week.includes(d.isoDow)) continue;
    const start = zonedToUtc(d.year, d.month, d.day, starts, timeZone);
    const e = ends <= starts ? addDays(d.year, d.month, d.day, 1) : d;
    out.push({ start, end: zonedToUtc(e.year, e.month, e.day, ends, timeZone) });
  }
  return out;
}

/** Whether the daypart runs at `at`. */
export const isDaypartOn = (dp: DaypartTimes, at: Date, timeZone: string): boolean =>
  daypartOccurrences(dp, at, timeZone).some((o) => at >= o.start && at < o.end);

/** When the run going on at `at` ends, or null. */
export function daypartCurrentEnd(dp: DaypartTimes, at: Date, timeZone: string): Date | null {
  const ends = daypartOccurrences(dp, at, timeZone).filter((o) => at >= o.start && at < o.end).map((o) => o.end.getTime());
  return ends.length ? new Date(Math.max(...ends)) : null;
}

/** The next start after `at`, within eight days, or null (no day of the week). */
export function daypartNextStart(dp: DaypartTimes, at: Date, timeZone: string): Date | null {
  const next = daypartOccurrences(dp, at, timeZone, 0, 8).filter((o) => o.start > at).map((o) => o.start.getTime());
  return next.length ? new Date(Math.min(...next)) : null;
}

type DaypartLink = Pick<Daypart, 'days_of_week' | 'starts_at' | 'ends_at' | 'is_active' | 'item_ids'>;

/** The daypart rule for a dish (as menu_item_daypart_ok): no active daypart, one running, or on today's daily menu. */
export function itemDaypartOk(itemId: string, dayparts: readonly DaypartLink[], at: Date, timeZone: string, onDailyMenu = false): boolean {
  if (onDailyMenu) return true;
  const mine = dayparts.filter((d) => d.is_active && d.item_ids.includes(itemId));
  return mine.length === 0 || mine.some((d) => isDaypartOn(d, at, timeZone));
}

/** The next time a dish's dayparts make it orderable, or null (on now, not restricted, or never). */
export function itemNextStart(itemId: string, dayparts: readonly DaypartLink[], at: Date, timeZone: string, onDailyMenu = false): Date | null {
  if (itemDaypartOk(itemId, dayparts, at, timeZone, onDailyMenu)) return null;
  const starts = dayparts.filter((d) => d.is_active && d.item_ids.includes(itemId))
    .map((d) => daypartNextStart(d, at, timeZone)).filter((d): d is Date => d !== null).map((d) => d.getTime());
  return starts.length ? new Date(Math.min(...starts)) : null;
}

/**
 * What a "from 12:00" label needs: the local time, and how many days away
 * (0 today, 1 tomorrow, …) with the weekday, so a screen can say
 * "from 12:00", "tomorrow from 07:00" or "Monday from 07:00".
 */
export function fromLabelData(from: Date | string, now: Date, timeZone: string): { time: string; daysAway: number; weekday: Weekday } {
  const f = localParts(typeof from === 'string' ? new Date(from) : from, timeZone);
  const n = localParts(now, timeZone);
  const daysAway = Math.round((Date.UTC(f.year, f.month - 1, f.day) - Date.UTC(n.year, n.month - 1, n.day)) / 86_400_000);
  return { time: `${String(f.hour).padStart(2, '0')}:${String(f.minute).padStart(2, '0')}`, daysAway, weekday: f.isoDow };
}

// ------------------------------------------------------------------ stock

/** Low: counted, with a threshold, and at or under it (as the server's low_stock). */
export const isLowStock = (s: Pick<StockState, 'remaining' | 'low_threshold'> | null | undefined): boolean =>
  !!s && s.remaining !== null && s.remaining !== undefined && s.low_threshold !== null && s.low_threshold !== undefined
  && s.remaining <= s.low_threshold;

/** Sold out by its count. */
export const isStockOut = (s: Pick<StockState, 'remaining'> | null | undefined): boolean =>
  !!s && s.remaining !== null && s.remaining !== undefined && s.remaining <= 0;

/** The item states of guest_get_menu_time() by dish id. */
export const itemStateMap = (state: MenuTimeState | null | undefined): Map<string, ItemTimeState> =>
  new Map((state?.items ?? []).map((i) => [i.menu_item_id, i]));

// ------------------------------------------------------------- validation

export type DaypartFormField = 'name' | 'name_bs' | 'name_ar' | 'starts_at' | 'ends_at' | 'days_of_week' | 'item_ids';
export type DaypartFormProblem =
  | 'required' | 'too_long' | 'invalid_time' | 'invalid_day' | 'duplicate_day' | 'duplicate_item';
export interface DaypartFormError { field: DaypartFormField; problem: DaypartFormProblem }

/** Everything wrong with a daypart form, as the server would refuse it (and a little more). Empty = can be saved. */
export function validateDaypartForm(form: DaypartForm): DaypartFormError[] {
  const errors: DaypartFormError[] = [];
  const name = (form.name ?? '').trim();
  if (!name) errors.push({ field: 'name', problem: 'required' });
  else if (name.length > 60) errors.push({ field: 'name', problem: 'too_long' });
  if ((form.name_bs ?? '').length > 60) errors.push({ field: 'name_bs', problem: 'too_long' });
  if ((form.name_ar ?? '').length > 60) errors.push({ field: 'name_ar', problem: 'too_long' });
  if (parseTime(form.starts_at) === null) errors.push({ field: 'starts_at', problem: 'invalid_time' });
  if (parseTime(form.ends_at) === null) errors.push({ field: 'ends_at', problem: 'invalid_time' });
  if (form.days_of_week) {
    if (form.days_of_week.some((d) => !WEEKDAYS.includes(d))) errors.push({ field: 'days_of_week', problem: 'invalid_day' });
    else if (new Set(form.days_of_week).size !== form.days_of_week.length) errors.push({ field: 'days_of_week', problem: 'duplicate_day' });
  }
  if (new Set(form.item_ids).size !== form.item_ids.length) errors.push({ field: 'item_ids', problem: 'duplicate_item' });
  return errors;
}

/** Whether the daypart crosses midnight (22:00-02:00) or runs all day (equal times). */
export function daypartShape(dp: Pick<Daypart, 'starts_at' | 'ends_at'>): 'same_day' | 'overnight' | 'all_day' | 'invalid' {
  const s = parseTime(dp.starts_at);
  const e = parseTime(dp.ends_at);
  if (s === null || e === null) return 'invalid';
  if (s === e) return 'all_day';
  return e < s ? 'overnight' : 'same_day';
}

/** The form as admin_save_daypart takes it: trimmed, days sorted, times 'HH:MM'. */
export function toDaypartPayload(form: DaypartForm): DaypartForm {
  const hhmm = (v: string) => (parseTime(v) === null ? v : v.slice(0, 5));
  return {
    ...(form.id ? { id: form.id } : {}),
    name: form.name.trim(),
    name_bs: form.name_bs?.trim() || null,
    name_ar: form.name_ar?.trim() || null,
    days_of_week: form.days_of_week ? [...new Set(form.days_of_week)].sort((a, b) => a - b) : null,
    starts_at: hhmm(form.starts_at),
    ends_at: hhmm(form.ends_at),
    priority: form.priority ?? 0,
    is_active: form.is_active ?? true,
    item_ids: [...new Set(form.item_ids)],
  };
}
