/**
 * Take-away and pickup: the shapes the pickup RPCs return
 * (supabase/migrations/20261223000100_pickup.sql) and the pure helpers the
 * screens share. No React, no client.
 */
import type { CartItem } from '@/lib/cart-store';
import { orderModifiersField } from '@/features/modifiers/model';

export type PickupStatus = 'received' | 'preparing' | 'ready' | 'collected' | 'cancelled';

/** guest_get_pickup(): what the take-away screen needs. Slots carry no counts. */
export interface PickupSlot { start: string; end: string; available: boolean; full: boolean }
/** One coming day with slots (guest_get_pickup `days`): `date` is the restaurant's calendar date, "2026-12-05". */
export interface PickupDay { date: string; slots: PickupSlot[] }
export interface PickupState {
  enabled: boolean;
  venue_id?: string;
  venue_name?: string;
  now?: string;
  time_zone?: string;
  paused_until?: string | null;
  slot_minutes?: number;
  lead_minutes?: number;
  require_phone?: boolean;
  asap?: { available: boolean; ready_by: string };
  slots?: PickupSlot[];
  /** Order ahead: how many days after today may be picked (0 = today only), today's date, and the coming days that have slots. */
  max_days_ahead?: number;
  today?: string;
  days?: PickupDay[];
  currency?: string;
  ordering_enabled?: boolean;
}

export interface PickupLine {
  name: string; name_bs: string | null; name_ar: string | null;
  quantity: number;
  modifiers: { name: string; name_bs?: string | null; name_ar?: string | null; quantity?: number }[] | null;
  notes: string | null;
  line_total_minor: number;
}

/** The guest's view (placement answer and status page). */
export interface PickupGuestView {
  pickup_id: string;
  status_token: string;
  pickup_number: string;
  status: PickupStatus;
  scheduled: boolean;
  asap: boolean;
  pickup_at: string;
  slot_start: string;
  slot_end: string;
  guest_name: string | null;
  venue_name: string;
  lines: PickupLine[];
  total_minor: number;
  currency: string;
  paid: boolean;
  created_at: string;
  ready_at: string | null;
  collected_at: string | null;
  replayed?: boolean;
}

/** One order on the counter list (staff_pickup_board). */
export interface PickupStaffOrder extends Omit<PickupGuestView, 'status_token' | 'venue_name'> {
  order_id: string;
  check_id: string;
  order_status: string;
  fire_at: string;
  guest_phone: string | null;
  item_count: number;
  due_minor: number;
}
export interface PickupBoard { enabled: boolean; venue_id: string; now: string; paused_until: string | null; orders: PickupStaffOrder[] }

export interface PickupSettings {
  slot_minutes: number;
  max_orders_per_slot: number | null;
  max_items_per_slot: number | null;
  lead_minutes: number;
  prep_minutes: number;
  require_phone: boolean;
  /** 0 = today only … 7 = up to a week ahead. */
  max_days_ahead: number;
}
export interface PickupHour { day_of_week: number; opens_at: string; closes_at: string }
export interface PickupAdmin {
  enabled: boolean;
  venue_slug: string;
  settings: PickupSettings & { paused_until: string | null; updated_at: string | null };
  hours: PickupHour[];
  today: { start: string; end: string; orders: number; items: number; full: boolean }[];
  now: string;
}

export const SLOT_LENGTHS = [5, 10, 15, 20, 30, 60] as const;
export const AHEAD_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7] as const;
export const aheadLabel = (days: number): string =>
  days <= 0 ? 'Today only' : days === 1 ? 'Today and tomorrow' : `Today and the next ${days} days`;
export const PAUSE_CHOICES = [15, 30, 60] as const;

// ------------------------------------------------------------- addresses

export const PICKUP_PATH = '/pickup';
export const PICKUP_CHECKOUT_PATH = '/pickup/checkout';
export const PICKUP_COUNTER_PATH = '/waiter/pickup';
export const pickupStatusPath = (token: string) => `/pickup/order/${encodeURIComponent(token)}`;

// ------------------------------------------------------------- time

/** "12:15" on the restaurant's wall clock, in Latin digits in every language. */
export function clock(iso: string | null | undefined, timeZone: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(d);
}

/** The restaurant's calendar date of an instant, "2026-12-05". */
export function localDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).format(new Date(iso));
}

/** Whole days from one "YYYY-MM-DD" to another. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export interface DayWords { today: string; tomorrow: string }
const EN_DAYS: DayWords = { today: 'Today', tomorrow: 'Tomorrow' };

/** "Today", "Tomorrow", or "Sat 6 Dec" (Latin digits, in the guest's language) for a restaurant date. */
export function dayText(date: string, today: string, locale: string, words: DayWords = EN_DAYS): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return words.today;
  if (diff === 1) return words.tomorrow;
  return new Intl.DateTimeFormat(`${locale}-u-nu-latn`, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${date}T12:00:00Z`));
}

/** The time of an instant for people: "12:15" today, "Tomorrow 12:15" or "Sat 6 Dec 12:15" on another day of the restaurant. */
export function whenText(iso: string | null | undefined, timeZone: string, nowIso: string | undefined, locale = 'en', words: DayWords = EN_DAYS): string {
  if (!iso) return '';
  const time = clock(iso, timeZone);
  const today = localDate(nowIso ?? new Date().toISOString(), timeZone);
  const date = localDate(iso, timeZone);
  return date === today ? time : `${dayText(date, today, locale, words)} ${time}`;
}

/** Every day a guest may pick a time on: today (while it has slots) then the coming days that have slots. */
export function pickupDays(state: Pick<PickupState, 'slots' | 'days' | 'today' | 'now'> | undefined, timeZone: string): PickupDay[] {
  if (!state) return [];
  const today = state.today ?? localDate(state.now ?? new Date().toISOString(), timeZone);
  const own = (state.slots ?? []).length > 0 ? [{ date: today, slots: state.slots ?? [] }] : [];
  return [...own, ...(state.days ?? []).filter((d) => d.slots.length > 0)];
}

/** Minutes from `now` to `iso`, rounded up; 0 when it is past. */
export function minutesUntil(iso: string, now: Date): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - now.getTime()) / 60_000));
}

/** Slots grouped by hour for the picker ("12", "13" …), keeping their order. */
export function slotsByHour(slots: PickupSlot[], timeZone: string): { hour: string; slots: PickupSlot[] }[] {
  const out: { hour: string; slots: PickupSlot[] }[] = [];
  for (const s of slots) {
    const hour = clock(s.start, timeZone).slice(0, 2);
    const last = out[out.length - 1];
    if (last && last.hour === hour) last.slots.push(s);
    else out.push({ hour, slots: [s] });
  }
  return out;
}

// ------------------------------------------------------------- the guest's form

/** The digits and a leading + of what was typed: what the server keeps. */
export const normalizePhone = (raw: string): string => raw.replace(/[^0-9+]/g, '').replace(/(?!^)\+/g, '');
export const phoneValid = (raw: string): boolean => /^\+?[0-9]{6,15}$/.test(normalizePhone(raw));

export type FormProblem = 'name' | 'phone' | 'time';
/** What still stops the guest from confirming, in the order the form shows it. */
export function formProblems(f: { name: string; phone: string; when: 'asap' | string | null }, requirePhone: boolean): FormProblem[] {
  const out: FormProblem[] = [];
  if (!f.when) out.push('time');
  if (!f.name.trim()) out.push('name');
  if ((requirePhone || f.phone.trim()) && !phoneValid(f.phone)) out.push('phone');
  return out;
}

/** The cart as the placement RPC takes it: the same line shape the table's checkout sends. */
export function toOrderLines(items: CartItem[]) {
  return items.map((item) => ({
    menu_item_id: item.menuItemId ?? item.id,
    quantity: item.quantity,
    notes: item.notes || null,
    ...(item.combo ? { choices: item.combo.components.map((c) => ({ slot_id: c.slot_id, item_id: c.item_id })) } : {}),
    ...orderModifiersField(item.modifiers),
    unit_price_seen: item.price,
  }));
}

// ------------------------------------------------------------- errors

export type PickupErrorKey =
  | 'err_off' | 'err_paused' | 'err_full' | 'err_slot' | 'err_name' | 'err_phone' | 'err_too_many'
  | 'err_unavailable' | 'err_prices' | 'err_ordering_paused' | 'err_generic';

/** Which sentence a refused placement gets; `detail` is the time the server named (pause end, full slot). */
export function pickupErrorKey(err: unknown): { key: PickupErrorKey; detail: string | null } {
  const e = (err ?? {}) as { message?: string; details?: string | null; detail?: string | null; code?: string };
  const m = e.message ?? '';
  const detail = e.details ?? e.detail ?? null;
  if (m === 'Pickup off') return { key: 'err_off', detail };
  if (m === 'Pickup paused') return { key: 'err_paused', detail };
  if (m === 'Pickup slot full') return { key: 'err_full', detail };
  if (m === 'Pickup slot unavailable') return { key: 'err_slot', detail };
  if (m === 'Pickup name required') return { key: 'err_name', detail };
  if (m === 'Pickup phone invalid') return { key: 'err_phone', detail };
  if (m === 'Pickup too many open orders') return { key: 'err_too_many', detail };
  if (m.startsWith('Unavailable') || e.code === 'P0002') return { key: 'err_unavailable', detail };
  if (m.startsWith('Prices changed')) return { key: 'err_prices', detail };
  if (m === 'Ordering is paused') return { key: 'err_ordering_paused', detail };
  return { key: 'err_generic', detail };
}

// ------------------------------------------------------------- status

export const STATUS_STEPS: PickupStatus[] = ['received', 'preparing', 'ready', 'collected'];
/** How far along the four steps an order is (cancelled: -1). */
export const statusIndex = (s: PickupStatus): number => (s === 'cancelled' ? -1 : STATUS_STEPS.indexOf(s));

/** The counter list's sections, in the order staff work them. */
export type CounterSection = 'ready' | 'now' | 'later' | 'done';
export function counterSection(o: Pick<PickupStaffOrder, 'status' | 'scheduled'>): CounterSection {
  if (o.status === 'collected' || o.status === 'cancelled') return 'done';
  if (o.status === 'ready') return 'ready';
  return o.scheduled ? 'later' : 'now';
}

// ------------------------------------------------------------- admin

/** Hours as the editor holds them: per weekday, its windows. */
export type WeekHours = Record<number, { opens_at: string; closes_at: string }[]>;

export function toWeekHours(hours: PickupHour[]): WeekHours {
  const out: WeekHours = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
  for (const h of hours) out[h.day_of_week]?.push({ opens_at: h.opens_at, closes_at: h.closes_at });
  return out;
}
export function fromWeekHours(week: WeekHours): PickupHour[] {
  return Object.entries(week).flatMap(([day, list]) => list.map((w) => ({ day_of_week: Number(day), ...w })));
}

const minutesOf = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

/** What is wrong with a week's hours before it is sent; empty when it can be saved. */
export function hoursProblems(week: WeekHours): string[] {
  const out: string[] = [];
  for (const [day, list] of Object.entries(week)) {
    const spans = list.map((w) => [minutesOf(w.opens_at), minutesOf(w.closes_at)] as const);
    if (spans.some(([a, b]) => Number.isNaN(a) || Number.isNaN(b) || b <= a)) out.push(`day:${day}:order`);
    const sorted = [...spans].sort((x, y) => x[0] - y[0]);
    for (let i = 1; i < sorted.length; i += 1) if (sorted[i][0] < sorted[i - 1][1]) { out.push(`day:${day}:overlap`); break; }
  }
  return out;
}

/** Copy a day's windows to every other day of the week. */
export const copyDayToAll = (week: WeekHours, day: number): WeekHours =>
  Object.fromEntries(Object.keys(week).map((d) => [d, week[day].map((w) => ({ ...w }))])) as WeekHours;
