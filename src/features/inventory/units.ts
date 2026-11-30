/**
 * Units of the inventory: g, kg, ml, l, piece (supabase/migrations/20261221000100_inventory_core.sql).
 * An ingredient is counted, bought and costed in one of them; a recipe or a delivery note may use any unit of
 * the same kind (grams in the recipe, kilograms on the delivery note), never another kind. Pure: no React.
 */
import { withCurrency } from '@/lib/pack-locale';

export type Unit = 'g' | 'kg' | 'ml' | 'l' | 'piece';
export type UnitKind = 'weight' | 'volume' | 'count';

export const UNITS: readonly Unit[] = ['g', 'kg', 'ml', 'l', 'piece'];

const FACTOR: Record<Unit, number> = { g: 1, kg: 1000, ml: 1, l: 1000, piece: 1 };
const KIND: Record<Unit, UnitKind> = { g: 'weight', kg: 'weight', ml: 'volume', l: 'volume', piece: 'count' };

export const isUnit = (value: unknown): value is Unit => typeof value === 'string' && (UNITS as readonly string[]).includes(value);
export const unitKind = (unit: Unit): UnitKind => KIND[unit];
/** How many base units (g, ml, piece) one of the unit is. */
export const unitFactor = (unit: Unit): number => FACTOR[unit];
export const sameKind = (a: Unit, b: Unit): boolean => KIND[a] === KIND[b];
/** The units a quantity of this ingredient may be typed in: its own kind. */
export const unitsOfKind = (unit: Unit): Unit[] => UNITS.filter((u) => KIND[u] === KIND[unit]);

/** What the screens call a unit. */
export const UNIT_LABEL: Record<Unit, string> = { g: 'g', kg: 'kg', ml: 'ml', l: 'l', piece: 'pcs' };
/** What a person is asked to pick between, in words. */
export const UNIT_NAME: Record<Unit, string> = { g: 'grams (g)', kg: 'kilograms (kg)', ml: 'millilitres (ml)', l: 'litres (l)', piece: 'pieces' };

/** A quantity in `from` as a quantity in `to` (same kind), or null across kinds. */
export function convert(quantity: number, from: Unit, to: Unit): number | null {
  if (!sameKind(from, to)) return null;
  return (quantity * FACTOR[from]) / FACTOR[to];
}

/** What a person typed ("12.5", "12,5", "1 250,5") as a number, or null when it is not one. Not negative. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** A quantity for a screen: up to three decimals, no trailing zeros ("1.5", "250", "0.125"). */
export function formatQuantity(quantity: number | null | undefined, maxDecimals = 3): string {
  if (quantity === null || quantity === undefined || Number.isNaN(quantity)) return '–';
  const fixed = quantity.toFixed(maxDecimals);
  return (fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed).replace(/^-0$/, '0');
}

export const withUnit = (quantity: number | null | undefined, unit: Unit, maxDecimals = 3): string =>
  `${formatQuantity(quantity, maxDecimals)} ${UNIT_LABEL[unit]}`;

/** Round half away from zero, as the database does for a money amount. */
export const roundMinor = (minor: number): number => (minor < 0 ? -Math.round(-minor) : Math.round(minor));

/** Minor units as the app shows money ("12.50 KM"); a negative amount keeps its sign. */
export function money(minor: number | null | undefined): string {
  const m = minor ?? 0;
  const text = (Math.abs(m) / 100).toFixed(2);
  return withCurrency(m < 0 ? `-${text}` : text);
}

/**
 * A cost per unit, which can be a fraction of a minor unit (a gram of coffee costs 3 minor units, a pinch of salt
 * a fraction): two decimals as money, more when two would round it away.
 */
export function unitCost(minor: number | null | undefined): string {
  const m = minor ?? 0;
  const major = Math.abs(m) / 100;
  const text = major >= 0.01 || m === 0 ? major.toFixed(2) : major.toFixed(4).replace(/0+$/, '');
  return withCurrency(m < 0 ? `-${text}` : text);
}

/** "12.50" or "12,5" typed by a person as KM → minor units (a decimal minor unit allowed: "0.0285" KM a gram), or null. */
export function parseMoneyToMinor(text: string): number | null {
  const n = parseNumber(text);
  return n === null ? null : n * 100;
}

/** Minor units as what is typed into a money box ("12.5"): no currency, no thousands. */
export function minorToInput(minor: number | null | undefined): string {
  if (minor === null || minor === undefined) return '';
  return formatQuantity(minor / 100, 4);
}

/**
 * A signed quantity for a stock card: a kilogram or litre under one is said in grams or millilitres ("-9 g", not
 * "-0.009 kg"), anything else in its own unit.
 */
export function niceQuantity(quantity: number, unit: Unit): string {
  const sign = quantity > 0 ? '+' : quantity < 0 ? '-' : '';
  const abs = Math.abs(quantity);
  if ((unit === 'kg' || unit === 'l') && abs > 0 && abs < 1) return `${sign}${formatQuantity(abs * 1000, 1)} ${unit === 'kg' ? 'g' : 'ml'}`;
  return `${sign}${formatQuantity(abs)} ${UNIT_LABEL[unit]}`;
}
