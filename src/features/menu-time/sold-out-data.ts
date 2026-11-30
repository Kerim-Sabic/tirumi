/**
 * Workstream D: the data behind the staff "Sold out / stock" sheet.
 *
 *  - fetchSoldOutBoard(): the menu's dishes by category (menu_items), their
 *    counts (menu_item_stock) and what guest_get_menu_time says about daypart
 *    hours and today's daily menu. Reads only; RLS limits it to the restaurant.
 *  - useSoldOutActions(): one tap = one staff RPC with ONE idempotency key
 *    (docs/architecture/phase1.md 2.9). The sheet shows the change at once; the
 *    row rolls back to the server's state when the change fails and says why.
 *    Only a dropped connection is retried automatically, and every retry sends
 *    the same key. Changes to one dish reach the server one after another, so
 *    the sheet's guess and the server's state never get out of step.
 */
import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { newIdempotencyKey, type IdempotencyKey } from '@/contracts/idempotency';
import { TIME_ZONE } from '@/lib/pack-locale';
import { MENU_TIME_KEYS, adjustStock, fetchMenuTime, fetchStock, setItemAvailability } from './api';
import type { SoldOutUntil } from './model';
import {
  errorText, isRetryableError, makeClock, settleDish, type Clock, type DishChange, type DishContext, type DishInput, type ServerStock,
} from './sold-out-model';

/** What the sheet needs for every dish, and what the menu says about the restaurant right now. */
export interface SoldOutBoard {
  /** The restaurant (from guest_get_menu_time), for its live signal; null on a database without D. */
  venueId: string | null;
  dishes: DishInput[];
  /** The restaurant counts portions (stock_86). */
  stockOn: boolean;
  /** Dish ids on today's daily menu. */
  dailyMenu: string[];
  /** Dish ids outside their daypart hours, with when each is orderable again (ISO or null). */
  hours: Record<string, string | null>;
  timeZone: string;
  /** The server's clock minus this device's, in ms: the board's times are the restaurant's. */
  skewMs: number;
}

export const SOLD_OUT_BOARD_KEY = [...MENU_TIME_KEYS.all, 'sold-out-board'] as const;

/**
 * Refetch cadence while the sheet is open. Another device's 86 arrives within
 * a second or two through the restaurant's live signal (menu-time-signal.ts);
 * this is the fallback when the live feed does not reach the sheet.
 */
export const SOLD_OUT_REFRESH_MS = 30_000;

/** Waits before a retry of a dropped connection (the key stays the same). */
export const RETRY_DELAYS_MS: readonly number[] = [700, 2000];

interface TreeItem { id: string; name: string; sort_order: number; is_available: boolean; unavailable_until: string | null; deleted_at: string | null }
interface TreeSub { id: string; name: string; sort_order: number; deleted_at: string | null; menu_items: TreeItem[] | null }
interface TreeCategory { id: string; name: string; sort_order: number; deleted_at: string | null; subcategories: TreeSub[] | null }

async function fetchCategoryTree(): Promise<TreeCategory[]> {
  const { data, error } = await supabase.from('categories')
    .select('id, name, sort_order, deleted_at, subcategories(id, name, sort_order, deleted_at, menu_items(id, name, sort_order, is_available, unavailable_until, deleted_at))')
    .order('sort_order');
  if (error) throw Object.assign(new Error(error.message), error);
  return (data ?? []) as unknown as TreeCategory[];
}

/** The board: every live dish with its count and state, from three reads that run together. */
export async function fetchSoldOutBoard(): Promise<SoldOutBoard> {
  const [categories, stock, time] = await Promise.all([fetchCategoryTree(), fetchStock(), fetchMenuTime()]);
  const counts = new Map(stock.map((s) => [s.menu_item_id, s]));
  const dishes: DishInput[] = [];
  for (const category of categories) {
    if (category.deleted_at) continue;
    for (const sub of category.subcategories ?? []) {
      if (sub.deleted_at) continue;
      for (const item of sub.menu_items ?? []) {
        if (item.deleted_at) continue;
        const s = counts.get(item.id);
        dishes.push({
          id: item.id,
          name: item.name,
          categoryId: category.id,
          categoryName: category.name,
          order: [category.sort_order, sub.sort_order, item.sort_order],
          isAvailable: item.is_available,
          unavailableUntil: item.unavailable_until,
          stock: s ? { remaining: s.remaining, closedByStock: s.closed_by_stock, lowThreshold: s.low_threshold } : null,
        });
      }
    }
  }
  const hours: Record<string, string | null> = {};
  for (const item of time?.items ?? []) {
    if (item.reason === 'daypart') hours[item.menu_item_id] = item.available_from;
  }
  return {
    venueId: time?.venue_id ?? null,
    dishes,
    stockOn: time?.stock_enabled ?? true,
    dailyMenu: (time?.daily_menu?.entries ?? []).map((e) => e.menu_item_id),
    hours,
    timeZone: time?.time_zone ?? TIME_ZONE,
    skewMs: time?.now ? Date.parse(time.now) - Date.now() : 0,
  };
}

/** The sheet's context for one dish (what guest_get_menu_time adds to its columns). */
export function contextFor(board: SoldOutBoard, dishId: string): DishContext {
  return {
    hours: Object.prototype.hasOwnProperty.call(board.hours, dishId) ? { from: board.hours[dishId] } : null,
    dailyMenu: board.dailyMenu.includes(dishId),
    stockOn: board.stockOn,
  };
}

/** The restaurant's clock as the board reads it: this device's time, corrected by the server's. */
export const clockFor = (board: SoldOutBoard, nowMs: number): Clock => makeClock(new Date(nowMs + board.skewMs), board.timeZone);

/** The board, refreshed on open, on focus, and every 30 s while open. */
export function useSoldOutBoard(enabled: boolean) {
  return useQuery({
    queryKey: SOLD_OUT_BOARD_KEY,
    queryFn: fetchSoldOutBoard,
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: enabled ? SOLD_OUT_REFRESH_MS : false,
    retry: 1,
  });
}

// ------------------------------------------------------------------ actions

/** A change on its way to the server, or failed and waiting for "Try again". `id` is its idempotency key. */
export interface TrackedChange {
  id: IdempotencyKey;
  menuItemId: string;
  change: DishChange;
  status: 'pending' | 'failed';
  error: string | null;
  attempt: number;
}

export interface SoldOutActions {
  tracked: TrackedChange[];
  /** 86 a dish until `until`: service, day, tomorrow, or manual (until I switch it back on). */
  eightySix: (menuItemId: string, until: Exclude<SoldOutUntil, 'on'>) => void;
  backOn: (menuItemId: string) => void;
  step: (menuItemId: string, delta: number) => void;
  retry: (id: string) => void;
  dismiss: (id: string) => void;
}

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/** The board after one change was saved: the server's answer replaces the sheet's guess. */
function settleBoard(board: SoldOutBoard, change: TrackedChange, server: { until: string | null } | ServerStock, now: Date): SoldOutBoard {
  return {
    ...board,
    dishes: board.dishes.map((d) => (d.id === change.menuItemId ? settleDish(d, change.change, server, now) : d)),
  };
}

/**
 * The sheet's changes. `tracked` is what is on its way or failed; the functions
 * are stable for the life of the component, so a sheet that is closed while a
 * change is still on its way still hears how it ended when it is reopened.
 */
export function useSoldOutActions(): SoldOutActions {
  const queryClient = useQueryClient();
  const [tracked, setTracked] = useState<TrackedChange[]>([]);
  const items = useRef<TrackedChange[]>([]);
  const queues = useRef(new Map<string, Promise<void>>());

  const actions = useMemo(() => {
    const commit = (next: TrackedChange[]) => {
      items.current = next;
      setTracked(next);
    };
    const patch = (id: string, change: Partial<TrackedChange>) => {
      commit(items.current.map((t) => (t.id === id ? { ...t, ...change } : t)));
    };

    async function perform(item: TrackedChange): Promise<void> {
      try {
        const server: { until: string | null } | ServerStock = item.change.type === 'stock'
          ? await adjustStock(item.menuItemId, item.change.delta, item.id)
          : await setItemAvailability(item.menuItemId, item.change.until, item.id);
        await queryClient.cancelQueries({ queryKey: SOLD_OUT_BOARD_KEY });
        queryClient.setQueryData<SoldOutBoard>(SOLD_OUT_BOARD_KEY, (board) => (board ? settleBoard(board, item, server, new Date()) : board));
        commit(items.current.filter((t) => t.id !== item.id));
        void queryClient.invalidateQueries({ queryKey: SOLD_OUT_BOARD_KEY });
      } catch (error) {
        if (isRetryableError(error) && item.attempt < RETRY_DELAYS_MS.length) {
          // Still pending: the row says "Saving…" until the last attempt has failed.
          patch(item.id, { attempt: item.attempt + 1 });
          await wait(RETRY_DELAYS_MS[item.attempt]);
          return perform({ ...item, attempt: item.attempt + 1 });
        }
        patch(item.id, { status: 'failed', error: errorText(error) });
      }
    }

    /** Changes to one dish run one after another, in the order they were tapped. */
    function enqueue(item: TrackedChange) {
      const previous = queues.current.get(item.menuItemId) ?? Promise.resolve();
      queues.current.set(item.menuItemId, previous.catch(() => undefined).then(() => perform(item)));
    }

    const start = (menuItemId: string, change: DishChange) => {
      const item: TrackedChange = { id: newIdempotencyKey(), menuItemId, change, status: 'pending', error: null, attempt: 0 };
      commit([...items.current, item]);
      enqueue(item);
    };

    return {
      eightySix: (menuItemId: string, until: Exclude<SoldOutUntil, 'on'>) => start(menuItemId, { type: 'until', until }),
      backOn: (menuItemId: string) => start(menuItemId, { type: 'until', until: 'on' }),
      step: (menuItemId: string, delta: number) => start(menuItemId, { type: 'stock', delta }),
      retry: (id: string) => {
        const item = items.current.find((t) => t.id === id);
        if (!item) return;
        // The same key: if the first attempt did reach the server, this replays its answer.
        const again: TrackedChange = { ...item, status: 'pending', error: null, attempt: 0 };
        commit(items.current.map((t) => (t.id === id ? again : t)));
        enqueue(again);
      },
      dismiss: (id: string) => commit(items.current.filter((t) => t.id !== id)),
    };
  }, [queryClient]);

  return { tracked, ...actions };
}
