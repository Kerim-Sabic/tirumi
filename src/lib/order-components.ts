/**
 * What a combo line contained, for the kitchen display and every ticket.
 *
 * `order_items.components` (20261026100000_promotions.sql) is written once,
 * when the order is placed, and never changes:
 *
 *   [{ slot_label, item_id, name, name_bs, name_ar, station }, …]   in slot order
 *
 * and is NULL for every line that is not a combo. Staff screens are English,
 * so the lines use `slot_label` and `name`.
 *
 * The combo LINE has one station (the combo dish's own, usually kitchen), but
 * its parts may be made elsewhere — the drink of a burger combo is the bar's.
 * Such a part is marked with its station on the combo's own ticket, and also
 * reaches its own station: the bar ticket lists it as a line of its own
 * (20261026130000_combo_station_tickets.sql, ticket-layout.ts) and the bar's
 * board shows it read-only (station-lines.ts).
 */

export interface OrderComponent {
  slot_label: string;
  item_id: string;
  name: string;
  name_bs?: string | null;
  name_ar?: string | null;
  station?: string | null;
}

/** The components of a line, tolerating null, a missing column, or junk. */
export function parseComponents(raw: unknown): OrderComponent[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((c): c is OrderComponent =>
    !!c && typeof c === 'object' && typeof (c as OrderComponent).name === 'string');
}

/**
 * One short line per part: "Burger: Classic", "Drink: Lemonade (BAR)".
 *
 * `lineStation` is the station of the combo line itself; a part made at
 * another station says so.
 */
export function formatComponents(raw: unknown, lineStation?: string | null): string[] {
  return parseComponents(raw).map((c) => {
    const label = c.slot_label?.trim();
    const text = label ? `${label}: ${c.name}` : c.name;
    const elsewhere = c.station && lineStation && c.station !== lineStation;
    return elsewhere ? `${text} (${c.station!.toUpperCase()})` : text;
  });
}

/**
 * One option the guest chose on a line, as order_items.modifiers keeps it
 * (20261203000100_a_modifiers.sql): the menu as it was when the order was
 * placed, in menu order.
 */
export interface OrderModifier {
  /** The English name on the menu. */
  name: string;
  /** What the kitchen reads instead of the name ("OAT", "NO ONION"), when the menu set one. */
  kitchen_label: string | null;
  /** Always at least 1. "Extra shot" × 2 is quantity 2. */
  quantity: number;
  /** Something taken away: the kitchen must see it. */
  is_removal: boolean;
}

/** An option as one line on a staff screen: its text, and whether it is a removal. */
export interface ModifierTextLine {
  /** "OAT", "Large", "2× Extra shot" (the count only above one). */
  text: string;
  removal: boolean;
  quantity: number;
}

/**
 * The options of a line, tolerating null, a missing column (an older row,
 * before the migration), or junk. An entry with no name is dropped: there is
 * nothing for the cook to read.
 */
export function parseModifiers(raw: unknown): OrderModifier[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((m: unknown): OrderModifier[] => {
    if (!m || typeof m !== 'object') return [];
    const x = m as Record<string, unknown>;
    const name = typeof x.name === 'string' ? x.name.trim() : '';
    if (!name) return [];
    const label = typeof x.kitchen_label === 'string' ? x.kitchen_label.trim() : '';
    // The dish as it comes (a group's default, with no kitchen label of its own) is not an
    // instruction: on a board of six coffees, "Regular, Cow milk" six times hides the one OAT.
    if (x.is_default === true && !label) return [];
    const quantity = typeof x.quantity === 'number' && Number.isFinite(x.quantity) ? Math.trunc(x.quantity) : 1;
    return [{
      name,
      kitchen_label: label || null,
      quantity: Math.max(1, quantity),
      is_removal: x.is_removal === true,
    }];
  });
}

/**
 * The options of a line as the kitchen reads them, in menu order: the
 * kitchen label when the menu set one, the English name otherwise, and a
 * count above one. A removal is flagged so the card can emphasise it.
 */
export function formatModifiers(raw: unknown): ModifierTextLine[] {
  return parseModifiers(raw).map((m) => ({
    text: `${m.quantity > 1 ? `${m.quantity}× ` : ''}${m.kitchen_label ?? m.name}`,
    removal: m.is_removal,
    quantity: m.quantity,
  }));
}
