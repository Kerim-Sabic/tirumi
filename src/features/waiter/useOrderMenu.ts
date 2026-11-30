/**
 * The menu as the order pad lists it: every dish with today's price, whether it can be
 * ordered now, and whether a tap adds it or first asks for its options.
 */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { isOrderable, type OrderableItem } from '@/lib/availability';
import { unitPrice, type SaleFields } from '@/lib/promotions';
import { useCombos } from '@/lib/promotions-api';
import { useMenuTime } from '@/features/menu-time/api';
import { itemStateMap, type ItemTimeState } from '@/features/menu-time/model';
import { fetchModifierMenu } from '@/features/modifiers/api';
import { groupsForItem, type ModifierMenu } from '@/features/modifiers/model';
import { quickKeys, WAITER_KEYS, type QuickKey } from './api';
import type { PadItem } from './model';

type ItemRow = SaleFields & OrderableItem & {
  id: string; name: string; name_bs: string | null; subcategory_id: string | null; sort_order: number | null;
  station?: string | null; deleted_at?: string | null;
};

interface MenuData {
  categories: { id: string; name: string; sort_order: number | null }[];
  subcategories: { id: string; category_id: string; name: string; sort_order: number | null }[];
  items: ItemRow[];
  options: ModifierMenu;
}

async function fetchMenu(): Promise<MenuData> {
  const [categories, subcategories, items] = await Promise.all([
    supabase.from('categories').select('id, name, sort_order').order('sort_order'),
    supabase.from('subcategories').select('id, category_id, name, sort_order').order('sort_order'),
    supabase.from('menu_items').select('*').order('sort_order'),
  ]);
  if (categories.error) throw categories.error;
  if (subcategories.error) throw subcategories.error;
  if (items.error) throw items.error;
  const rows = (items.data ?? []) as unknown as ItemRow[];
  return {
    categories: categories.data ?? [],
    subcategories: subcategories.data ?? [],
    items: rows,
    // Which dishes have option groups, and which of those must be answered.
    options: await fetchModifierMenu(rows.slice(0, 300).map((r) => r.id)),
  };
}

/** A tap can add the dish as it comes unless a required group has no default to fall back on. */
function optionFlags(menu: ModifierMenu, itemId: string): { has_options: boolean; must_choose: boolean } {
  const groups = groupsForItem(menu, itemId);
  return {
    has_options: groups.length > 0,
    must_choose: groups.some((g) => g.min_select > g.options.filter((o) => o.is_default).slice(0, g.max_select).length),
  };
}

/**
 * `menuTime`: workstream D's state of the dishes it affects (dayparts, the daily menu, stock 86), so
 * a dish outside its daypart or out of portions is shown as not available before it is tapped.
 */
export function buildPadItems(
  data: MenuData, comboNeedsChoice: (itemId: string) => boolean, at: Date = new Date(),
  menuTime: ReadonlyMap<string, ItemTimeState> = new Map(),
): PadItem[] {
  const subs = new Map(data.subcategories.map((s) => [s.id, s]));
  const cats = new Map(data.categories.map((c, index) => [c.id, { ...c, index }]));
  const out: (PadItem & { order: number[] })[] = [];
  for (const row of data.items) {
    if (row.deleted_at) continue;
    const sub = row.subcategory_id ? subs.get(row.subcategory_id) : undefined;
    const cat = sub ? cats.get(sub.category_id) : undefined;
    if (!sub || !cat) continue;
    const flags = optionFlags(data.options, row.id);
    const combo = comboNeedsChoice(row.id);
    out.push({
      id: row.id, name: row.name, name_bs: row.name_bs,
      price_minor: Math.round(unitPrice(row, at.getTime()) * 100),
      category_id: cat.id, category_name: cat.name, subcategory_name: sub.name,
      station: row.station === 'bar' ? 'bar' : 'kitchen',
      orderable: isOrderable(row, at, menuTime.get(row.id)),
      sort: out.length,
      has_options: flags.has_options || combo,
      must_choose: flags.must_choose || combo,
      order: [cat.sort_order ?? cat.index, sub.sort_order ?? 0, row.sort_order ?? 0],
    });
  }
  out.sort((a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || a.order[2] - b.order[2] || a.name.localeCompare(b.name));
  return out.map(({ order: _order, ...item }, index) => ({ ...item, sort: index }));
}

export function useOrderMenu(): { items: PadItem[]; quick: QuickKey[]; loading: boolean; error: boolean; reload: () => void } {
  const menu = useQuery({ queryKey: WAITER_KEYS.menu, queryFn: fetchMenu, staleTime: 60_000, refetchInterval: 120_000 });
  const keys = useQuery({ queryKey: WAITER_KEYS.quick, queryFn: () => quickKeys(12), staleTime: 5 * 60_000, retry: 1 });
  const combos = useCombos();
  const menuTime = useMenuTime();
  const items = useMemo(() => {
    if (!menu.data) return [];
    // A combo whose every part is fixed needs no choosing; one with a choice opens the sheet.
    const choosy = new Set((combos.data ?? []).filter((c) => c.slots.some((s) => s.options.length > 1)).map((c) => c.combo_item_id));
    return buildPadItems(menu.data, (id) => choosy.has(id), new Date(), itemStateMap(menuTime.data));
  }, [menu.data, combos.data, menuTime.data]);
  return {
    items,
    quick: keys.data ?? [],
    loading: menu.isLoading,
    error: menu.isError,
    reload: () => { void menu.refetch(); void keys.refetch(); void menuTime.refetch(); },
  };
}
