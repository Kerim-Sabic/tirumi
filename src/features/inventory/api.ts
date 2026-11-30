/**
 * Inventory: typed calls to the admin functions of supabase/migrations/20261221*, and their hooks.
 *
 * Every write is an admin function with an idempotency key (docs/architecture/phase1.md 2.9): the screens
 * keep one key for one intent (createIntent in model.ts) so "Try again" after a dropped connection repeats
 * the request instead of doing it twice. Reads are the admin's own tables (row level security shows an admin
 * their restaurant's rows and nobody else) and the report functions.
 *
 * Stock records for the restaurant's own control; the accountant keeps the books.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { newIdempotencyKey } from '@/contracts/idempotency';
import type {
  ConsumptionReport, Count, FoodCostReport, InventoryOverview, InventorySettings, Location, OptionRecipe, Receipt, Recipe, RecipeDish,
  RecipeLine, StockCard, StockReport, Supplier, WriteOff,
} from './model';
import type { Unit } from './units';

export const INVENTORY_KEYS = {
  all: ['inventory'] as const,
  overview: ['inventory', 'overview'] as const,
  stock: (location: string | null) => ['inventory', 'stock', location ?? 'all'] as const,
  ingredients: ['inventory', 'stock', 'picker'] as const,
  locations: ['inventory', 'locations'] as const,
  suppliers: ['inventory', 'suppliers'] as const,
  settings: ['inventory', 'settings'] as const,
  recipes: ['inventory', 'recipes'] as const,
  recipe: (dish: string) => ['inventory', 'recipe', dish] as const,
  options: (dish: string) => ['inventory', 'options', dish] as const,
  receipts: ['inventory', 'receipts'] as const,
  receipt: (id: string) => ['inventory', 'receipt', id] as const,
  counts: ['inventory', 'counts'] as const,
  count: (id: string) => ['inventory', 'count', id] as const,
  writeOffs: ['inventory', 'write-offs'] as const,
  stockCard: (id: string) => ['inventory', 'stock-card', id] as const,
  foodCost: (days: number) => ['inventory', 'food-cost', days] as const,
  consumption: (from: string, to: string) => ['inventory', 'consumption', from, to] as const,
};

/** A database error as it reaches the client. */
const fail = (error: { message: string }): never => { throw Object.assign(new Error(error.message), error); };

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) fail(error as { message: string });
  return data as T;
}

// ------------------------------------------------------------------ reads

export const fetchOverview = () => rpc<InventoryOverview>('admin_inventory_overview');
export const fetchStockReport = (location: string | null = null, includeInactive = false) =>
  rpc<StockReport>('admin_stock_report', { _location_id: location, _include_inactive: includeInactive });
export const fetchRecipesOverview = () => rpc<{ currency: string; dishes: RecipeDish[] }>('admin_recipes_overview');
export const fetchStockCard = (ingredient: string, limit = 200) => rpc<StockCard>('admin_stock_card', { _ingredient_id: ingredient, _limit: limit });
export const fetchFoodCost = (days: number) => rpc<FoodCostReport>('admin_food_cost_report', { _days: days });
export const fetchConsumption = (from: string, to: string) => rpc<ConsumptionReport>('admin_consumption_report', { _from: from, _to: to });
export const fetchCount = (id: string) => rpc<Count>('admin_stock_count', { _count_id: id });

export async function fetchLocations(): Promise<Location[]> {
  const { data, error } = await supabase.from('inventory_locations').select('id, name, sort_order, is_active').order('sort_order');
  if (error) fail(error);
  return data ?? [];
}

export async function fetchSuppliers(): Promise<Supplier[]> {
  const { data, error } = await supabase.from('inventory_suppliers').select('id, name, contact, note, is_active').order('name');
  if (error) fail(error);
  return data ?? [];
}

export async function fetchSettings(): Promise<InventorySettings> {
  const { data, error } = await supabase.from('inventory_settings').select('sold_out_on_ingredient, cost_basis').maybeSingle();
  if (error) fail(error);
  return data
    ? { sold_out_on_ingredient: data.sold_out_on_ingredient, cost_basis: data.cost_basis === 'gross' ? 'gross' : 'net' }
    : { sold_out_on_ingredient: false, cost_basis: 'net' };
}

/** A dish's own recipe (lines and yield). */
export async function fetchRecipe(dish: string): Promise<Recipe> {
  const [head, lines, dishRow] = await Promise.all([
    supabase.from('recipes').select('portions, note').eq('menu_item_id', dish).maybeSingle(),
    supabase.from('recipe_lines').select('ingredient_id, quantity, unit, waste_pct, sort_order').eq('menu_item_id', dish).order('sort_order'),
    supabase.from('menu_items').select('food_cost, food_cost_source').eq('id', dish).maybeSingle(),
  ]);
  for (const r of [head, lines, dishRow]) if (r.error) fail(r.error);
  return {
    menu_item_id: dish,
    portions: Number(head.data?.portions ?? 1),
    note: head.data?.note ?? null,
    food_cost: dishRow.data?.food_cost !== null && dishRow.data?.food_cost !== undefined ? Number(dishRow.data.food_cost) : null,
    food_cost_source: dishRow.data?.food_cost_source === 'recipe' ? 'recipe' : 'manual',
    cost_minor: null,
    lines: (lines.data ?? []).map((l) => ({ ingredient_id: l.ingredient_id, quantity: Number(l.quantity), unit: l.unit as Unit, waste_pct: Number(l.waste_pct) })),
  };
}

/** The options a dish offers (its groups' options), and what each one uses. */
export interface DishOption { option_id: string; group_name: string; name: string; is_default: boolean; lines: RecipeLine[] }

export async function fetchDishOptions(dish: string): Promise<DishOption[]> {
  const links = await supabase.from('menu_item_modifier_groups').select('group_id').eq('menu_item_id', dish);
  if (links.error) fail(links.error);
  const groupIds = (links.data ?? []).map((l) => l.group_id);
  if (groupIds.length === 0) return [];
  const [groups, options] = await Promise.all([
    supabase.from('modifier_groups').select('id, name, sort_order, is_active').in('id', groupIds),
    supabase.from('modifier_options').select('id, group_id, name, is_default, sort_order').in('group_id', groupIds),
  ]);
  for (const r of [groups, options]) if (r.error) fail(r.error);
  const optionIds = (options.data ?? []).map((o) => o.id);
  const lines = optionIds.length
    ? await supabase.from('recipe_lines').select('option_id, ingredient_id, quantity, unit, waste_pct, replaces_ingredient_id, sort_order').in('option_id', optionIds).order('sort_order')
    : { data: [], error: null };
  if (lines.error) fail(lines.error);
  const byGroup = new Map((groups.data ?? []).map((g) => [g.id, g]));
  return (options.data ?? [])
    .filter((o) => byGroup.get(o.group_id)?.is_active !== false)
    .sort((a, b) => (byGroup.get(a.group_id)?.sort_order ?? 0) - (byGroup.get(b.group_id)?.sort_order ?? 0) || a.sort_order - b.sort_order)
    .map((o) => ({
      option_id: o.id,
      group_name: byGroup.get(o.group_id)?.name ?? '',
      name: o.name,
      is_default: o.is_default,
      lines: (lines.data ?? []).filter((l) => l.option_id === o.id).map((l) => ({
        ingredient_id: l.ingredient_id, quantity: Number(l.quantity), unit: l.unit as Unit, waste_pct: Number(l.waste_pct), replaces_ingredient_id: l.replaces_ingredient_id,
      })),
    }));
}

/** The goods-in documents, newest first (drafts too). */
export async function fetchReceipts(): Promise<Omit<Receipt, 'lines'>[]> {
  const { data, error } = await supabase.from('goods_receipts')
    .select('id, supplier_id, document_number, document_date, kind, status, reversal_of, reversed_by, reason, note, net_minor, vat_minor, gross_minor, posted_at, created_at')
    .order('document_date', { ascending: false }).order('created_at', { ascending: false }).limit(300);
  if (error) fail(error);
  return (data ?? []).map((r) => ({ ...r, supplier_name: null, kind: r.kind as Receipt['kind'], status: r.status as Receipt['status'] }));
}

export async function fetchReceiptLines(id: string): Promise<Receipt['lines']> {
  const { data, error } = await supabase.from('goods_receipt_lines')
    .select('id, ingredient_id, quantity, unit, unit_cost_minor, vat_rate_bp, net_minor, vat_minor, gross_minor, sort_order').eq('receipt_id', id).order('sort_order');
  if (error) fail(error);
  return (data ?? []).map((l) => ({
    id: l.id, ingredient_id: l.ingredient_id, ingredient_name: '', quantity: Number(l.quantity), unit: l.unit as Unit,
    unit_cost_minor: Number(l.unit_cost_minor), vat_rate_bp: l.vat_rate_bp, net_minor: l.net_minor, vat_minor: l.vat_minor, gross_minor: l.gross_minor,
  }));
}

export async function fetchCounts() {
  const { data, error } = await supabase.from('stock_counts')
    .select('id, status, name, location_id, business_day, started_at, posted_at, lines_counted, shortage_minor, surplus_minor')
    .order('started_at', { ascending: false }).limit(100);
  if (error) fail(error);
  return (data ?? []).map((c) => ({ ...c, status: c.status as Count['status'] }));
}

export async function fetchWriteOffs(): Promise<WriteOff[]> {
  const { data, error } = await supabase.from('stock_write_offs')
    .select('id, reason_code, note, person_label, business_day, total_minor, created_at').order('created_at', { ascending: false }).limit(15);
  if (error) fail(error);
  return (data ?? []).map((w) => ({ ...w, reason_code: w.reason_code as WriteOff['reason_code'] }));
}

// ----------------------------------------------------------------- writes

export const saveLocation = (location: Record<string, unknown>, key: string) => rpc<Location>('admin_save_inventory_location', { _location: location, _idempotency_key: key });
export const saveSupplier = (supplier: Record<string, unknown>, key: string) => rpc<Supplier>('admin_save_supplier', { _supplier: supplier, _idempotency_key: key });
export const saveIngredient = (ingredient: Record<string, unknown>, key: string) => rpc<{ id: string }>('admin_save_ingredient', { _ingredient: ingredient, _idempotency_key: key });
export const saveSettings = (settings: Partial<InventorySettings>, key: string) =>
  rpc<InventorySettings & { dishes_changed: number }>('admin_save_inventory_settings', { _settings: settings, _idempotency_key: key });
export const saveRecipe = (recipe: { menu_item_id: string; portions: number; note?: string | null; lines: RecipeLine[] }, key: string) =>
  rpc<Recipe>('admin_save_recipe', { _recipe: recipe, _idempotency_key: key });
export const saveOptionRecipe = (option: { option_id: string; lines: RecipeLine[] }, key: string) =>
  rpc<OptionRecipe>('admin_save_option_recipe', { _option: option, _idempotency_key: key });
export const saveReceipt = (receipt: Record<string, unknown>, key: string) => rpc<Receipt>('admin_save_goods_receipt', { _receipt: receipt, _idempotency_key: key });
export const postReceipt = (id: string, key: string) => rpc<Receipt>('admin_post_goods_receipt', { _receipt_id: id, _idempotency_key: key });
export const deleteReceipt = (id: string, key: string) => rpc<{ id: string; deleted: true }>('admin_delete_goods_receipt', { _receipt_id: id, _idempotency_key: key });
export const reverseReceipt = (id: string, reason: string, key: string) =>
  rpc<{ reversed: Receipt; storno: Receipt }>('admin_reverse_goods_receipt', { _receipt_id: id, _reason: reason, _idempotency_key: key });
export const startCount = (location: string | null, name: string | null, key: string) =>
  rpc<Count>('admin_start_stock_count', { _location_id: location, _name: name, _idempotency_key: key });
export const saveCountLines = (count: string, lines: { ingredient_id: string; counted: number | null; unit: string }[], key: string) =>
  rpc<Count>('admin_save_count_lines', { _count_id: count, _lines: lines, _idempotency_key: key });
export const postCount = (count: string, uncounted: 'skip' | 'zero', key: string) =>
  rpc<Count>('admin_post_stock_count', { _count_id: count, _uncounted: uncounted, _idempotency_key: key });
export const cancelCount = (count: string, key: string) => rpc<Count>('admin_cancel_stock_count', { _count_id: count, _idempotency_key: key });
export const writeOff = (doc: { reason_code: string; note?: string; person?: string; lines: { ingredient_id: string; quantity: number; unit: string }[] }, key: string) =>
  rpc<WriteOff>('admin_write_off', { _write_off: doc, _idempotency_key: key });
export const exportCsv = (kind: 'goods_in' | 'stock_list' | 'count_differences' | 'write_offs', from: string | null, to: string | null, count: string | null = null) =>
  rpc<string>('admin_inventory_export', { _kind: kind, _from: from, _to: to, _count_id: count });

// ------------------------------------------------------------------ hooks

export const useOverview = () => useQuery({ queryKey: INVENTORY_KEYS.overview, queryFn: fetchOverview, staleTime: 15_000 });
export const useStockReport = (location: string | null = null) => useQuery({ queryKey: INVENTORY_KEYS.stock(location), queryFn: () => fetchStockReport(location), staleTime: 15_000 });
/** Every ingredient, switched-off ones too: for pickers and for the Ingredients list. */
export const useIngredients = () => useQuery({ queryKey: INVENTORY_KEYS.ingredients, queryFn: () => fetchStockReport(null, true), staleTime: 15_000 });
export const useLocations = () => useQuery({ queryKey: INVENTORY_KEYS.locations, queryFn: fetchLocations, staleTime: 30_000 });
export const useSuppliers = () => useQuery({ queryKey: INVENTORY_KEYS.suppliers, queryFn: fetchSuppliers, staleTime: 30_000 });
export const useSettings = () => useQuery({ queryKey: INVENTORY_KEYS.settings, queryFn: fetchSettings, staleTime: 30_000 });
export const useRecipes = () => useQuery({ queryKey: INVENTORY_KEYS.recipes, queryFn: fetchRecipesOverview, staleTime: 15_000 });
export const useRecipe = (dish: string | null) => useQuery({ queryKey: INVENTORY_KEYS.recipe(dish ?? ''), queryFn: () => fetchRecipe(dish as string), enabled: !!dish });
export const useDishOptions = (dish: string | null) => useQuery({ queryKey: INVENTORY_KEYS.options(dish ?? ''), queryFn: () => fetchDishOptions(dish as string), enabled: !!dish });
export const useReceipts = () => useQuery({ queryKey: INVENTORY_KEYS.receipts, queryFn: fetchReceipts, staleTime: 10_000 });
export const useReceiptLines = (id: string | null) => useQuery({ queryKey: INVENTORY_KEYS.receipt(id ?? ''), queryFn: () => fetchReceiptLines(id as string), enabled: !!id });
export const useCounts = () => useQuery({ queryKey: INVENTORY_KEYS.counts, queryFn: fetchCounts, staleTime: 10_000 });
export const useCount = (id: string | null) => useQuery({ queryKey: INVENTORY_KEYS.count(id ?? ''), queryFn: () => fetchCount(id as string), enabled: !!id, staleTime: 5_000 });
export const useWriteOffs = () => useQuery({ queryKey: INVENTORY_KEYS.writeOffs, queryFn: fetchWriteOffs, staleTime: 15_000 });
export const useStockCard = (id: string | null) => useQuery({ queryKey: INVENTORY_KEYS.stockCard(id ?? ''), queryFn: () => fetchStockCard(id as string), enabled: !!id });
export const useFoodCost = (days: number) => useQuery({ queryKey: INVENTORY_KEYS.foodCost(days), queryFn: () => fetchFoodCost(days), staleTime: 30_000 });
export const useConsumption = (from: string, to: string) => useQuery({ queryKey: INVENTORY_KEYS.consumption(from, to), queryFn: () => fetchConsumption(from, to), staleTime: 30_000 });

/**
 * Runs one write and refreshes everything inventory shows afterwards (a delivery changes the stock, the costs of
 * dishes and the low-stock list at once). `run` resolves with the answer or throws the database's own message.
 */
export function useInventoryWrite() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (job: () => Promise<unknown>) => job(),
    // Only a dropped connection is worth repeating; the key makes it safe.
    retry: (count, error) => count < 2 && /fetch|network|timeout/i.test((error as Error)?.message ?? ''),
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: INVENTORY_KEYS.all }),
      // Dish costs live in the menu too (the dish editor, menu engineering, Admin → Impact).
      client.invalidateQueries({ queryKey: ['menu_items'] }),
    ]),
  });
  return {
    run: <T,>(job: () => Promise<T>) => mutation.mutateAsync(job) as Promise<T>,
    pending: mutation.isPending,
  };
}

export const newKey = (): string => newIdempotencyKey();

/** Hands a CSV to the browser's download, with a byte-order mark so Excel reads č, ć, š, ž, đ. */
export function downloadCsv(name: string, text: string): void {
  const blob = new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
