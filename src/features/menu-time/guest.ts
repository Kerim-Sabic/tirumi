/**
 * What the guest menu shows for a dish, given workstream D's state of it
 * (guest_get_menu_time(), see model.ts) and the time: the label on its card
 * and sheet, whether it is hidden, "only N left", and when the state should
 * next be read again. Pure: no React, no network (guest.test.ts).
 *
 *   - Sold out (by a person, by its count, or "until end of service"): the
 *     menu's own "Sold out", with "back at 16:00" when it comes back later
 *     today, or "back tomorrow".
 *   - Outside its dayparts: "Available from 11:30" (today), "Tomorrow from
 *     07:00", "Monday from 07:00"; or, where the restaurant's pack says so
 *     (Venue.outOfDaypart = 'hide'), not on the menu at all until then.
 *   - The dish's own available_from/available_to window keeps its old label.
 */
import { translate, type Locale } from '@/lib/i18n';
import { TIME_ZONE } from '@/lib/pack-locale';
import {
  lowStockLeft, unorderableDetail, windowLabel, type MenuTimeItem, type OrderableItem, type UnorderableDetail,
} from '@/lib/availability';
import { fromLabelData, type MenuTimeState } from './model';
import { mt, WEEKDAY_NAMES } from './strings';

/** Whether a dish outside its dayparts is shown with its time, or hidden (restaurants/types.ts, Venue.outOfDaypart). */
export type OutOfDaypart = 'show' | 'hide';

/** The restaurant's clock: what the server says, else the pack's. */
export const menuTimeZone = (state: Pick<MenuTimeState, 'time_zone'> | null | undefined): string =>
  state?.time_zone || TIME_ZONE;

/** "Available from 11:30", "Tomorrow from 07:00", "Monday from 07:00". */
export function fromLabel(from: string | Date, now: Date, timeZone: string, locale: Locale): string {
  const { time, daysAway, weekday } = fromLabelData(from, now, timeZone);
  if (daysAway <= 0) return mt('from_today', locale, { time });
  if (daysAway === 1) return mt('from_tomorrow', locale, { time });
  return mt('from_weekday', locale, { day: WEEKDAY_NAMES[locale][weekday], time });
}

/** The label for a dish that cannot be ordered, from its detail (availability.ts). */
export function detailLabel(
  item: OrderableItem, detail: UnorderableDetail, now: Date, timeZone: string, locale: Locale,
): string | null {
  if (detail.reason === 'sold_out') {
    const soldOut = translate('sold_out', locale);
    if (detail.cause !== 'until' || !detail.until) return soldOut;
    const { time, daysAway } = fromLabelData(detail.until, now, timeZone);
    if (daysAway <= 0) return `${soldOut} · ${mt('back_at', locale, { time })}`;
    if (daysAway === 1) return `${soldOut} · ${mt('back_tomorrow', locale)}`;
    return soldOut;
  }
  if (detail.cause === 'daypart') return detail.from ? fromLabel(detail.from, now, timeZone, locale) : mt('not_served_now', locale);
  return windowLabel(item, null, now);
}

export interface DishTime {
  /** Why it cannot be ordered now, or null. */
  detail: UnorderableDetail | null;
  /** What its card and sheet say instead of the Add button, or null when it can be ordered. */
  label: string | null;
  /** Left off the menu: outside its dayparts where the pack hides such dishes. */
  hidden: boolean;
  /** "Only N left": portions left when the server marks it low, else null. */
  left: number | null;
}

/** Everything the guest menu shows about one dish at `now`. */
export function dishTime(
  item: OrderableItem,
  state: MenuTimeItem | null | undefined,
  now: Date,
  opts: { timeZone: string; locale: Locale; outOfDaypart?: OutOfDaypart },
): DishTime {
  const detail = unorderableDetail(item, now, state);
  const label = detail ? detailLabel(item, detail, now, opts.timeZone, opts.locale) : null;
  return {
    detail,
    label,
    hidden: opts.outOfDaypart === 'hide' && detail?.cause === 'daypart',
    left: detail ? null : lowStockLeft(state),
  };
}

const MINUTE = 60_000;

/**
 * How long until the guest menu should read D's state again: at the next
 * moment something on it changes on its own (a daypart starting or ending, a
 * "sold out until" or "from" time passing), a little after it so the server
 * agrees, and at least once a minute (counts and switches made by staff).
 */
export function nextRefreshDelay(state: MenuTimeState | null | undefined, now: Date, max = MINUTE, min = 1_000): number {
  const at = now.getTime();
  let next = Infinity;
  const consider = (iso: string | null | undefined) => {
    if (!iso) return;
    const t = new Date(iso).getTime();
    if (Number.isFinite(t) && t > at && t < next) next = t;
  };
  for (const d of state?.dayparts ?? []) { consider(d.current_ends_at); consider(d.next_starts_at); }
  for (const i of state?.items ?? []) { consider(i.until); consider(i.available_from); }
  const delay = next === Infinity ? max : next - at + 500;
  return Math.min(max, Math.max(min, delay));
}

/** The published daily menu's title in `locale`, else its English title, else "Daily menu". */
/** The restaurant's note in the guest's language, else the English one (as the title). */
export function dailyMenuNote(menu: { note: string | null; note_bs?: string | null; note_ar?: string | null }, locale: Locale): string | null {
  const own = locale === 'bs' ? menu.note_bs : locale === 'ar' ? menu.note_ar : null;
  return own?.trim() || menu.note?.trim() || null;
}

export function dailyMenuTitle(menu: { title: string | null; title_bs?: string | null; title_ar?: string | null }, locale: Locale): string {
  const own = locale === 'bs' ? menu.title_bs : locale === 'ar' ? menu.title_ar : null;
  return own?.trim() || menu.title?.trim() || mt('daily_menu', locale);
}
