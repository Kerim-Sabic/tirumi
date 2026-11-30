/**
 * Inventory: the shapes the database functions return (supabase/migrations/20261221*), the words the screens
 * use, and the arithmetic they preview (a recipe's cost, a delivery's totals, what a count found). The database
 * does the same sums again when it saves; a preview is never the record. Pure: no React, no client.
 *
 * Stock records for the restaurant's own control; the accountant keeps the books.
 */
import { isUnit, parseMoneyToMinor, parseNumber, roundMinor, sameKind, unitFactor, type Unit } from './units';

// ------------------------------------------------------------------ shapes

export interface Ingredient {
  id: string;
  name: string;
  unit: Unit;
  is_active: boolean;
  location_id: string | null;
  location_name: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  /** In the ingredient's own unit (kg for kg). May be negative. */
  on_hand: number;
  /** Average purchase cost per unit, minor units (may be a fraction for a gram). */
  cost_minor: number;
  value_minor: number;
  low_threshold: number | null;
  low: boolean;
  negative: boolean;
  shelf_order: number;
}

export interface StockReport { currency: string; ingredients: Ingredient[]; total_value_minor: number }

export interface InventorySettings { sold_out_on_ingredient: boolean; cost_basis: 'net' | 'gross' }

export interface InventoryOverview {
  currency: string;
  settings: InventorySettings;
  ingredients: number;
  stock_value_minor: number;
  negative: number;
  low_count: number;
  low: { ingredient_id: string; name: string; unit: Unit; on_hand: number; low_threshold: number; location_name: string | null }[];
  open_counts: number;
  goods_in_drafts: number;
  last_count: { id: string; posted_at: string; location_name: string | null; name: string | null; lines_counted: number; shortage_minor: number; surplus_minor: number } | null;
}

export interface Location { id: string; name: string; sort_order: number; is_active: boolean }
export interface Supplier { id: string; name: string; contact: string | null; note: string | null; is_active: boolean }

export interface RecipeDish {
  menu_item_id: string;
  name: string;
  category: string;
  section: string;
  price: number;
  net_price: number;
  food_cost: number | null;
  food_cost_source: 'manual' | 'recipe';
  has_recipe: boolean;
  lines: number;
  cost_pct: number | null;
}

export interface RecipeLine {
  ingredient_id: string;
  quantity: number;
  unit: Unit;
  waste_pct: number;
  replaces_ingredient_id?: string | null;
}

export interface Recipe {
  menu_item_id: string;
  portions: number;
  note: string | null;
  food_cost: number | null;
  food_cost_source: 'manual' | 'recipe';
  cost_minor: number | null;
  lines: RecipeLine[];
}

export interface OptionRecipe { option_id: string; lines: RecipeLine[] }

export interface ReceiptLine {
  id: string;
  ingredient_id: string;
  ingredient_name: string;
  quantity: number;
  unit: Unit;
  unit_cost_minor: number;
  vat_rate_bp: number;
  net_minor: number;
  vat_minor: number;
  gross_minor: number;
}

export interface Receipt {
  id: string;
  supplier_id: string | null;
  supplier_name: string | null;
  document_number: string | null;
  document_date: string;
  kind: 'receipt' | 'storno';
  status: 'draft' | 'posted' | 'reversed';
  reversal_of: string | null;
  reversed_by: string | null;
  reason: string | null;
  note: string | null;
  net_minor: number;
  vat_minor: number;
  gross_minor: number;
  posted_at: string | null;
  lines: ReceiptLine[];
}

export interface CountLine {
  ingredient_id: string;
  name: string;
  unit: Unit;
  location_name: string | null;
  /** What the books say (live while the count is open, as posted afterwards). */
  expected: number;
  counted: number | null;
  difference: number | null;
  difference_minor: number | null;
}

export interface Count {
  id: string;
  status: 'open' | 'posted' | 'cancelled';
  name: string | null;
  location_id: string | null;
  location_name: string | null;
  business_day: string;
  started_at: string;
  posted_at: string | null;
  counted_lines: number;
  total_lines: number;
  lines_counted: number | null;
  shortage_minor: number | null;
  surplus_minor: number | null;
  uncounted: 'skip' | 'zero' | null;
  lines: CountLine[];
}

export interface WriteOff {
  id: string;
  reason_code: WriteOffReason;
  note: string | null;
  person_label: string | null;
  business_day: string;
  total_minor: number;
  created_at: string;
}

export interface Movement {
  id: number;
  at: string;
  kind: MovementKind;
  quantity: number;
  value_minor: number;
  balance: number;
  reason_code: string | null;
  note: string | null;
  person: string | null;
  order_code: string | null;
}

export interface StockCard {
  ingredient: { id: string; name: string; unit: Unit; on_hand: number; cost_minor: number };
  movements: Movement[];
}

export interface FoodCostDish {
  menu_item_id: string;
  name: string;
  category: string;
  section: string;
  price: number;
  net_price: number;
  food_cost: number | null;
  food_cost_source: 'manual' | 'recipe';
  cost_pct: number | null;
  margin: number | null;
  units: number;
  net_sales_minor: number;
  cost_minor: number | null;
}

export interface FoodCostReport {
  currency: string;
  days: number;
  dishes: FoodCostDish[];
  categories: { category: string; dishes: number; with_cost: number; with_recipe: number; units: number; net_sales_minor: number; cost_minor: number; cost_pct: number | null }[];
  coverage: { dishes: number; with_cost: number; with_recipe: number };
  total: { units: number; net_sales_minor: number; cost_minor: number; cost_pct: number | null };
}

export interface ConsumptionRow {
  ingredient_id: string;
  name: string;
  unit: Unit;
  received: number;
  used_by_sales: number;
  written_off: number;
  count_difference: number;
  actual_use: number;
  received_minor: number;
  used_by_sales_minor: number;
  written_off_minor: number;
  count_difference_minor: number;
  actual_use_minor: number;
}

export interface ConsumptionReport { currency: string; from: string; to: string; ingredients: ConsumptionRow[] }

// ------------------------------------------------------------------- words

export type MovementKind = 'goods_in' | 'goods_in_storno' | 'sale' | 'sale_return' | 'count' | 'write_off';

export const MOVEMENT_LABEL: Record<MovementKind, string> = {
  goods_in: 'Delivery',
  goods_in_storno: 'Delivery reversed',
  sale: 'Used by a sale',
  sale_return: 'Given back (cancelled)',
  count: 'Count',
  write_off: 'Written off',
};

export type WriteOffReason = 'breakage' | 'spoilage' | 'staff_drink' | 'staff_meal' | 'other';
export const WRITE_OFF_REASONS: readonly WriteOffReason[] = ['breakage', 'spoilage', 'staff_drink', 'staff_meal', 'other'];
export const WRITE_OFF_LABEL: Record<WriteOffReason, string> = {
  breakage: 'Breakage', spoilage: 'Spoilage', staff_drink: 'Staff drink', staff_meal: 'Staff meal', other: 'Other',
};

/** The words for what a goods-in document is. */
export const receiptState = (r: Pick<Receipt, 'kind' | 'status'>): string =>
  r.kind === 'storno' ? 'Reversal' : r.status === 'draft' ? 'Draft' : r.status === 'reversed' ? 'Reversed' : 'Posted';

/** A database error as a sentence. */
export function errorText(error: unknown): string {
  const message = (error as { message?: string } | null)?.message ?? String(error ?? 'Something went wrong');
  if (message.includes('idempotency_conflict')) return 'That save was already used for something else. Try again.';
  if (message.includes('idempotency_in_progress')) return 'The first try is still on its way. Wait a moment and try again.';
  if (/Failed to fetch|NetworkError|network|timeout/i.test(message)) return 'No connection. Check the internet and try again.';
  return message;
}

export const VAT_RATES: { bp: number; label: string }[] = [{ bp: 1700, label: '17 %' }, { bp: 0, label: '0 %' }];

// ---------------------------------------------------------------- recipes

/** What a line of a recipe costs, minor units, for the whole yield: its quantity in the ingredient's own unit, at the average cost, with waste. */
export function lineCostMinor(line: Pick<RecipeLine, 'quantity' | 'unit' | 'waste_pct'>, ingredient: Pick<Ingredient, 'unit' | 'cost_minor'> | undefined): number {
  if (!ingredient || !sameKind(line.unit, ingredient.unit)) return 0;
  const inOwnUnit = (line.quantity * unitFactor(line.unit)) / unitFactor(ingredient.unit);
  return (inOwnUnit * ingredient.cost_minor) / (1 - Math.min(Math.max(line.waste_pct, 0), 90) / 100);
}

/** A dish's cost per portion, minor units: the recipe's lines over its yield. */
export function recipeCostMinor(lines: readonly RecipeLine[], ingredients: ReadonlyMap<string, Ingredient>, portions: number): number {
  const total = lines.reduce((sum, l) => sum + lineCostMinor(l, ingredients.get(l.ingredient_id)), 0);
  return total / (portions > 0 ? portions : 1);
}

/** The food cost as a share of the price without VAT, in percent with one decimal; null without a price. */
export function costShare(costMajor: number | null, priceMajor: number, taxBp: number): number | null {
  if (costMajor === null || priceMajor <= 0) return null;
  const net = priceMajor / (1 + taxBp / 10000);
  return Math.round((costMajor / net) * 1000) / 10;
}

/** How a cost share reads: a plain word, the number carries the rest. */
export function shareTone(pct: number | null): 'unknown' | 'good' | 'watch' | 'high' {
  if (pct === null) return 'unknown';
  if (pct <= 33) return 'good';
  if (pct <= 40) return 'watch';
  return 'high';
}

// ------------------------------------------------------------ goods in

export interface LineTotals { net: number; vat: number; gross: number }

/** One delivery line's totals, rounded once as the database does. */
export function lineTotals(quantity: number, unitCostMinor: number, vatBp: number): LineTotals {
  const net = roundMinor(quantity * unitCostMinor);
  const vat = roundMinor((net * vatBp) / 10000);
  return { net, vat, gross: net + vat };
}

export const sumTotals = (parts: readonly LineTotals[]): LineTotals =>
  parts.reduce((t, p) => ({ net: t.net + p.net, vat: t.vat + p.vat, gross: t.gross + p.gross }), { net: 0, vat: 0, gross: 0 });

/** A goods-in form as typed. */
export interface GoodsLineDraft { key: string; ingredient_id: string; quantity: string; unit: Unit; price: string; vat_bp: number }
export interface GoodsDraft { id: string | null; supplier_id: string; document_number: string; document_date: string; note: string; lines: GoodsLineDraft[] }

export function goodsDraftErrors(draft: GoodsDraft, forPosting: boolean): { document_number?: string; document_date?: string; lines?: string; line: Record<string, string> } {
  const out: { document_number?: string; document_date?: string; lines?: string; line: Record<string, string> } = { line: {} };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.document_date)) out.document_date = 'Enter the date on the supplier’s document.';
  if (forPosting && !draft.document_number.trim()) out.document_number = 'Enter the supplier’s document number.';
  // A line nobody has touched is left out of what is saved: it is not an error.
  const filled = draft.lines.filter((l) => l.ingredient_id || l.quantity.trim() || l.price.trim());
  if (forPosting && filled.length === 0) out.lines = 'Add at least one ingredient.';
  const seen = new Set<string>();
  for (const l of filled) {
    if (!l.ingredient_id) { out.line[l.key] = 'Pick an ingredient.'; continue; }
    if (seen.has(l.ingredient_id)) { out.line[l.key] = 'This ingredient is on the list twice. Use one line.'; continue; }
    seen.add(l.ingredient_id);
    const q = parseNumber(l.quantity);
    if (q === null || q <= 0) { out.line[l.key] = 'Enter how much came in.'; continue; }
    if (parseMoneyToMinor(l.price) === null) out.line[l.key] = 'Enter the price per unit.';
  }
  return out;
}

export const hasGoodsErrors = (e: ReturnType<typeof goodsDraftErrors>): boolean =>
  !!e.document_number || !!e.document_date || !!e.lines || Object.keys(e.line).length > 0;

/** The draft's totals as the screen previews them. */
export function goodsDraftTotals(draft: GoodsDraft): LineTotals {
  return sumTotals(draft.lines.flatMap((l) => {
    const q = parseNumber(l.quantity);
    const p = parseMoneyToMinor(l.price);
    return q !== null && p !== null ? [lineTotals(q, p, l.vat_bp)] : [];
  }));
}

// ----------------------------------------------------------------- counts

/** What the count found so far, in money: shortages and surpluses over the lines counted. */
export function countSummary(lines: readonly Pick<CountLine, 'counted' | 'difference_minor'>[]): { counted: number; shortage: number; surplus: number } {
  let shortage = 0;
  let surplus = 0;
  let counted = 0;
  for (const l of lines) {
    if (l.counted === null) continue;
    counted += 1;
    const d = l.difference_minor ?? 0;
    if (d < 0) shortage -= d; else surplus += d;
  }
  return { counted, shortage, surplus };
}

/** A difference in words: "Short 0.5 kg", "Over 0.25 kg", "As expected". */
export function differenceWords(difference: number | null, unit: Unit): string {
  if (difference === null) return '';
  const abs = Math.abs(Math.round(difference * 1000) / 1000);
  if (abs === 0) return 'As expected';
  const text = `${abs} ${unit === 'piece' ? 'pcs' : unit}`;
  return difference < 0 ? `Short ${text}` : `Over ${text}`;
}

// -------------------------------------------------------------- ingredients

export interface IngredientDraft {
  id: string | null;
  name: string;
  unit: Unit;
  cost: string;
  supplier_id: string;
  location_id: string;
  low_threshold: string;
  shelf_order: string;
  is_active: boolean;
}

export function ingredientErrors(d: IngredientDraft): Partial<Record<'name' | 'unit' | 'cost' | 'low_threshold' | 'shelf_order', string>> {
  const out: Partial<Record<'name' | 'unit' | 'cost' | 'low_threshold' | 'shelf_order', string>> = {};
  if (!d.name.trim()) out.name = 'Give it a name.';
  else if (d.name.trim().length > 80) out.name = 'Keep the name under 80 characters.';
  if (!isUnit(d.unit)) out.unit = 'Pick a unit.';
  if (d.cost.trim() && parseMoneyToMinor(d.cost) === null) out.cost = 'Enter the cost as a number, such as 28 or 2.80.';
  if (d.low_threshold.trim() && parseNumber(d.low_threshold) === null) out.low_threshold = 'Enter a number, or leave it empty.';
  if (d.shelf_order.trim() && !/^\d{1,5}$/.test(d.shelf_order.trim())) out.shelf_order = 'Enter a whole number, or leave it empty.';
  return out;
}

/** The body admin_save_ingredient takes. */
export function ingredientPayload(d: IngredientDraft): Record<string, unknown> {
  return {
    ...(d.id ? { id: d.id } : {}),
    name: d.name.trim(),
    unit: d.unit,
    cost_minor: d.cost.trim() ? parseMoneyToMinor(d.cost) : 0,
    supplier_id: d.supplier_id || null,
    location_id: d.location_id || null,
    low_threshold: d.low_threshold.trim() ? parseNumber(d.low_threshold) : null,
    shelf_order: d.shelf_order.trim() ? Number(d.shelf_order) : 0,
    is_active: d.is_active,
  };
}

/** What an ingredient is searched by: its name, where it is kept, who sells it. */
export const searchKey = (i: Pick<Ingredient, 'name' | 'location_name' | 'supplier_name'>): string =>
  `${i.name} ${i.location_name ?? ''} ${i.supplier_name ?? ''}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export const fold = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

// ---------------------------------------------------------------- idempotency

/**
 * One idempotency key per intent: the same key while the same thing is being retried, a new one as soon as what
 * is sent changes (a corrected quantity is another request, not a replay), and a new one after success.
 */
export function createIntent(newKey: () => string) {
  let current: { key: string; body: string } | null = null;
  return {
    keyFor(body: unknown): string {
      const text = JSON.stringify(body);
      if (!current || current.body !== text) current = { key: newKey(), body: text };
      return current.key;
    },
    done() { current = null; },
  };
}

export const isoDay = (d: Date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export type PeriodId = 'today' | '7' | '30' | 'month';

/** The first and last business day of a period, as YYYY-MM-DD. */
export function periodRange(id: PeriodId, now: Date = new Date()): { from: string; to: string } {
  const to = isoDay(now);
  if (id === 'today') return { from: to, to };
  if (id === 'month') return { from: isoDay(new Date(now.getFullYear(), now.getMonth(), 1)), to };
  const back = new Date(now);
  back.setDate(back.getDate() - (Number(id) - 1));
  return { from: isoDay(back), to };
}
