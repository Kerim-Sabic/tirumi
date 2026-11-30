/**
 * Workstream D's admin screens: the pure rules behind them (labels in words,
 * validation messages, the dish picker's search, the daily menu's draft, the
 * stock line's state). No React, no network: unit-tested in
 * admin-model.test.ts. The shapes and the clock come from model.ts.
 */
import { newIdempotencyKey } from '@/contracts/idempotency';
import { stripCurrencyLabel } from '@/lib/price-input';
import {
  WEEKDAYS, daypartCurrentEnd, daypartShape, fromLabelData, localParts, validateDaypartForm, zonedToUtc,
  type Daypart, type DailyMenuInput, type DaypartForm, type DaypartFormField, type ResetPolicy, type Weekday,
} from './model';
import { PRICE_CEILING_MINOR, priceCeilingText } from '@/lib/price-ceiling';

// ------------------------------------------------------------- days, hours

export const WEEKDAY_SHORT: Record<Weekday, string> = { 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat', 7: 'Sun' };
export const WEEKDAY_LONG: Record<Weekday, string> = {
  1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday',
};

/** The days as a person says them: "Every day", "Mon–Fri", "Sat, Sun", "No day". */
export function daysLabel(days: readonly Weekday[] | null | undefined): string {
  if (days === null || days === undefined) return 'Every day';
  const set = [...new Set(days)].filter((d) => WEEKDAYS.includes(d)).sort((a, b) => a - b);
  if (set.length === 0) return 'No day';
  if (set.length === 7) return 'Every day';
  const runs: Weekday[][] = [];
  for (const d of set) {
    const run = runs[runs.length - 1];
    if (run && run[run.length - 1] === d - 1) run.push(d);
    else runs.push([d]);
  }
  return runs.map((r) => (r.length >= 3 ? `${WEEKDAY_SHORT[r[0]]}–${WEEKDAY_SHORT[r[r.length - 1]]}` : r.map((d) => WEEKDAY_SHORT[d]).join(', '))).join(', ');
}

/** The hours as a person says them: "07:00–11:30", "22:00–02:00 (next day)", "All day". */
export function hoursLabel(dp: Pick<Daypart, 'starts_at' | 'ends_at'>): string {
  const shape = daypartShape(dp);
  if (shape === 'invalid') return '';
  if (shape === 'all_day') return 'All day';
  const range = `${dp.starts_at.slice(0, 5)}–${dp.ends_at.slice(0, 5)}`;
  return shape === 'overnight' ? `${range} (next day)` : range;
}

/** The hint under the hours: what these two times mean, crossing midnight included. */
export function hoursHint(dp: Pick<Daypart, 'starts_at' | 'ends_at'>): string {
  const shape = daypartShape(dp);
  const s = dp.starts_at.slice(0, 5);
  const e = dp.ends_at.slice(0, 5);
  switch (shape) {
    case 'same_day':
      return `From ${s} until ${e} the same day. At ${e} its dishes stop.`;
    case 'overnight':
      return `From ${s} until ${e} the next morning: it crosses midnight. The night counts as the day it started, so Friday ${s}–${e} still runs early on Saturday.`;
    case 'all_day':
      return 'The same start and end time: it runs the whole day, on the days you chose.';
    default:
      return 'An end earlier than the start crosses midnight (22:00 to 02:00 runs into the next morning).';
  }
}

// ---------------------------------------------------------- daypart form

/** The editor's state; `days` as chosen (all seven is sent as "every day"). */
export interface DaypartDraft {
  id?: string;
  name: string;
  name_bs: string;
  name_ar: string;
  days: Weekday[];
  starts_at: string;
  ends_at: string;
  priority: string;
  is_active: boolean;
  item_ids: string[];
}

export const emptyDaypartDraft = (): DaypartDraft => ({
  name: '', name_bs: '', name_ar: '', days: [...WEEKDAYS], starts_at: '', ends_at: '', priority: '0', is_active: true, item_ids: [],
});

export const draftFromDaypart = (dp: Daypart): DaypartDraft => ({
  id: dp.id,
  name: dp.name,
  name_bs: dp.name_bs ?? '',
  name_ar: dp.name_ar ?? '',
  days: dp.days_of_week === null ? [...WEEKDAYS] : [...dp.days_of_week].sort((a, b) => a - b),
  starts_at: dp.starts_at.slice(0, 5),
  ends_at: dp.ends_at.slice(0, 5),
  priority: String(dp.priority ?? 0),
  is_active: dp.is_active,
  item_ids: [...dp.item_ids].sort(),
});

const PRIORITY = /^-?\d{1,4}$/;

/** The form admin_save_daypart takes; every day chosen is null ("every day"). */
export function draftToForm(d: DaypartDraft): DaypartForm {
  const days = [...new Set(d.days)].sort((a, b) => a - b);
  return {
    ...(d.id ? { id: d.id } : {}),
    name: d.name,
    name_bs: d.name_bs,
    name_ar: d.name_ar,
    days_of_week: days.length === 7 ? null : days,
    starts_at: d.starts_at,
    ends_at: d.ends_at,
    priority: PRIORITY.test(d.priority.trim()) ? Number(d.priority.trim()) : 0,
    is_active: d.is_active,
    item_ids: d.item_ids,
  };
}

export type DaypartDraftField = DaypartFormField | 'priority';

/** Every problem of the draft, one message per field, in plain words. Empty = can be saved. */
export function daypartDraftErrors(d: DaypartDraft): Partial<Record<DaypartDraftField, string>> {
  const out: Partial<Record<DaypartDraftField, string>> = {};
  for (const e of validateDaypartForm(draftToForm(d))) {
    if (out[e.field]) continue;
    if (e.field === 'name') out.name = e.problem === 'required' ? 'Give it a name in English, for example Lunch.' : 'Keep the name to 60 characters.';
    else if (e.field === 'name_bs' || e.field === 'name_ar') out[e.field] = 'Keep the name to 60 characters.';
    else if (e.field === 'starts_at') out.starts_at = d.starts_at ? 'Write the start as a time like 07:00.' : 'Choose when it starts.';
    else if (e.field === 'ends_at') out.ends_at = d.ends_at ? 'Write the end as a time like 16:00.' : 'Choose when it ends.';
    else if (e.field === 'days_of_week') out.days_of_week = 'Choose days from Monday to Sunday.';
    else if (e.field === 'item_ids') out.item_ids = 'A dish is on the list twice.';
  }
  if (!PRIORITY.test(d.priority.trim())) out.priority = 'Use a whole number, for example 0, 1 or 2.';
  return out;
}

/** The order the editor reports and focuses problems in: top to bottom. */
export const DAYPART_FIELD_ORDER: readonly DaypartDraftField[] = ['name', 'name_bs', 'name_ar', 'days_of_week', 'starts_at', 'ends_at', 'priority', 'item_ids'];

/** Whether two drafts would save the same daypart. */
export const sameDaypart = (a: DaypartDraft, b: DaypartDraft): boolean =>
  stableJson(draftToForm(a)) === stableJson(draftToForm(b));

// ------------------------------------------------------------ "on now"

/** Whether the daypart runs at `at` (an inactive one never does). */
export const daypartOnNow = (dp: Pick<Daypart, 'days_of_week' | 'starts_at' | 'ends_at' | 'is_active'>, at: Date, timeZone: string): boolean =>
  dp.is_active && daypartCurrentEnd(dp, at, timeZone) !== null;

/** "starts at 16:00", "starts tomorrow at 07:00", "starts Mon at 07:00". */
export function startsLabel(at: Date | string, now: Date, timeZone: string): string {
  const { time, daysAway, weekday } = fromLabelData(at, now, timeZone);
  if (daysAway <= 0) return `starts at ${time}`;
  if (daysAway === 1) return `starts tomorrow at ${time}`;
  return `starts ${WEEKDAY_SHORT[weekday]} at ${time}`;
}

/** Dishes that are on no active daypart: always on. */
export function alwaysOnCount(dishIds: readonly string[], dayparts: readonly Pick<Daypart, 'is_active' | 'item_ids'>[]): number {
  const limited = new Set(dayparts.filter((d) => d.is_active).flatMap((d) => d.item_ids));
  return dishIds.filter((id) => !limited.has(id)).length;
}

// ----------------------------------------------------------- dish picker

export interface PickerDish {
  id: string;
  name: string;
  name_bs: string | null;
  name_ar: string | null;
  price: number;
  is_available: boolean;
  unavailable_until: string | null;
  category: string;
  section: string;
  categoryOrder: number;
  sectionOrder: number;
  order: number;
}

export interface DishGroup { category: string; dishes: PickerDish[] }

/** Lower case, no accents: "Ćevapi" is found by "cevapi". */
export const fold = (s: string | null | undefined): string =>
  (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();

const wordsOf = (text: string) => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Every typed word starts some word here ("cola" finds Coca-Cola, not Chocolate). */
const startsWords = (typed: string[], words: string[]) => typed.every((t) => words.some((w) => w.startsWith(t)));

/**
 * The dishes matching `query`, grouped by category in menu order. Every typed
 * word must start a word of the dish's names, its section or its category;
 * inside a category, dishes found by their own name come first.
 */
export function groupDishes(dishes: readonly PickerDish[], query = '', only?: ReadonlySet<string>): DishGroup[] {
  const typed = wordsOf(query);
  const scored = dishes.flatMap((d) => {
    if (only && !only.has(d.id)) return [];
    if (!typed.length) return [{ d, score: 0 }];
    const names = wordsOf(`${d.name} ${d.name_bs ?? ''} ${d.name_ar ?? ''}`);
    if (startsWords(typed, names)) return [{ d, score: 2 }];
    return startsWords(typed, [...names, ...wordsOf(`${d.section} ${d.category}`)]) ? [{ d, score: 1 }] : [];
  });
  scored.sort((a, b) => a.d.categoryOrder - b.d.categoryOrder || b.score - a.score || a.d.sectionOrder - b.d.sectionOrder
    || a.d.order - b.d.order || a.d.name.localeCompare(b.d.name));
  const groups: DishGroup[] = [];
  for (const { d } of scored) {
    const last = groups[groups.length - 1];
    if (last && last.category === d.category) last.dishes.push(d);
    else groups.push({ category: d.category, dishes: [d] });
  }
  return groups;
}

/** "Burger Combo, Casa Burger and 3 more". */
export function namesList(names: readonly string[], max = 3): string {
  if (names.length <= max) return names.length === 2 ? names.join(' and ') : names.join(', ');
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

// ------------------------------------------------------------ daily menu

export interface DailyMenuDraft {
  day: string;
  title: string;
  title_bs: string;
  title_ar: string;
  note: string;
  note_bs: string;
  note_ar: string;
  /** The dishes in order, each with its price for today (null = its menu price). */
  entries: DailyDraftEntry[];
}

export interface DailyDraftEntry {
  menu_item_id: string;
  /** The price for the day in minor units; null = the dish's menu price. The last valid value typed. */
  price_override_minor: number | null;
  /** What is in the "Price today" field while it is being typed; absent = price_override_minor as written by dayPriceText. */
  price_text?: string;
}

interface DailyMenuLike {
  day: string;
  title: string;
  title_bs: string | null;
  title_ar: string | null;
  note: string | null;
  note_bs?: string | null;
  note_ar?: string | null;
  entries: { menu_item_id: string; sort_order: number; price_override_minor?: number | null }[];
}

export const DEFAULT_DAILY_TITLE = { title: 'Daily menu', title_bs: 'Dnevni meni', title_ar: 'قائمة اليوم' } as const;

export function dailyDraftFrom(menu: DailyMenuLike | null | undefined, day: string): DailyMenuDraft {
  if (!menu) return { day, ...DEFAULT_DAILY_TITLE, note: '', note_bs: '', note_ar: '', entries: [] };
  return {
    day: menu.day,
    title: menu.title,
    title_bs: menu.title_bs ?? '',
    title_ar: menu.title_ar ?? '',
    note: menu.note ?? '',
    note_bs: menu.note_bs ?? '',
    note_ar: menu.note_ar ?? '',
    entries: [...menu.entries].sort((a, b) => a.sort_order - b.sort_order)
      .map((e) => ({ menu_item_id: e.menu_item_id, price_override_minor: e.price_override_minor ?? null })),
  };
}

/** What admin_save_daily_menu / admin_publish_daily_menu take: every field, the dishes numbered in order. */
export function dailyDraftToInput(d: DailyMenuDraft, published?: boolean): DailyMenuInput {
  return {
    day: d.day,
    title: d.title.trim(),
    title_bs: d.title_bs.trim() || null,
    title_ar: d.title_ar.trim() || null,
    note: d.note.trim() || null,
    note_bs: d.note_bs.trim() || null,
    note_ar: d.note_ar.trim() || null,
    ...(published === undefined ? {} : { published }),
    entries: d.entries.map((e, i) => ({
      menu_item_id: e.menu_item_id, sort_order: i + 1,
      ...(e.price_override_minor === null ? {} : { price_override_minor: e.price_override_minor }),
    })),
  };
}

export type DailyMenuField = 'title' | 'title_bs' | 'title_ar' | 'note' | 'note_bs' | 'note_ar' | 'entries' | 'day';

/** What stops the draft being saved (or, with `publishing`, published), in plain words. */
export function dailyDraftErrors(d: DailyMenuDraft, publishing = false): Partial<Record<DailyMenuField, string>> {
  const out: Partial<Record<DailyMenuField, string>> = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.day)) out.day = 'Choose a day.';
  if (!d.title.trim()) out.title = 'Give it a title in English, for example Daily menu.';
  else if (d.title.trim().length > 80) out.title = 'Keep the title to 80 characters.';
  if (d.title_bs.trim().length > 80) out.title_bs = 'Keep the title to 80 characters.';
  if (d.title_ar.trim().length > 80) out.title_ar = 'Keep the title to 80 characters.';
  if (d.note.trim().length > 500) out.note = `Keep the note to 500 characters (it has ${d.note.trim().length}).`;
  if (d.note_bs.trim().length > 500) out.note_bs = `Keep the note to 500 characters (it has ${d.note_bs.trim().length}).`;
  if (d.note_ar.trim().length > 500) out.note_ar = `Keep the note to 500 characters (it has ${d.note_ar.trim().length}).`;
  if (publishing && d.entries.length === 0) out.entries = 'Add at least one dish before you publish.';
  return out;
}

/** Moves the entry at `index` by `delta` places (−1 up, +1 down); out of range leaves the list as it is. */
export function moveEntry<T>(list: readonly T[], index: number, delta: number): T[] {
  const to = index + delta;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return [...list];
  const next = [...list];
  const [it] = next.splice(index, 1);
  next.splice(to, 0, it);
  return next;
}

/** Adds the dish at the end, or takes it off when it is on. */
export function toggleEntry(entries: DailyMenuDraft['entries'], id: string): DailyMenuDraft['entries'] {
  return entries.some((e) => e.menu_item_id === id)
    ? entries.filter((e) => e.menu_item_id !== id)
    : [...entries, { menu_item_id: id, price_override_minor: null }];
}

/** Same content: what would be saved, and the same price fields that cannot be read as a price. */
export const sameDailyDraft = (a: DailyMenuDraft, b: DailyMenuDraft): boolean =>
  stableJson({ input: dailyDraftToInput(a), bad: dailyPriceErrors(a) }) === stableJson({ input: dailyDraftToInput(b), bad: dailyPriceErrors(b) });

// ------------------------------------------------- the price for the day

/**
 * The highest price for the day the editor takes, in minor units: 1000 in the currency, the same
 * ceiling the menu's own price fields have (src/lib/price-input.ts): one slipped zero turns 18 into
 * 180, two into 1800. The database's own limit is far higher (20261217000100_daily_menu_price.sql).
 */
export const DAY_PRICE_MAX_MINOR = PRICE_CEILING_MINOR;

export type DayPriceParse = { ok: true; minor: number | null } | { ok: false; problem: 'format' | 'negative' | 'too_high' };

/**
 * A "Price today" as a manager types it: "9", "9.5", "9,50", "9.50 KM". Empty = the menu price
 * (null). 0 is a price (a dish given away today); below zero, more than two decimals, or over
 * DAY_PRICE_MAX_MINOR is not. Exact in minor units (no floating point).
 */
export function parseDayPrice(raw: string): DayPriceParse {
  const cleaned = stripCurrencyLabel(raw).trim().replace(/\s+/g, '').replace(',', '.');
  if (cleaned === '') return { ok: true, minor: null };
  if (/^[-−]/.test(cleaned)) return { ok: false, problem: 'negative' };
  const m = /^(\d+)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!m) return { ok: false, problem: 'format' };
  const minor = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(minor) || minor > DAY_PRICE_MAX_MINOR) return { ok: false, problem: 'too_high' };
  return { ok: true, minor };
}

/** The field's text for a stored price for the day: "9.50", or '' for none. */
export const dayPriceText = (minor: number | null | undefined): string =>
  minor === null || minor === undefined ? '' : `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;

/** What the "Price today" field of an entry shows. */
export const entryPriceText = (e: DailyDraftEntry): string => e.price_text ?? dayPriceText(e.price_override_minor);

/** Types into an entry's "Price today": the text is kept as typed; the price follows when it reads as one. */
export function setEntryPrice(entries: readonly DailyDraftEntry[], id: string, text: string): DailyDraftEntry[] {
  return entries.map((e) => {
    if (e.menu_item_id !== id) return e;
    const parsed = parseDayPrice(text);
    return { ...e, price_text: text, price_override_minor: parsed.ok ? parsed.minor : e.price_override_minor };
  });
}

/** What is wrong with a "Price today", in plain words; null when it reads as a price (or is empty). */
export function dayPriceError(text: string, currency: string): string | null {
  const parsed = parseDayPrice(text);
  // `in`, not `.ok`: this project's compiler settings do not narrow a union on a boolean field.
  if (!('problem' in parsed)) return null;
  if (parsed.problem === 'negative') return 'A price cannot be below zero.';
  if (parsed.problem === 'too_high') return `Over ${priceCeilingText(DAY_PRICE_MAX_MINOR / 100)} ${currency}: check for a slipped zero.`;
  return 'Use a number like 9,50 or 9.50, or leave it empty for the menu price.';
}

/** The entries whose "Price today" cannot be saved, by dish id, with what is wrong. */
export function dailyPriceErrors(d: DailyMenuDraft, currency = 'KM'): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of d.entries) {
    if (e.price_text === undefined) continue;
    const error = dayPriceError(e.price_text, currency);
    if (error) out[e.menu_item_id] = error;
  }
  return out;
}

/**
 * The line under "Menu price 12.00 KM", beside "Price today": how today's price compares with it
 * (both minor units), with the currency written by `money` ("2.50 KM").
 */
export function dayPriceNote(minor: number | null, regularMinor: number, money: (minor: number) => string): string {
  if (minor === null) return 'Empty: the menu price.';
  if (minor === regularMinor) return 'The same as the menu price.';
  if (minor > regularMinor) return `${money(minor - regularMinor)} more today.`;
  return `${money(regularMinor - minor)} less today.`;
}

/** 'YYYY-MM-DD' plus `n` days, on the calendar. */
export function shiftDay(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** "Today", "Tomorrow", "Yesterday", else "Wed 9 Dec". */
export function dayLabel(day: string, today: string): string {
  if (day === today) return 'Today';
  if (day === shiftDay(today, 1)) return 'Tomorrow';
  if (day === shiftDay(today, -1)) return 'Yesterday';
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

// ----------------------------------------------------------------- stock

export const RESET_POLICY_TEXT: Record<ResetPolicy, { label: string; hint: string }> = {
  none: { label: 'Never', hint: 'The count only changes when you change it or a guest orders.' },
  daily: { label: 'Every day', hint: 'Back to the number below at the start of each day (05:00).' },
  service: { label: 'Every service', hint: 'Back to the number below each day and at the start of each menu time (breakfast, lunch, dinner).' },
};

export interface StockLine {
  remaining: number | null;
  low_threshold: number | null;
  closed_by_stock: boolean;
  is_available: boolean;
  unavailable_until: string | null;
}

export type StockTone = 'ok' | 'low' | 'out' | 'off' | 'uncounted';

/** "until 16:00", "until tomorrow 05:00", "until Wed 05:00". */
export function untilLabel(until: string | Date, now: Date, timeZone: string): string {
  const { time, daysAway, weekday } = fromLabelData(until, now, timeZone);
  if (daysAway <= 0) return `until ${time}`;
  if (daysAway === 1) return `until tomorrow ${time}`;
  return `until ${WEEKDAY_SHORT[weekday]} ${time}`;
}

/**
 * Where a dish stands, in words (never colour alone): sold out until a time,
 * switched off, none left, low, how many left, or not counted.
 */
export function stockStatus(s: StockLine, now: Date, timeZone: string): { tone: StockTone; text: string } {
  if (s.unavailable_until && new Date(s.unavailable_until).getTime() > now.getTime()) {
    return { tone: 'off', text: `Sold out ${untilLabel(s.unavailable_until, now, timeZone)}` };
  }
  if (!s.is_available && s.closed_by_stock) return { tone: 'out', text: 'Sold out: none left' };
  if (!s.is_available) return { tone: 'off', text: 'Sold out until switched back' };
  if (s.remaining === null) return { tone: 'uncounted', text: 'Not counted' };
  if (s.remaining <= 0) return { tone: 'out', text: 'None left' };
  if (s.low_threshold !== null && s.remaining <= s.low_threshold) return { tone: 'low', text: `Low: ${s.remaining} left` };
  return { tone: 'ok', text: `${s.remaining} left` };
}

/** Whether the dish is held off now (sold out until, switched off, or by its count). */
export const isHeldOff = (s: StockLine, now: Date): boolean =>
  !s.is_available || (!!s.unavailable_until && new Date(s.unavailable_until).getTime() > now.getTime());

export interface StockDraft { remaining: string; reset_to: string; reset_policy: ResetPolicy; low_threshold: string }

const COUNT = /^\d{1,5}$/;

/** The "set count" form's problems, in plain words. */
export function stockDraftErrors(d: StockDraft): Partial<Record<keyof StockDraft, string>> {
  const out: Partial<Record<keyof StockDraft, string>> = {};
  if (!COUNT.test(d.remaining.trim())) out.remaining = 'Write how many are left, as a whole number (0 or more).';
  if (d.reset_policy !== 'none' && !COUNT.test(d.reset_to.trim())) out.reset_to = 'Write the number it goes back to, for example 20.';
  else if (d.reset_policy === 'none' && d.reset_to.trim() && !COUNT.test(d.reset_to.trim())) out.reset_to = 'Use a whole number, or leave it empty.';
  if (d.low_threshold.trim() && !COUNT.test(d.low_threshold.trim())) out.low_threshold = 'Use a whole number, or leave it empty.';
  return out;
}

export function stockDraftToInput(d: StockDraft): { remaining: number; resetTo: number | null; resetPolicy: ResetPolicy; lowThreshold: number | null } {
  const n = (v: string) => (v.trim() ? Number(v.trim()) : null);
  return { remaining: Number(d.remaining.trim()), resetTo: n(d.reset_to), resetPolicy: d.reset_policy, lowThreshold: n(d.low_threshold) };
}

/**
 * "End of service" as the server reckons it (menu_item_service_end): the end
 * of the dish's own menu time that runs now (the latest), else of the
 * restaurant's that runs now (the earliest), else the end of the day (05:00).
 */
export function serviceEnd(itemId: string, dayparts: readonly Daypart[], at: Date, timeZone: string): Date {
  const active = dayparts.filter((d) => d.is_active);
  const ends = (list: Daypart[]) => list.map((d) => daypartCurrentEnd(d, at, timeZone)).filter((d): d is Date => d !== null).map((d) => d.getTime());
  const own = ends(active.filter((d) => d.item_ids.includes(itemId)));
  if (own.length) return new Date(Math.max(...own));
  const any = ends(active);
  if (any.length) return new Date(Math.min(...any));
  return businessDayEnd(at, timeZone);
}

/** The end of the business day `at` belongs to: 05:00 on the restaurant's clock. */
export function businessDayEnd(at: Date, timeZone: string, extraDays = 0): Date {
  const l = localParts(at, timeZone);
  const start = l.minutes < 5 * 60 ? 0 : 1;
  return zonedToUtc(l.year, l.month, l.day + start + extraDays, 5 * 60, timeZone);
}

// ------------------------------------------------------- idempotency key

/** JSON with object keys sorted, so equal requests compare equal. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]]))
    : v));
}

/**
 * One idempotency key per press (docs/architecture/phase1.md 2.9): the same
 * request sent again after a failure keeps its key, so a save that did reach
 * the server is not done twice; a changed request, or a press after a
 * success, gets a new one.
 */
export function createActionKey(make: () => string = newIdempotencyKey) {
  let last: { request: string; key: string } | null = null;
  return {
    keyFor(request: unknown): string {
      const r = stableJson(request);
      if (last && last.request === r) return last.key;
      last = { request: r, key: make() };
      return last.key;
    },
    /** The press went through: the next one is a new action. */
    done() { last = null; },
  };
}

/** The message of an error from the database, for a person. */
export function errorText(error: unknown): string {
  const message = (error as { message?: string } | null)?.message ?? String(error ?? '');
  if (/fetch|network|timeout/i.test(message)) return 'The connection dropped. Nothing was lost: try again.';
  if (message.includes('idempotency_conflict')) return 'This was already sent with different details. Close and open it again.';
  return message || 'Something went wrong.';
}
