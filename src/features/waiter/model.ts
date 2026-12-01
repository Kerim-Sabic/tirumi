/**
 * The waiter's order pad, as pure rules (phase 1, workstream B). Nothing here talks to the
 * network, so all of it is unit-tested: what a tap adds, which lines merge, what goes to
 * staff_place_order, how the search matches, what "another round" puts on the pad.
 *
 * Money is in minor units (1250 = 12.50), as the contract says (src/contracts/money.ts).
 * The prices here are what the pad shows; the server prices every line again.
 */
import type { ModifierSnapshot, OrderLineInput } from '@/contracts/order';
import { withCurrency } from '@/lib/pack-locale';
import type { CartViewLine, QuickKey, Round } from './api';

/** A dish as the pad lists it. */
export interface PadItem {
  id: string;
  name: string;
  name_bs: string | null;
  /** What one costs now, sale included. */
  price_minor: number;
  category_id: string;
  category_name: string;
  subcategory_name: string;
  station: 'kitchen' | 'bar';
  /** Can be ordered right now (not sold out, inside its serving hours). */
  orderable: boolean;
  sort: number;
  /** Has option groups: a long press (or the options button) opens the picker. */
  has_options: boolean;
  /** Has a required group with no default: a tap opens the picker instead of adding. */
  must_choose: boolean;
}

/** A picked option on a pad line: enough to send it and to show it. */
export interface PadModifier {
  option_id: string;
  name: string;
  quantity: number;
  price_delta_minor: number;
  is_removal?: boolean;
}

/** One line of the round being built. */
export interface PadLine {
  /** Sent as client_line_id: a line that came from the table's cart keeps the cart's id. */
  id: string;
  menu_item_id: string;
  name: string;
  quantity: number;
  /** One unit with its options. */
  unit_minor: number;
  /** undefined: the dish as it comes (the server applies the defaults). A list is sent as picked. */
  modifiers?: PadModifier[];
  /** A combo's parts, when the line came from an earlier order. */
  choices?: { slot_id: string; item_id: string }[];
  notes?: string;
  /** Who it is for ("Guest 2", a name). */
  guest_label?: string;
  /** Came from the table's shared cart. */
  from_cart?: boolean;
  /** The waiter's course for this line (src/features/courses/pad.tsx); none: the menu's. */
  course?: number;
}

/** The most one line may carry; staff_place_order splits anything over ten for the kitchen. */
export const MAX_LINE_QUANTITY = 50;

export const money = (minor: number | null | undefined): string => withCurrency(((minor ?? 0) / 100).toFixed(2));

/** Lower case, without the marks a waiter does not type: "Ćevapi" → "cevapi", "Đuveč" → "duvec". */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .trim();
}

/**
 * The dishes a typed query finds, best first: every word typed must start a word of the
 * dish's name (in either language) or sit inside it. "cev 10" finds "Ćevapi 10 kom";
 * "kol" finds "Coca-Cola" only after the dishes that start with it.
 */
export function searchItems(items: readonly PadItem[], query: string, limit = 24): PadItem[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored: { item: PadItem; score: number }[] = [];
  for (const item of items) {
    const names = [fold(item.name), item.name_bs ? fold(item.name_bs) : ''].filter(Boolean);
    let best = -1;
    for (const name of names) {
      const parts = name.split(/[\s\-/(),.]+/).filter(Boolean);
      let score = 0;
      let all = true;
      for (const w of words) {
        if (name.startsWith(w)) score += 3;
        else if (parts.some((p) => p.startsWith(w))) score += 2;
        else if (name.includes(w)) score += 1;
        else { all = false; break; }
      }
      if (all && score > best) best = score;
    }
    if (best >= 0) scored.push({ item, score: best });
  }
  return scored
    .sort((a, b) => b.score - a.score || Number(b.item.orderable) - Number(a.item.orderable) || a.item.sort - b.item.sort || a.item.name.localeCompare(b.item.name))
    .slice(0, limit)
    .map((s) => s.item);
}

const modsKey = (mods?: readonly Pick<PadModifier, 'option_id' | 'quantity'>[]): string =>
  mods === undefined ? '-' : [...mods].map((m) => `${m.option_id}x${m.quantity}`).sort().join(',');
const choicesKey = (choices?: PadLine['choices']): string =>
  (choices ?? []).map((c) => `${c.slot_id}=${c.item_id}`).sort().join(',');

/** What makes two taps the same line: the dish, its options, its note and who it is for. */
export const lineKey = (l: Pick<PadLine, 'menu_item_id' | 'modifiers' | 'choices' | 'notes' | 'guest_label'>): string =>
  [l.menu_item_id, modsKey(l.modifiers), choicesKey(l.choices), (l.notes ?? '').trim().toLowerCase(), (l.guest_label ?? '').trim()].join('|');

/** One unit of a dish with these options; never below zero, as on the server. */
export const unitWithOptions = (baseMinor: number, mods?: readonly PadModifier[]): number =>
  Math.max(baseMinor + (mods ?? []).reduce((sum, m) => sum + m.price_delta_minor * m.quantity, 0), 0);

export interface AddOptions {
  modifiers?: PadModifier[];
  /** A combo's chosen parts. */
  choices?: PadLine['choices'];
  /** One unit as the sheet priced it (a combo with its surcharges); else the dish's price with its options. */
  unit_minor?: number;
  notes?: string;
  guest_label?: string | null;
  quantity?: number;
}

/**
 * A tap on a dish: one more of the line it already is, or a new line at the end.
 * `newId` makes the client_line_id of a new line (crypto.randomUUID in the app).
 */
export function addLine(lines: readonly PadLine[], item: Pick<PadItem, 'id' | 'name' | 'price_minor'>, opts: AddOptions, newId: () => string): PadLine[] {
  const notes = opts.notes?.trim() || undefined;
  const guest_label = opts.guest_label?.trim() || undefined;
  const quantity = Math.max(1, Math.trunc(opts.quantity ?? 1));
  const choices = opts.choices && opts.choices.length > 0 ? opts.choices : undefined;
  const draft = { menu_item_id: item.id, modifiers: opts.modifiers, choices, notes, guest_label };
  const key = lineKey(draft);
  // A line that came from the table's cart is the guests': the waiter's own taps start a new one.
  const existing = lines.find((l) => !l.from_cart && lineKey(l) === key);
  if (existing) {
    return lines.map((l) => (l === existing ? { ...l, quantity: Math.min(l.quantity + quantity, MAX_LINE_QUANTITY) } : l));
  }
  return [...lines, {
    id: newId(), menu_item_id: item.id, name: item.name, quantity: Math.min(quantity, MAX_LINE_QUANTITY),
    unit_minor: opts.unit_minor ?? unitWithOptions(item.price_minor, opts.modifiers),
    ...(opts.modifiers !== undefined ? { modifiers: opts.modifiers } : {}),
    ...(choices ? { choices } : {}),
    ...(notes ? { notes } : {}), ...(guest_label ? { guest_label } : {}),
  }];
}

/** Plus or minus on a line; at zero the line goes. */
export function changeQuantity(lines: readonly PadLine[], id: string, delta: number): PadLine[] {
  return lines.flatMap((l) => {
    if (l.id !== id) return [l];
    const quantity = Math.min(l.quantity + delta, MAX_LINE_QUANTITY);
    return quantity <= 0 ? [] : [{ ...l, quantity }];
  });
}

export const removeLine = (lines: readonly PadLine[], id: string): PadLine[] => lines.filter((l) => l.id !== id);

/** A note on a line ("no ice"). Two lines that become the same after it merge. */
export function setNote(lines: readonly PadLine[], id: string, note: string): PadLine[] {
  const notes = note.trim().slice(0, 200) || undefined;
  const target = lines.find((l) => l.id === id);
  if (!target) return [...lines];
  const changed: PadLine = { ...target, notes };
  if (!notes) delete changed.notes;
  const twin = lines.find((l) => l.id !== id && !l.from_cart && !target.from_cart && lineKey(l) === lineKey(changed));
  if (twin) {
    return lines.flatMap((l) => (l.id === id ? [] : l === twin ? [{ ...l, quantity: Math.min(l.quantity + target.quantity, MAX_LINE_QUANTITY) }] : [l]));
  }
  return lines.map((l) => (l.id === id ? changed : l));
}

/** Take back the last tap: one off the line touched last (the last line of the pad). */
export function undoLast(lines: readonly PadLine[], lastId: string | null): PadLine[] {
  const id = lastId && lines.some((l) => l.id === lastId) ? lastId : lines[lines.length - 1]?.id;
  return id ? changeQuantity(lines, id, -1) : [...lines];
}

export const padCount = (lines: readonly PadLine[]): number => lines.reduce((sum, l) => sum + l.quantity, 0);
export const padTotalMinor = (lines: readonly PadLine[]): number => lines.reduce((sum, l) => sum + l.unit_minor * l.quantity, 0);

/** How many of each dish are on the pad, for the count on its tile. */
export function countByItem(lines: readonly PadLine[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const l of lines) map.set(l.menu_item_id, (map.get(l.menu_item_id) ?? 0) + l.quantity);
  return map;
}

/**
 * The pad as staff_place_order takes it (OrderLineInput[], contract 2.3). A line without
 * picked options sends no `modifiers` key: "as it comes". A list, even an empty one, is strict.
 */
export function toOrderInput(lines: readonly PadLine[]): OrderLineInput[] {
  return lines.map((l) => ({
    menu_item_id: l.menu_item_id,
    quantity: l.quantity,
    ...(l.notes ? { notes: l.notes } : {}),
    ...(l.choices && l.choices.length > 0 ? { choices: l.choices } : {}),
    ...(l.modifiers !== undefined ? { modifiers: l.modifiers.map((m) => ({ option_id: m.option_id, quantity: m.quantity })) } : {}),
    client_line_id: l.id,
    ...(l.guest_label ? { guest_label: l.guest_label } : {}),
  }));
}

const fromSnapshot = (mods: readonly ModifierSnapshot[] | null | undefined): PadModifier[] =>
  (mods ?? []).map((m) => ({
    option_id: m.option_id, name: m.name, quantity: m.quantity > 0 ? m.quantity : 1,
    price_delta_minor: Number(m.price_delta_minor) || 0,
    is_removal: (m as ModifierSnapshot & { is_removal?: boolean }).is_removal === true,
  }));

/**
 * "Another round" on the pad: the round's lines, added to what is already there (the same
 * drink twice is one line of two). Whether a line says its options follows the line the
 * server returned: the options it was ordered with, or nothing for "as it comes".
 */
export function addRound(lines: readonly PadLine[], round: Pick<Round, 'lines'>, guestLabel: string | null, newId: () => string): PadLine[] {
  let next = [...lines];
  for (const r of round.lines) {
    const explicit = Array.isArray(r.line.modifiers);
    const mods = explicit ? fromSnapshot(r.modifiers) : undefined;
    const base = { id: r.line.menu_item_id, name: r.name, price_minor: r.unit_price_minor - (mods ?? []).reduce((s, m) => s + m.price_delta_minor * m.quantity, 0) };
    // The price the server quoted for the whole unit, and the combo's parts, go with the line.
    next = addLine(next, base, {
      modifiers: mods, choices: r.line.choices, unit_minor: r.unit_price_minor,
      notes: r.line.notes, guest_label: guestLabel, quantity: r.quantity,
    }, newId);
  }
  return next;
}

/**
 * The guests' cart on the pad, so the waiter can send it with one press: each line keeps
 * its client_line_id (the server takes it out of the cart) and the name of who added it.
 * Lines that cannot be ordered right now are left out and returned separately.
 */
export function cartToPad(lines: readonly PadLine[], cart: readonly CartViewLine[]): { lines: PadLine[]; skipped: CartViewLine[] } {
  const have = new Set(lines.map((l) => l.id));
  const added: PadLine[] = [];
  const skipped: CartViewLine[] = [];
  for (const c of cart) {
    if (have.has(c.client_line_id)) continue;
    if (c.problem || c.unit_price_minor === null) { skipped.push(c); continue; }
    added.push({
      id: c.client_line_id, menu_item_id: c.menu_item_id, name: c.name ?? 'Menu item', quantity: c.quantity,
      unit_minor: c.unit_price_minor,
      ...(Array.isArray(c.line.modifiers) ? { modifiers: fromSnapshot(c.modifiers) } : {}),
      ...(c.line.choices ? { choices: c.line.choices } : {}),
      ...(c.notes ? { notes: c.notes } : {}), ...(c.guest_label ? { guest_label: c.guest_label } : {}),
      from_cart: true,
    });
  }
  return { lines: [...lines, ...added], skipped };
}

/** The quick keys: the dishes sold most that are on today's menu, in that order, at most `limit`. */
export function quickKeyItems(keys: readonly QuickKey[], items: readonly PadItem[], limit = 12): PadItem[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const out: PadItem[] = [];
  for (const k of keys) {
    const item = byId.get(k.menu_item_id);
    if (item && item.orderable && !out.includes(item)) out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

/** The pad's sections: one per category, in the menu's order, each with its dishes. */
export function sections(items: readonly PadItem[]): { id: string; name: string; items: PadItem[] }[] {
  const map = new Map<string, { id: string; name: string; items: PadItem[] }>();
  for (const item of items) {
    const s = map.get(item.category_id) ?? { id: item.category_id, name: item.category_name, items: [] };
    s.items.push(item);
    map.set(item.category_id, s);
  }
  return [...map.values()];
}

/**
 * The options worth saying on a line that is already ordered: what was picked on purpose.
 * A plain default that costs nothing ("Regular", "Cow milk") is how the dish comes, and the
 * kitchen's ticket leaves it out too (the snapshot says is_default).
 */
export function shownOptions<T extends { price_delta_minor: number | string }>(mods: readonly T[] | null | undefined): T[] {
  return (mods ?? []).filter((m) => !((m as T & { is_default?: boolean }).is_default === true && !Number(m.price_delta_minor)));
}

/** "Guest 1" … "Guest n": who a line is for, when the table splits the bill by person. */
export const seatLabel = (n: number): string => `Guest ${n}`;

/** Under a line: its options and note, in one run ("Large · Oat milk · no ice"). */
export function lineDetail(l: Pick<PadLine, 'modifiers' | 'notes'>): string {
  const parts = (l.modifiers ?? []).map((m) => `${m.quantity > 1 ? `${m.quantity} × ` : ''}${m.name}`);
  if (l.notes) parts.push(l.notes);
  return parts.join(' · ');
}

/** What a refused send says to the waiter, in words about the pad rather than the database. */
export function sendErrorMessage(err: unknown): string {
  const message = (err as { message?: string } | null)?.message ?? '';
  if (/^Unavailable: /.test(message)) return `Not sent: ${message.replace(/^Unavailable: /, '')} cannot be ordered right now. Take it off and send again.`;
  if (/^Invalid options: /.test(message)) return `Not sent: ${message.replace(/^Invalid options: /, '')} needs its options chosen again.`;
  if (/has been freed/.test(message)) return 'This table has been freed. Open it again to order.';
  if (/idempotency_in_progress/.test(message)) return 'Still sending: wait a moment.';
  if (/not allowed|do not work/i.test(message)) return 'You are not allowed to take orders here. Ask a manager.';
  if (/switched off/.test(message)) return 'Waiter ordering is switched off for this restaurant.';
  if (/Too many orders/.test(message)) return 'Too many orders for this table in one minute. Wait a moment and send again.';
  // Chrome says "Failed to fetch", Firefox "NetworkError", Safari "Load failed" or "The network connection was lost".
  if (/Failed to fetch|Load failed|NetworkError|network|connection (was lost|appears to be offline)/i.test(message)) return 'No connection. The order is kept: send again when the phone is back online.';
  return message ? `Not sent: ${message}` : 'Not sent. Try again.';
}
