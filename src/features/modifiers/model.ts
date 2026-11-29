/**
 * Menu modifiers and options (phase 1, workstream A): the pure rules every screen shares.
 *
 * A dish carries groups ("Milk", "Size", "Extras", "Leave out"); a group has options that may
 * change the price. The guest picks on the dish sheet, the server checks every pick again
 * (price_line_modifiers in 20261203000100_a_modifiers.sql) and writes a snapshot on the order
 * line. Nothing here talks to the network, so all of it is unit-tested.
 *
 * Money is in minor units (1250 = 12.50) as the contract says (src/contracts/money.ts); the
 * cart still keeps prices as numbers of KM, so `selectionDelta` gives both.
 */
import type { ModifierSelection, ModifierSnapshot } from '@/contracts/order';

export type { ModifierSelection, ModifierSnapshot };

export type Lang = 'bs' | 'en' | 'ar';

export interface ModifierOption {
  id: string;
  name: string;
  name_bs: string | null;
  name_ar: string | null;
  /** May be negative ("no cheese"). */
  price_delta_minor: number;
  is_default: boolean;
  max_quantity: number;
  /** Something taken away ("no onion"): the kitchen ticket emphasises it. */
  is_removal: boolean;
}

export interface ModifierGroup {
  id: string;
  name: string;
  name_bs: string | null;
  name_ar: string | null;
  /** Required when greater than 0. */
  min_select: number;
  max_select: number;
  sort_order: number;
  options: ModifierOption[];
}

/** What guest_get_modifiers returns: the groups, and which dish carries which, in order. */
export interface ModifierMenu {
  items: Record<string, string[]>;
  groups: ModifierGroup[];
}

/** A picked option as the cart keeps it: names and price travel with the line, like a combo part. */
export interface CartModifier {
  group_id: string;
  group_name: string;
  group_name_bs?: string | null;
  group_name_ar?: string | null;
  option_id: string;
  name: string;
  name_bs?: string | null;
  name_ar?: string | null;
  quantity: number;
  price_delta_minor: number;
  is_removal?: boolean;
}

/** One line under a dish, on any screen. */
export interface ModifierLine {
  text: string;
  /** "no onion": shown with emphasis in the kitchen. */
  removal: boolean;
  quantity: number;
  /** Per unit of the option; 0 when free. */
  price_delta_minor: number;
}

export const EMPTY_MENU: ModifierMenu = { items: {}, groups: [] };

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null);
const int = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : fallback);

/** guest_get_modifiers' answer, tolerating null, an older server, or junk. */
export function parseModifierMenu(raw: unknown): ModifierMenu {
  if (!raw || typeof raw !== 'object') return EMPTY_MENU;
  const r = raw as { items?: unknown; groups?: unknown };
  const groups: ModifierGroup[] = (Array.isArray(r.groups) ? r.groups : []).flatMap((g: unknown) => {
    if (!g || typeof g !== 'object') return [];
    const x = g as Record<string, unknown>;
    if (typeof x.id !== 'string' || typeof x.name !== 'string') return [];
    const options: ModifierOption[] = (Array.isArray(x.options) ? x.options : []).flatMap((o: unknown) => {
      if (!o || typeof o !== 'object') return [];
      const y = o as Record<string, unknown>;
      if (typeof y.id !== 'string' || typeof y.name !== 'string') return [];
      return [{
        id: y.id, name: y.name, name_bs: str(y.name_bs), name_ar: str(y.name_ar),
        price_delta_minor: int(y.price_delta_minor, 0), is_default: y.is_default === true,
        max_quantity: Math.max(1, int(y.max_quantity, 1)), is_removal: y.is_removal === true,
      }];
    });
    return [{
      id: x.id, name: x.name, name_bs: str(x.name_bs), name_ar: str(x.name_ar),
      min_select: Math.max(0, int(x.min_select, 0)), max_select: Math.max(1, int(x.max_select, 1)),
      sort_order: int(x.sort_order, 0), options,
    }];
  });
  const items: Record<string, string[]> = {};
  if (r.items && typeof r.items === 'object') {
    for (const [itemId, ids] of Object.entries(r.items as Record<string, unknown>)) {
      if (Array.isArray(ids)) items[itemId] = ids.filter((id): id is string => typeof id === 'string');
    }
  }
  return { items, groups };
}

/** A dish's groups in the order the dish lists them. A group with no option left is not offered. */
export function groupsForItem(menu: ModifierMenu, itemId: string): ModifierGroup[] {
  const byId = new Map(menu.groups.map((g) => [g.id, g]));
  return (menu.items[itemId] ?? []).flatMap((id) => {
    const g = byId.get(id);
    return g && g.options.length > 0 ? [g] : [];
  });
}

export const isRequired = (group: ModifierGroup): boolean => group.min_select > 0;
/** One of several: radio buttons. Otherwise checkboxes, up to max_select. */
export const isSingleChoice = (group: ModifierGroup): boolean => group.max_select === 1;

export function localized(x: { name: string; name_bs?: string | null; name_ar?: string | null }, lang: Lang): string {
  if (lang === 'bs') return x.name_bs?.trim() || x.name;
  if (lang === 'ar') return x.name_ar?.trim() || x.name;
  return x.name;
}

const optionIndex = (groups: ModifierGroup[]) => {
  const map = new Map<string, { group: ModifierGroup; option: ModifierOption; g: number; o: number }>();
  groups.forEach((group, g) => group.options.forEach((option, o) => map.set(option.id, { group, option, g, o })));
  return map;
};

/** How many options of the group are picked. */
export function pickedIn(group: ModifierGroup, selection: ModifierSelection[]): number {
  const ids = new Set(group.options.map((o) => o.id));
  return selection.filter((s) => ids.has(s.option_id)).length;
}

/**
 * What the sheet opens with: each group's default options, never more than max_select.
 * A required single choice with no default starts empty, so the guest chooses on purpose.
 */
export function defaultSelection(groups: ModifierGroup[]): ModifierSelection[] {
  return groups.flatMap((g) => g.options.filter((o) => o.is_default).slice(0, g.max_select).map((o) => ({ option_id: o.id, quantity: 1 })));
}

/**
 * Tap an option. A single-choice group swaps to it (and lets an optional one be cleared by
 * tapping it again); a multi-choice group adds it unless the group is full.
 */
export function toggleOption(groups: ModifierGroup[], selection: ModifierSelection[], optionId: string): ModifierSelection[] {
  const hit = optionIndex(groups).get(optionId);
  if (!hit) return selection;
  const { group } = hit;
  const inGroup = new Set(group.options.map((o) => o.id));
  const on = selection.some((s) => s.option_id === optionId);
  if (isSingleChoice(group)) {
    if (on) return isRequired(group) ? selection : selection.filter((s) => s.option_id !== optionId);
    return [...selection.filter((s) => !inGroup.has(s.option_id)), { option_id: optionId, quantity: 1 }];
  }
  if (on) return selection.filter((s) => s.option_id !== optionId);
  if (pickedIn(group, selection) >= group.max_select) return selection;
  return [...selection, { option_id: optionId, quantity: 1 }];
}

/** Set how many of an option (extra shots): 0 removes it; never above the option's max. */
export function setOptionQuantity(groups: ModifierGroup[], selection: ModifierSelection[], optionId: string, quantity: number): ModifierSelection[] {
  const hit = optionIndex(groups).get(optionId);
  if (!hit) return selection;
  const q = Math.min(Math.max(Math.trunc(quantity), 0), hit.option.max_quantity);
  if (q === 0) return selection.filter((s) => s.option_id !== optionId);
  if (selection.some((s) => s.option_id === optionId)) return selection.map((s) => (s.option_id === optionId ? { ...s, quantity: q } : s));
  const next = toggleOption(groups, selection, optionId);
  return next.map((s) => (s.option_id === optionId ? { ...s, quantity: q } : s));
}

/** Can one more option of this group be ticked? (Greys out the rest of a full group.) */
export function canPickMore(group: ModifierGroup, selection: ModifierSelection[]): boolean {
  return isSingleChoice(group) || pickedIn(group, selection) < group.max_select;
}

/** Groups that still need a choice before the dish can be added. Empty = ready. */
export function missingGroups(groups: ModifierGroup[], selection: ModifierSelection[]): ModifierGroup[] {
  return groups.filter((g) => pickedIn(g, selection) < g.min_select);
}

/** Picks the menu no longer offers (a stale cart): the server would refuse the line. */
export function staleOptions(groups: ModifierGroup[], selection: ModifierSelection[]): string[] {
  const known = optionIndex(groups);
  return selection.filter((s) => !known.has(s.option_id)).map((s) => s.option_id);
}

/** The selection as the server will accept it: known options only, quantities in range, menu order. */
export function cleanSelection(groups: ModifierGroup[], selection: ModifierSelection[]): ModifierSelection[] {
  const known = optionIndex(groups);
  const seen = new Set<string>();
  return selection
    .flatMap((s) => {
      const hit = known.get(s.option_id);
      if (!hit || seen.has(s.option_id)) return [];
      seen.add(s.option_id);
      return [{ hit, sel: { option_id: s.option_id, quantity: Math.min(Math.max(Math.trunc(s.quantity ?? 1), 1), hit.option.max_quantity) } }];
    })
    .sort((a, b) => a.hit.g - b.hit.g || a.hit.o - b.hit.o)
    .map((x) => x.sel);
}

/** What the picks add to one unit of the dish, in minor units (may be negative). */
export function selectionDeltaMinor(groups: ModifierGroup[], selection: ModifierSelection[]): number {
  const known = optionIndex(groups);
  return selection.reduce((sum, s) => {
    const hit = known.get(s.option_id);
    return hit ? sum + hit.option.price_delta_minor * (s.quantity ?? 1) : sum;
  }, 0);
}

/** A unit price with its options: never below zero, as on the server. `base` in KM, result in KM. */
export function priceWithModifiers(base: number, deltaMinor: number): number {
  return Math.max(Math.round(base * 100) + deltaMinor, 0) / 100;
}

/** The picks as the cart keeps them (names and prices on the line), in menu order. */
export function toCartModifiers(groups: ModifierGroup[], selection: ModifierSelection[]): CartModifier[] {
  const known = optionIndex(groups);
  return cleanSelection(groups, selection).map((s) => {
    const { group, option } = known.get(s.option_id)!;
    return {
      group_id: group.id, group_name: group.name, group_name_bs: group.name_bs, group_name_ar: group.name_ar,
      option_id: option.id, name: option.name, name_bs: option.name_bs, name_ar: option.name_ar,
      quantity: s.quantity ?? 1, price_delta_minor: option.price_delta_minor, is_removal: option.is_removal,
    };
  });
}

/** What goes to the server in OrderLineInput.modifiers. */
export function toSelection(mods: readonly Pick<CartModifier, 'option_id' | 'quantity'>[] | null | undefined): ModifierSelection[] {
  return (mods ?? []).map((m) => ({ option_id: m.option_id, quantity: m.quantity }));
}

/**
 * The part of a cart line's identity that its options are: the sorted option ids with their
 * quantities. Two "latte, oat milk" lines share it and merge; "latte, cow milk" does not.
 * Empty for a line without options, so old carts keep their ids.
 */
export function modifiersKey(mods: readonly Pick<CartModifier, 'option_id' | 'quantity'>[] | null | undefined): string {
  if (!mods || mods.length === 0) return '';
  return mods.map((m) => `${m.option_id}x${m.quantity ?? 1}`).sort().join(',');
}

/** Minor units → "0.50" / "0,50" (the cart's own price formatter adds the currency). */
export const deltaKm = (deltaMinor: number): number => deltaMinor / 100;

/** The cart's or an order line's options as lines for the guest ("Oat milk", "2 × Extra shot"). */
export function guestModifierLines(mods: readonly CartModifier[] | null | undefined, lang: Lang): ModifierLine[] {
  return (mods ?? []).map((m) => ({
    text: `${m.quantity > 1 ? `${m.quantity} × ` : ''}${localized(m, lang)}`,
    removal: m.is_removal === true,
    quantity: m.quantity,
    price_delta_minor: m.price_delta_minor,
  }));
}

/** order_items.modifiers as stored, tolerating null, a missing column, or junk. */
export function parseSnapshot(raw: unknown): (ModifierSnapshot & { kitchen_label?: string | null; is_removal?: boolean })[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((m): m is ModifierSnapshot & { kitchen_label?: string | null; is_removal?: boolean } =>
    !!m && typeof m === 'object' && typeof (m as ModifierSnapshot).name === 'string' && typeof (m as ModifierSnapshot).option_id === 'string');
}

/** A stored snapshot as cart modifiers (the tab, "order again"). */
export function snapshotToCart(raw: unknown): CartModifier[] {
  return parseSnapshot(raw).map((m) => ({
    group_id: m.group_id, group_name: m.group_name, option_id: m.option_id,
    name: m.name, name_bs: m.name_bs, name_ar: m.name_ar,
    quantity: typeof m.quantity === 'number' && m.quantity > 0 ? m.quantity : 1,
    price_delta_minor: Number(m.price_delta_minor) || 0, is_removal: m.is_removal === true,
  }));
}

/**
 * The `modifiers` key of an order line. A line the guest built from the dish sheet has an
 * array, even an empty one: the server then validates it strictly. A line with no array
 * (quick "+", a suggestion, a substitute, "order again") sends no key at all: the server applies
 * each group's defaults, and only refuses a required group that has no default.
 */
export function orderModifiersField(mods: readonly CartModifier[] | undefined): { modifiers?: ModifierSelection[] } {
  return mods === undefined ? {} : { modifiers: toSelection(mods) };
}

/** The dishes among `itemIds` that have a required option group, for the menu the server sent. */
export function itemsNeedingOptions(menu: ModifierMenu, itemIds: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const id of itemIds) if (groupsForItem(menu, id).some(isRequired)) out.add(id);
  return out;
}
