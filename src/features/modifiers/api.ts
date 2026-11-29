/**
 * Reads and writes for modifiers (20261203000100_a_modifiers.sql).
 *
 * Guests read through guest_get_modifiers, asked per dish when its sheet opens and cached.
 * Admins read the tables (RLS: their restaurant) and write only through the two RPCs.
 */
import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { EMPTY_MENU, groupsForItem, isRequired, parseModifierMenu, type ModifierGroup, type ModifierMenu } from './model';

export const modifierKeys = {
  item: (itemId: string) => ['modifiers', 'item', itemId] as const,
  library: (venueId: string | null) => ['modifiers', 'library', venueId] as const,
  links: (itemId: string) => ['modifiers', 'links', itemId] as const,
};

/** The groups of these dishes. A server without the feature answers with an error: no options. */
export async function fetchModifierMenu(itemIds: string[]): Promise<ModifierMenu> {
  if (itemIds.length === 0) return EMPTY_MENU;
  const { data, error } = await supabase.rpc('guest_get_modifiers', { _item_ids: itemIds });
  if (error) return EMPTY_MENU;
  return parseModifierMenu(data);
}

/** One dish's option groups, in order. `ready` is false until the answer is in. */
export function useItemModifiers(itemId: string | null | undefined, enabled = true): { groups: ModifierGroup[]; ready: boolean } {
  const query = useQuery({
    queryKey: modifierKeys.item(itemId ?? ''),
    queryFn: () => fetchModifierMenu([itemId!]),
    enabled: enabled && !!itemId,
    staleTime: 60 * 1000,
  });
  return { groups: itemId && query.data ? groupsForItem(query.data, itemId) : [], ready: !enabled || !itemId || query.isFetched };
}

/**
 * The dishes among these that have a required option group. A list entry point opens the
 * dish sheet for those instead of adding them as they are. Empty until the answer is in: the
 * server's default keeps an order valid either way. Checks at most 300 dishes.
 */
export function useItemsNeedingOptions(itemIds: string[]): Set<string> {
  const ids = [...new Set(itemIds)].sort().slice(0, 300);
  const key = ids.join(',');
  const query = useQuery({
    queryKey: ['modifiers', 'required', key],
    queryFn: () => fetchModifierMenu(ids),
    enabled: ids.length > 0,
    staleTime: 60 * 1000,
  });
  return useMemo(() => {
    const out = new Set<string>();
    if (!query.data) return out;
    for (const id of ids) if (groupsForItem(query.data, id).some(isRequired)) out.add(id);
    return out;
    // ids is derived from key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data, key]);
}

// ---------------------------------------------------------------- admin

export interface AdminOption {
  id?: string;
  name: string;
  name_bs: string | null;
  name_ar: string | null;
  price_delta_minor: number;
  is_default: boolean;
  max_quantity: number;
  is_available: boolean;
  kitchen_label: string | null;
  is_removal: boolean;
}

export interface AdminGroup {
  id?: string;
  name: string;
  name_bs: string | null;
  name_ar: string | null;
  min_select: number;
  max_select: number;
  sort_order: number;
  is_active: boolean;
  options: AdminOption[];
  /** How many dishes carry it (library list only). */
  item_count?: number;
}

/**
 * The restaurant's whole library, with each group's options and how many dishes use it.
 * `venueId`: only that restaurant's rows (an owner's staff rights reach every restaurant).
 */
export async function fetchLibrary(venueId?: string | null): Promise<AdminGroup[]> {
  let groupsQuery = supabase.from('modifier_groups').select('*');
  let optionsQuery = supabase.from('modifier_options').select('*');
  let linksQuery = supabase.from('menu_item_modifier_groups').select('group_id');
  if (venueId) {
    groupsQuery = groupsQuery.eq('venue_id', venueId);
    optionsQuery = optionsQuery.eq('venue_id', venueId);
    linksQuery = linksQuery.eq('venue_id', venueId);
  }
  const [groups, options, links] = await Promise.all([
    groupsQuery.order('sort_order').order('name'),
    optionsQuery.order('sort_order'),
    linksQuery,
  ]);
  if (groups.error) throw groups.error;
  if (options.error) throw options.error;
  if (links.error) throw links.error;
  const count = new Map<string, number>();
  for (const l of links.data ?? []) count.set(l.group_id, (count.get(l.group_id) ?? 0) + 1);
  return (groups.data ?? []).map((g) => ({
    id: g.id, name: g.name, name_bs: g.name_bs, name_ar: g.name_ar,
    min_select: g.min_select, max_select: g.max_select, sort_order: g.sort_order, is_active: g.is_active,
    item_count: count.get(g.id) ?? 0,
    options: (options.data ?? []).filter((o) => o.group_id === g.id).map((o) => ({
      id: o.id, name: o.name, name_bs: o.name_bs, name_ar: o.name_ar,
      price_delta_minor: Number(o.price_delta_minor), is_default: o.is_default, max_quantity: o.max_quantity,
      is_available: o.is_available, kitchen_label: o.kitchen_label, is_removal: o.is_removal,
    })),
  }));
}

export function useLibrary(venueId: string | null) {
  return useQuery({ queryKey: modifierKeys.library(venueId), queryFn: () => fetchLibrary(venueId), enabled: !!venueId });
}

/** The ids of the groups a dish carries, in order. */
export async function fetchItemGroupIds(itemId: string): Promise<string[]> {
  const { data, error } = await supabase.from('menu_item_modifier_groups').select('group_id, sort_order').eq('menu_item_id', itemId).order('sort_order');
  if (error) throw error;
  return (data ?? []).map((r) => r.group_id);
}

/** One idempotency key per press of Save, kept across its retries (contract 2.9). */
export const newIdempotencyKey = (): string => crypto.randomUUID();

/** Create or update a group with all its options. Options left out are deleted. */
export async function saveGroup(group: AdminGroup, idempotencyKey: string): Promise<AdminGroup> {
  const { item_count: _count, ...payload } = group;
  const { data, error } = await supabase.rpc('admin_save_modifier_group', { _group: payload as never, _idempotency_key: idempotencyKey });
  if (error) throw error;
  return data as unknown as AdminGroup;
}

/** Replace the list of groups a dish carries (order matters). */
export async function setItemGroups(itemId: string, groupIds: string[], idempotencyKey: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('admin_set_item_modifier_groups', { _menu_item_id: itemId, _group_ids: groupIds, _idempotency_key: idempotencyKey });
  if (error) throw error;
  return (data as unknown as string[]) ?? [];
}

/** After an admin write: guests' open sheets and the admin lists read again. */
export function useInvalidateModifiers() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ['modifiers'] });
}
