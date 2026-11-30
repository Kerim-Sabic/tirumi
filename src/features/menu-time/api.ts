/**
 * Workstream D's calls: typed wrappers over the RPCs of
 * supabase/migrations/20261206000100_d_menu_time.sql, the admin table reads,
 * and react-query hooks for the screens.
 *
 * Writes take one idempotency key per user action (docs/architecture/phase1.md
 * 2.9): the mutation hooks make one when the caller gives none and keep it in
 * the mutation's variables, so react-query's retries resend the same key. A
 * screen that offers its own "try again" passes the key of the first attempt.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { rememberDayPrices } from '@/lib/promotions';
import type {
  DailyMenu, DailyMenuInput, Daypart, DaypartForm, ItemAvailabilityResult, MenuTimeState, Replayable,
  ResetPolicy, SoldOutUntil, StockState, Weekday,
} from './model';
import { toDaypartPayload } from './model';

// ------------------------------------------------------------- query keys

export const MENU_TIME_KEYS = {
  all: ['menu-time'] as const,
  guest: () => ['menu-time', 'guest'] as const,
  publicDailyMenu: (venue: string | null, day: string | null) => ['menu-time', 'public-daily-menu', venue, day] as const,
  dayparts: () => ['menu-time', 'dayparts'] as const,
  dailyMenus: (from: string | null, to: string | null) => ['menu-time', 'daily-menus', from, to] as const,
  stock: () => ['menu-time', 'stock'] as const,
};

/** A database error as it reaches the client. */
export interface RpcError { message: string; code?: string; details?: string | null; hint?: string | null }

function check<T>(data: unknown, error: RpcError | null): T {
  if (error) throw Object.assign(new Error(error.message), error);
  return data as T;
}

/**
 * The dish ids of the menu's sold-out error ('Unavailable: <dish>',
 * no_data_found, details = JSON array of ids), from guest_place_order or the
 * stock trigger; [] for any other error.
 */
export function unavailableIds(error: Partial<RpcError> | null | undefined): string[] {
  if (!error?.message?.startsWith('Unavailable:') || !error.details) return [];
  try {
    const ids = JSON.parse(error.details);
    return Array.isArray(ids) ? ids.map(String) : [];
  } catch {
    return [];
  }
}

// ------------------------------------------------------------------ reads

/**
 * guest_get_menu_time(): dayparts, D's state of the affected dishes, today's daily menu. Anyone.
 * Today's prices for the day go into the day-price book (src/lib/promotions.ts) before the
 * answer reaches any screen, so every price worked out after it is the one the server charges.
 */
export async function fetchMenuTime(): Promise<MenuTimeState | null> {
  const { data, error } = await supabase.rpc('guest_get_menu_time');
  const state = check<MenuTimeState | null>(data, error);
  rememberDayPrices(state?.daily_menu?.entries);
  return state;
}

/** public_get_daily_menu(): the published daily menu for the website. Anyone. */
export async function fetchPublicDailyMenu(venue: string | null = null, day: string | null = null): Promise<DailyMenu | null> {
  const { data, error } = await supabase.rpc('public_get_daily_menu', { _venue: venue ?? undefined, _day: day ?? undefined });
  return check<DailyMenu | null>(data, error);
}

/** Every daypart of the restaurant with its dishes (staff; guests see the same through RLS). */
export async function fetchDayparts(): Promise<Daypart[]> {
  const [parts, links] = await Promise.all([
    supabase.from('menu_dayparts').select('*').order('priority', { ascending: false }).order('starts_at'),
    supabase.from('menu_item_dayparts').select('menu_item_id, daypart_id'),
  ]);
  const rows = check<{ id: string; venue_id: string; name: string; name_bs: string | null; name_ar: string | null;
    days_of_week: number[] | null; starts_at: string; ends_at: string; priority: number; is_active: boolean }[]>(parts.data, parts.error);
  const pairs = check<{ menu_item_id: string; daypart_id: string }[]>(links.data, links.error);
  return rows.map((r) => ({
    ...r,
    days_of_week: r.days_of_week as Weekday[] | null,
    starts_at: r.starts_at.slice(0, 5),
    ends_at: r.ends_at.slice(0, 5),
    item_ids: pairs.filter((p) => p.daypart_id === r.id).map((p) => p.menu_item_id).sort(),
  }));
}

/** A daily menu as staff read the tables: entries with the override, no names. */
export interface DailyMenuRow extends Omit<DailyMenu, 'entries' | 'currency'> {
  entries: { menu_item_id: string; sort_order: number; price_override_minor: number | null }[];
}

/** The restaurant's daily menus between two business days (inclusive; null = open). Staff. */
export async function fetchDailyMenus(from: string | null = null, to: string | null = null): Promise<DailyMenuRow[]> {
  let q = supabase.from('daily_menus').select('*').order('day', { ascending: false });
  if (from) q = q.gte('day', from);
  if (to) q = q.lte('day', to);
  const menus = await q;
  const rows = check<Omit<DailyMenuRow, 'entries'>[]>(menus.data, menus.error);
  if (!rows.length) return [];
  const entries = await supabase.from('daily_menu_entries')
    .select('daily_menu_id, menu_item_id, sort_order, price_override_minor')
    .in('daily_menu_id', rows.map((r) => r.id));
  const list = check<{ daily_menu_id: string; menu_item_id: string; sort_order: number; price_override_minor: number | null }[]>(entries.data, entries.error);
  return rows.map((r) => ({
    ...r,
    entries: list.filter((e) => e.daily_menu_id === r.id).sort((a, b) => a.sort_order - b.sort_order)
      .map(({ menu_item_id, sort_order, price_override_minor }) => ({ menu_item_id, sort_order, price_override_minor })),
  }));
}

/** A row of menu_item_stock (staff). */
export interface StockRow {
  menu_item_id: string;
  remaining: number | null;
  reset_to: number | null;
  reset_policy: ResetPolicy;
  low_threshold: number | null;
  closed_by_stock: boolean;
  last_reset_day: string | null;
  updated_at: string;
}

/** Every counted (or once counted) dish of the restaurant. Staff. */
export async function fetchStock(): Promise<StockRow[]> {
  const { data, error } = await supabase.from('menu_item_stock')
    .select('menu_item_id, remaining, reset_to, reset_policy, low_threshold, closed_by_stock, last_reset_day, updated_at');
  return check<StockRow[]>(data, error);
}

// ----------------------------------------------------------------- writes

type Keyed = { idempotencyKey?: string };

/** admin_save_daypart (admins). Returns the saved daypart. */
export async function saveDaypart(form: DaypartForm, idempotencyKey: string): Promise<Replayable<Daypart>> {
  const { data, error } = await supabase.rpc('admin_save_daypart', {
    _daypart: toDaypartPayload(form) as unknown as Json, _idempotency_key: idempotencyKey,
  });
  return check<Replayable<Daypart>>(data, error);
}

/** admin_delete_daypart (admins): its dishes are on all day again. */
export async function deleteDaypart(daypartId: string, idempotencyKey: string): Promise<Replayable<{ id: string; deleted: true }>> {
  const { data, error } = await supabase.rpc('admin_delete_daypart', { _daypart_id: daypartId, _idempotency_key: idempotencyKey });
  return check<Replayable<{ id: string; deleted: true }>>(data, error);
}

/** admin_save_daily_menu (admins). `published` left out keeps it as it is. Returns the menu with overrides. */
export async function saveDailyMenu(menu: DailyMenuInput, idempotencyKey: string): Promise<Replayable<DailyMenu>> {
  const { data, error } = await supabase.rpc('admin_save_daily_menu', { _menu: menu as unknown as Json, _idempotency_key: idempotencyKey });
  return check<Replayable<DailyMenu>>(data, error);
}

/** admin_publish_daily_menu (admins): saves and publishes. To unpublish, saveDailyMenu({ day, published: false }). */
export async function publishDailyMenu(menu: DailyMenuInput, idempotencyKey: string): Promise<Replayable<DailyMenu>> {
  const { data, error } = await supabase.rpc('admin_publish_daily_menu', { _menu: menu as unknown as Json, _idempotency_key: idempotencyKey });
  return check<Replayable<DailyMenu>>(data, error);
}

export interface SetStockInput {
  menuItemId: string;
  /** null = stop counting. */
  remaining: number | null;
  resetTo?: number | null;
  resetPolicy?: ResetPolicy;
  lowThreshold?: number | null;
}

/** admin_set_stock (admins). */
export async function setStock(input: SetStockInput, idempotencyKey: string): Promise<Replayable<StockState>> {
  const { data, error } = await supabase.rpc('admin_set_stock', {
    _menu_item_id: input.menuItemId, _remaining: input.remaining, _reset_to: input.resetTo ?? null,
    _reset_policy: input.resetPolicy ?? 'none', _low_threshold: input.lowThreshold ?? null, _idempotency_key: idempotencyKey,
  });
  return check<Replayable<StockState>>(data, error);
}

/** staff_adjust_stock (any staff): quick +/−. */
export async function adjustStock(menuItemId: string, delta: number, idempotencyKey: string): Promise<Replayable<StockState>> {
  const { data, error } = await supabase.rpc('staff_adjust_stock', { _menu_item_id: menuItemId, _delta: delta, _idempotency_key: idempotencyKey });
  return check<Replayable<StockState>>(data, error);
}

/** staff_set_item_availability (any staff): 86 until end of service/day/tomorrow, off, or back on. */
export async function setItemAvailability(menuItemId: string, until: SoldOutUntil, idempotencyKey: string): Promise<Replayable<ItemAvailabilityResult>> {
  const { data, error } = await supabase.rpc('staff_set_item_availability', { _menu_item_id: menuItemId, _until: until, _idempotency_key: idempotencyKey });
  return check<Replayable<ItemAvailabilityResult>>(data, error);
}

// ------------------------------------------------------------------ hooks

/** The guest menu's D state; refreshed every minute, so dayparts turn on and off without a reload. */
export function useMenuTime(enabled = true) {
  return useQuery({ queryKey: MENU_TIME_KEYS.guest(), queryFn: fetchMenuTime, staleTime: 30_000, refetchInterval: 60_000, retry: 1, enabled });
}

export function usePublicDailyMenu(venue: string | null = null, day: string | null = null, enabled = true) {
  return useQuery({ queryKey: MENU_TIME_KEYS.publicDailyMenu(venue, day), queryFn: () => fetchPublicDailyMenu(venue, day), staleTime: 5 * 60_000, enabled });
}

export function useDayparts(enabled = true) {
  return useQuery({ queryKey: MENU_TIME_KEYS.dayparts(), queryFn: fetchDayparts, enabled });
}

export function useDailyMenus(from: string | null = null, to: string | null = null, enabled = true) {
  return useQuery({ queryKey: MENU_TIME_KEYS.dailyMenus(from, to), queryFn: () => fetchDailyMenus(from, to), enabled });
}

export function useStock(enabled = true) {
  return useQuery({ queryKey: MENU_TIME_KEYS.stock(), queryFn: fetchStock, staleTime: 15_000, enabled });
}

/** A mutation whose variables carry one idempotency key per user action. */
function useKeyedMutation<V extends object, R>(run: (vars: V, key: string) => Promise<R>) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (vars: V & { idempotencyKey: string }) => run(vars, vars.idempotencyKey),
    // Only a dropped connection is worth repeating; the key makes it safe.
    retry: (count, error) => count < 2 && /fetch|network|timeout/i.test((error as Error)?.message ?? ''),
    onSettled: () => queryClient.invalidateQueries({ queryKey: MENU_TIME_KEYS.all }),
  });
  const withKey = (vars: V & Keyed) => ({ ...vars, idempotencyKey: vars.idempotencyKey ?? newIdempotencyKey() });
  return {
    ...mutation,
    mutate: (vars: V & Keyed) => mutation.mutate(withKey(vars)),
    mutateAsync: (vars: V & Keyed) => mutation.mutateAsync(withKey(vars)),
  };
}

export const useSaveDaypart = () => useKeyedMutation((v: { form: DaypartForm }, k) => saveDaypart(v.form, k));
export const useDeleteDaypart = () => useKeyedMutation((v: { daypartId: string }, k) => deleteDaypart(v.daypartId, k));
export const useSaveDailyMenu = () => useKeyedMutation((v: { menu: DailyMenuInput }, k) => saveDailyMenu(v.menu, k));
export const usePublishDailyMenu = () => useKeyedMutation((v: { menu: DailyMenuInput }, k) => publishDailyMenu(v.menu, k));
export const useSetStock = () => useKeyedMutation((v: SetStockInput, k) => setStock(v, k));
export const useAdjustStock = () => useKeyedMutation((v: { menuItemId: string; delta: number }, k) => adjustStock(v.menuItemId, v.delta, k));
export const useSetItemAvailability = () =>
  useKeyedMutation((v: { menuItemId: string; until: SoldOutUntil }, k) => setItemAvailability(v.menuItemId, v.until, k));
