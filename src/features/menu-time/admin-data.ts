/**
 * The menu as D's admin screens need it: every live dish with its category,
 * section and whether it is switched off. Under MENU_TIME_KEYS.all, so every
 * D write (which invalidates that) refreshes it too.
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { MENU_TIME_KEYS } from './api';
import type { PickerDish } from './admin-model';

export const MENU_DISHES_KEY = [...MENU_TIME_KEYS.all, 'dishes'] as const;

interface Row {
  id: string; name: string; sort_order: number;
  subcategories: {
    id: string; name: string; sort_order: number;
    menu_items: {
      id: string; name: string; name_bs: string | null; name_ar: string | null; price: number; sort_order: number;
      is_available: boolean; unavailable_until?: string | null; deleted_at?: string | null;
    }[] | null;
  }[] | null;
}

/** Every dish on the menu, in menu order. Staff. */
export async function fetchMenuDishes(): Promise<PickerDish[]> {
  const { data, error } = await supabase.from('categories').select('*, subcategories(*, menu_items(*))').order('sort_order');
  if (error) throw Object.assign(new Error(error.message), error);
  return ((data ?? []) as unknown as Row[]).flatMap((c) => (c.subcategories ?? []).flatMap((s) => (s.menu_items ?? [])
    .filter((i) => !i.deleted_at)
    .map((i): PickerDish => ({
      id: i.id, name: i.name, name_bs: i.name_bs, name_ar: i.name_ar, price: Number(i.price),
      is_available: i.is_available, unavailable_until: i.unavailable_until ?? null,
      category: c.name, section: s.name, categoryOrder: c.sort_order, sectionOrder: s.sort_order, order: i.sort_order,
    }))));
}

export function useMenuDishes(enabled = true) {
  return useQuery({ queryKey: MENU_DISHES_KEY, queryFn: fetchMenuDishes, staleTime: 15_000, enabled });
}
