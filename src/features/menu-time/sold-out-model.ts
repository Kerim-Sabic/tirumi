/**
 * Workstream D: the staff "Sold out / stock" sheet's rules. Pure: no React, no network.
 *
 * A dish's state is worked out in the order the server gives its reasons
 * (menu_time_item_state in 20261206000100_d_menu_time.sql), so the sheet says
 * what a guest is shown and what guest_place_order refuses:
 *
 *   1. sold out by stock   (closed by its count, or counted at 0)
 *   2. switched off        (86 "until I switch it back on")
 *   3. sold out until a time (end of service, end of day, tomorrow)
 *   4. outside its hours   (a daypart; "from 12:00")
 *   5. on
 *
 * Sold-out times are the server's: 'service' = the end of the dish's running
 * daypart, else the venue's, else the end of the business day (05:00 on the
 * restaurant's clock). The sheet names a time by matching it to the end of
 * today's or tomorrow's business day; anything else is "end of service".
 */
import { fromLabelData, localParts, zonedToUtc, type SoldOutUntil } from './model';

export type TimedUntil = 'service' | 'day' | 'tomorrow';

const MINUTE = 60_000;
const BUSINESS_DAY_END_MINUTES = 5 * 60;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const UNTIL_WORDS: Record<TimedUntil, string> = { service: 'end of service', day: 'end of day', tomorrow: 'tomorrow' };

export interface StockInput {
  /** Portions left; null = not counted. */
  remaining: number | null;
  /** Stock switched the dish off; only stock switches it back on. */
  closedByStock: boolean;
  lowThreshold: number | null;
}

/** One dish as the sheet knows it: menu_items + menu_item_stock. */
export interface DishInput {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string;
  /** Sort key: category, subcategory, dish. */
  order: [number, number, number];
  isAvailable: boolean;
  unavailableUntil: string | null;
  stock: StockInput | null;
}

/** The restaurant's clock: an instant, its time zone and the business day it falls in. */
export interface Clock {
  now: Date;
  timeZone: string;
  /** 'YYYY-MM-DD'. */
  businessDay: string;
}

/** What guest_get_menu_time() adds for a dish: its daypart hours, its daily menu, whether stock counts. */
export interface DishContext {
  /** Outside its daypart hours now; `from` is when it is orderable again (ISO), or null. Null = within hours. */
  hours: { from: string | null } | null;
  dailyMenu: boolean;
  /** The restaurant counts portions (feature stock_86). Without it no count is shown or changed. */
  stockOn: boolean;
}

export type DishKind = 'on' | 'hours' | 'until' | 'manual' | 'stock';

export interface DishStatus {
  kind: DishKind;
  /** Sold out until (ISO), when the server gave a time. */
  until: string | null;
  /** The name of that time, for kind 'until'. */
  untilWord: TimedUntil | null;
  /** Orderable again from (ISO), for kind 'hours'. */
  from: string | null;
  counted: boolean;
  remaining: number | null;
  low: boolean;
  dailyMenu: boolean;
}

/** A change a staff member makes: 86 or back on (through staff_set_item_availability), or a count step (staff_adjust_stock). */
export type DishChange = { type: 'until'; until: SoldOutUntil } | { type: 'stock'; delta: number };

/** The row staff_set_item_availability / staff_adjust_stock returns for a dish (menu_time_stock_json). */
export interface ServerStock {
  remaining: number | null;
  closed_by_stock: boolean;
  is_available: boolean;
  unavailable_until: string | null;
  low_threshold: number | null;
}

// ------------------------------------------------------------------ clock

const isTimed = (until: SoldOutUntil): until is TimedUntil => until === 'service' || until === 'day' || until === 'tomorrow';

/** 'YYYY-MM-DD' plus n days, calendar arithmetic (no time zone involved). */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The business day an instant falls in: the day starts at 05:00, so 03:00 still belongs to yesterday. */
export function businessDayOf(now: Date, timeZone: string): string {
  return localParts(new Date(now.getTime() - 5 * 60 * MINUTE), timeZone).date;
}

/** When business day `day` ends: 05:00 the next morning, on the restaurant's clock. */
export function endOfBusinessDay(day: string, timeZone: string): Date {
  const [y, m, d] = addDays(day, 1).split('-').map(Number);
  return zonedToUtc(y, m, d, BUSINESS_DAY_END_MINUTES, timeZone);
}

export function makeClock(now: Date, timeZone: string): Clock {
  return { now, timeZone, businessDay: businessDayOf(now, timeZone) };
}

/** Which named time a sold-out time is: the end of today's business day, of tomorrow's, or the end of service. */
export function untilWord(until: string, clock: Clock): TimedUntil {
  const at = Date.parse(until);
  if (Math.abs(at - endOfBusinessDay(clock.businessDay, clock.timeZone).getTime()) < MINUTE) return 'day';
  if (Math.abs(at - endOfBusinessDay(addDays(clock.businessDay, 1), clock.timeZone).getTime()) < MINUTE) return 'tomorrow';
  return 'service';
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 'HH:MM' of an instant on the restaurant's clock. */
export function clockTime(iso: string, timeZone: string): string {
  const l = localParts(new Date(iso), timeZone);
  return `${pad(l.hour)}:${pad(l.minute)}`;
}

/** "from 12:00", "tomorrow from 07:00" or "Mon from 07:00". */
export function fromText(from: string, clock: Clock): string {
  const f = fromLabelData(from, clock.now, clock.timeZone);
  const when = f.daysAway === 0 ? '' : f.daysAway === 1 ? 'tomorrow ' : `${WEEKDAYS[f.weekday - 1]} `;
  return `${when}from ${f.time}`;
}

// ----------------------------------------------------------------- status

/** The state of one dish, as the server would give it at `clock`. */
export function deriveStatus(dish: DishInput, clock: Clock, ctx: DishContext): DishStatus {
  const stock = dish.stock;
  const remaining = ctx.stockOn && stock ? stock.remaining : null;
  const counted = remaining !== null;
  const low = remaining !== null && stock?.lowThreshold != null && remaining <= stock.lowThreshold;
  const base = { counted, remaining, low, dailyMenu: ctx.dailyMenu, until: null, untilWord: null, from: null };

  if (!dish.isAvailable) {
    return stock?.closedByStock ? { ...base, kind: 'stock' } : { ...base, kind: 'manual' };
  }
  if (remaining !== null && remaining <= 0) return { ...base, kind: 'stock' };
  const untilMs = dish.unavailableUntil ? Date.parse(dish.unavailableUntil) : Number.NaN;
  if (untilMs > clock.now.getTime()) {
    const until = dish.unavailableUntil as string;
    return { ...base, kind: 'until', until, untilWord: untilWord(until, clock) };
  }
  if (ctx.hours) return { ...base, kind: 'hours', from: ctx.hours.from };
  return { ...base, kind: 'on' };
}

/** A line of words for the row, and its colour (the staff tones: ready green, preparing amber, late red). */
export interface StatusLine { text: string; tone: 'ready' | 'preparing' | 'late' }

export function describeStatus(status: DishStatus, clock: Clock): StatusLine {
  switch (status.kind) {
    case 'on':
      if (!status.counted) return { text: 'On', tone: 'ready' };
      return { text: `On · ${status.remaining} left${status.low ? ' · running low' : ''}`, tone: 'ready' };
    case 'hours':
      return { text: status.from ? `Outside its hours · ${fromText(status.from, clock)}` : 'Outside its hours', tone: 'preparing' };
    case 'until': {
      const word = UNTIL_WORDS[status.untilWord ?? 'service'];
      const time = status.until ? ` (${clockTime(status.until, clock.timeZone)})` : '';
      return { text: `Sold out until ${word}${time}`, tone: 'late' };
    }
    case 'manual':
      return { text: 'Sold out until I switch it back on', tone: 'late' };
    case 'stock':
      return { text: status.counted ? `Sold out by stock · ${status.remaining} left` : 'Sold out by stock', tone: 'late' };
  }
}

/** Which controls a row offers for a status. */
export interface RowActions {
  /** − / + and the count (counted dishes only). */
  stepper: boolean;
  /** "86": choose how long it is sold out. Not for a dish sold out by its count, which comes back by adding stock. */
  eightySix: boolean;
  /** "Back on". */
  backOn: boolean;
}

export function rowActions(status: DishStatus): RowActions {
  return {
    stepper: status.counted,
    eightySix: status.kind !== 'stock',
    backOn: status.kind === 'until' || status.kind === 'manual' || (status.kind === 'stock' && !status.counted),
  };
}

/** The count after one step; never below 0. A step down from 0 is not offered (canStep). */
export const nextRemaining = (remaining: number, delta: number): number => Math.max(0, remaining + delta);
export const canStep = (remaining: number | null, delta: number): boolean => remaining !== null && (delta > 0 || remaining > 0);

// ------------------------------------------------------- optimistic changes

/**
 * The dish as it will be once `change` is saved, as far as the sheet knows.
 * A timed 86 has no time until the server answers, so `pendingUntil` stands in
 * for it (only used to pick the status; the word is set by projectDish).
 */
export function applyChange(dish: DishInput, change: DishChange, pendingUntil: string): DishInput {
  const stock = dish.stock;
  if (change.type === 'stock') {
    if (!stock || stock.remaining === null) return dish;
    const remaining = nextRemaining(stock.remaining, change.delta);
    let isAvailable = dish.isAvailable;
    let closedByStock = stock.closedByStock;
    // The server reopens a dish that stock closed when it has portions again,
    // and closes it again when the count reaches 0.
    if (remaining > 0 && closedByStock) {
      isAvailable = true;
      closedByStock = false;
    } else if (remaining <= 0 && isAvailable) {
      isAvailable = false;
      closedByStock = true;
    }
    return { ...dish, isAvailable, stock: { ...stock, remaining, closedByStock } };
  }
  const clearedStock = stock ? { ...stock, closedByStock: false } : null;
  if (change.until === 'on') {
    // Back on clears the count when it stood at 0 (the server stops counting it).
    const onStock = clearedStock && clearedStock.remaining !== null && clearedStock.remaining <= 0
      ? { ...clearedStock, remaining: null }
      : clearedStock;
    return { ...dish, isAvailable: true, unavailableUntil: null, stock: onStock };
  }
  if (change.until === 'manual') return { ...dish, isAvailable: false, unavailableUntil: null, stock: clearedStock };
  return { ...dish, isAvailable: true, unavailableUntil: pendingUntil, stock: clearedStock };
}

/** The status the row shows while `pending` changes (in the order they were made) are on their way. */
export function projectDish(dish: DishInput, pending: readonly DishChange[], clock: Clock, ctx: DishContext): DishStatus {
  const placeholder = new Date(clock.now.getTime() + 60 * MINUTE).toISOString();
  let current = dish;
  let word: TimedUntil | null = null;
  for (const change of pending) {
    current = applyChange(current, change, placeholder);
    if (change.type === 'until') word = isTimed(change.until) ? change.until : null;
  }
  const status = deriveStatus(current, clock, ctx);
  return word && status.kind === 'until' ? { ...status, until: null, untilWord: word } : status;
}

/** The dish with the server's answer in place of the sheet's guess. */
export function settleDish(dish: DishInput, change: DishChange, server: { until: string | null } | ServerStock, now: Date): DishInput {
  if ('is_available' in server) {
    return {
      ...dish,
      isAvailable: server.is_available,
      unavailableUntil: server.unavailable_until,
      stock: { remaining: server.remaining, closedByStock: server.closed_by_stock, lowThreshold: server.low_threshold },
    };
  }
  const placeholder = new Date(now.getTime() + 60 * MINUTE).toISOString();
  return applyChange(dish, change, server.until ?? placeholder);
}

// ----------------------------------------------------------------- groups

export interface DishGroup<T extends DishInput = DishInput> {
  categoryId: string;
  categoryName: string;
  dishes: T[];
}

const compareOrder = (a: DishInput['order'], b: DishInput['order']): number =>
  a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** Dishes by category, in the menu's order (the category, then the dish). */
export function groupDishes<T extends DishInput>(dishes: readonly T[]): DishGroup<T>[] {
  const sorted = [...dishes].sort((a, b) => compareOrder(a.order, b.order) || a.name.localeCompare(b.name));
  const groups = new Map<string, DishGroup<T>>();
  for (const dish of sorted) {
    let group = groups.get(dish.categoryId);
    if (!group) {
      group = { categoryId: dish.categoryId, categoryName: dish.categoryName, dishes: [] };
      groups.set(dish.categoryId, group);
    }
    group.dishes.push(dish);
  }
  return [...groups.values()];
}

/** Every word of the search must appear in the dish's name or its category (case-insensitive). */
export function matchesQuery(dish: Pick<DishInput, 'name' | 'categoryName'>, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${dish.name} ${dish.categoryName}`.toLowerCase();
  return words.every((w) => haystack.includes(w));
}

export function filterDishes<T extends DishInput>(dishes: readonly T[], query: string): DishGroup<T>[] {
  return groupDishes(dishes.filter((d) => matchesQuery(d, query)));
}

// ----------------------------------------------------------------- errors

/** A dropped connection or a timeout: the change may or may not have reached the server, so trying again (same key) is safe. */
export function isRetryableError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  const message = typeof error === 'object' && error !== null && 'message' in error
    ? String((error as { message: unknown }).message)
    : String(error);
  return /failed to fetch|networkerror|network|load failed|timed? ?out|idempotency_in_progress/i.test(message);
}

/** The words a staff member reads when a change is not saved. */
export function errorText(error: unknown): string {
  if (isRetryableError(error)) return 'No connection: not confirmed yet. Trying again is safe.';
  const message = typeof error === 'object' && error !== null && 'message' in error
    ? String((error as { message: unknown }).message)
    : String(error);
  return `Not saved: ${message}`;
}
