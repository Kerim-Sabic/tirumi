/**
 * Onboarding's calls: typed wrappers over the RPCs of supabase/migrations/20261219000100_onboarding.sql and
 * react-query hooks for the screens. Writes take one idempotency key per user action (docs/architecture/phase1.md
 * 2.9): a retry of the same action reuses it, so a second tap or a lost answer never imports twice.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { diningTables } from '@/lib/dining-tables';
import type { Json } from '@/integrations/supabase/types';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { shownVenueSlug } from '@/lib/current-venue';
import type { ExistingMenu } from './import/review';
import type { ImportPayload } from './import/review';
import { priceToMinor } from './import/money';

export const ONBOARDING_KEYS = {
  state: ['onboarding', 'state'] as const,
  menu: ['onboarding', 'existing-menu'] as const,
};

interface RpcError { message: string; code?: string; details?: string | null }

function check<T>(data: unknown, error: RpcError | null): T {
  if (error) throw Object.assign(new Error(error.message), error);
  return data as T;
}

/** The sentence for an error, in the owner's words. */
export function errorText(error: unknown): string {
  const message = (error as { message?: string } | null)?.message ?? '';
  if (/insufficient_privilege|Only a manager/i.test(message)) return 'Only a manager of this restaurant can do this.';
  if (/before the first order/i.test(message)) return 'The menu can only be replaced before the first order. Add to it instead.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return 'The connection dropped. Nothing was changed: try again.';
  return message || 'Something went wrong. Nothing was changed: try again.';
}

// --------------------------------------------------------------------------------------- the state

export interface OnboardingState {
  venue: { id: string; name: string; slug: string; is_live: boolean; currency: string };
  counts: {
    categories: number; items: number; items_available: number; tables: number; sections: number;
    waiters: number; waiters_with_pin: number; printers: number; printers_seen: number; orders: number;
  };
  settings: { print_header: string; service_open: string | null; service_close: string | null; ordering_enabled: boolean };
  state: {
    marks: Record<string, string>;
    test_started_at: string | null; test_seen_at: string | null; test_cleared_at: string | null; live_at: string | null;
    test_table: { id: string; number: number; qr_token: string } | null;
  };
  test_order: { id: string; code: string | null; status: string; created_at: string; released_to_kitchen_at: string | null; total: number | null; has_ticket: boolean } | null;
}

export async function fetchOnboarding(): Promise<OnboardingState> {
  const { data, error } = await supabase.rpc('admin_get_onboarding');
  const state = check<OnboardingState>(data, error);
  // Anything but the checklist's own answer (a server that has not got the function yet) is an error, not an empty state.
  if (!state || typeof state !== 'object' || !state.venue || !state.counts || !state.state) throw new Error('The setup checklist is not available on this server yet.');
  return state;
}

/** The checklist's state; while a test order is open it is read every few seconds so the step turns green by itself. */
export function useOnboarding(options: { enabled?: boolean; poll?: boolean } = {}) {
  return useQuery({
    queryKey: ONBOARDING_KEYS.state,
    queryFn: fetchOnboarding,
    enabled: options.enabled ?? true,
    refetchInterval: options.poll ? 4000 : false,
    staleTime: 5000,
  });
}

// ------------------------------------------------------------------------------ what is on the menu

/** The restaurant's menu as the review needs it: what a dish is called, what it costs, and the categories. */
export async function fetchExistingMenu(): Promise<ExistingMenu> {
  const [cats, subs, items] = await Promise.all([
    supabase.from('categories').select('id, name, name_bs').is('deleted_at', null),
    supabase.from('subcategories').select('category_id, name, name_bs').is('deleted_at', null),
    supabase.from('menu_items').select('name, price').is('deleted_at', null),
  ]);
  for (const r of [cats, subs, items]) if (r.error) throw r.error;
  const sections = subs.data ?? [];
  return {
    categories: (cats.data ?? []).map((c) => ({
      name: c.name, name_bs: c.name_bs,
      sections: sections.filter((s) => s.category_id === c.id).map((s) => ({ name: s.name, name_bs: s.name_bs })),
    })),
    dishes: (items.data ?? []).map((i) => ({ name: i.name, price_minor: priceToMinor(i.price) })),
  };
}

export function useExistingMenu(enabled = true) {
  return useQuery({ queryKey: ONBOARDING_KEYS.menu, queryFn: fetchExistingMenu, enabled, staleTime: 0 });
}

// ------------------------------------------------------------------------------------------ writes

export interface ImportResult {
  import_id: string; mode: 'add' | 'replace'; source: string;
  categories_created: number; sections_created: number; items_created: number; items_updated: number; items_skipped: number;
  replaced: { categories: number; items: number };
  replayed?: boolean;
}

export async function importMenu(payload: ImportPayload, mode: 'add' | 'replace', key: string): Promise<ImportResult> {
  const { data, error } = await supabase.rpc('admin_import_menu', { _payload: payload as unknown as Json, _mode: mode, _idempotency_key: key });
  return check<ImportResult>(data, error);
}

/**
 * The import. The key is made once per press of "Import" and kept in the mutation's variables, so react-query's
 * retries (and a second tap while the first is in flight) send the same key and cannot import twice.
 */
export function useImportMenu() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { payload: ImportPayload; mode: 'add' | 'replace'; key?: string }) => importMenu(v.payload, v.mode, v.key ?? newIdempotencyKey()),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ONBOARDING_KEYS.state });
      void qc.invalidateQueries({ queryKey: ONBOARDING_KEYS.menu });
      // The menu editor and the guests' menu read the same tables.
      void qc.invalidateQueries({ queryKey: ['menu'] });
    },
  });
}

/** Fills the other menu languages with the editor's own translate-menu (machine translations, marked as such by the function). */
export async function translateMenu(): Promise<{ message?: string; count?: number }> {
  const { data, error } = await supabase.functions.invoke<{ message?: string; count?: number }>('translate-menu', { body: { force: false, venue: shownVenueSlug() } });
  if (error) throw error;
  return data ?? {};
}

export type MarkStep = 'qr' | 'screens';

export function useOnboardingMutations() {
  const qc = useQueryClient();
  const done = () => { void qc.invalidateQueries({ queryKey: ONBOARDING_KEYS.state }); };
  const rpc = async <T,>(fn: 'admin_onboarding_mark' | 'admin_onboarding_test_start' | 'admin_onboarding_test_finish' | 'admin_onboarding_test_seen' | 'admin_go_live', args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await supabase.rpc(fn as never, args as never);
    return check<T>(data, error);
  };
  return {
    mark: useMutation({
      mutationFn: (v: { step: MarkStep; done?: boolean; key?: string }) =>
        rpc<{ marks: Record<string, string> }>('admin_onboarding_mark', { _step: v.step, _done: v.done ?? true, _idempotency_key: v.key ?? newIdempotencyKey() }),
      onSuccess: done,
    }),
    startTest: useMutation({
      mutationFn: (key?: string) => rpc<{ table_id: string; table_number: number; qr_token: string }>('admin_onboarding_test_start', { _idempotency_key: key ?? newIdempotencyKey() }),
      onSuccess: done,
    }),
    finishTest: useMutation({
      mutationFn: (key?: string) => rpc<{ cancelled: number; seen: boolean }>('admin_onboarding_test_finish', { _idempotency_key: key ?? newIdempotencyKey() }),
      onSuccess: done,
    }),
    noteSeen: useMutation({
      mutationFn: () => rpc<{ seen: boolean }>('admin_onboarding_test_seen', {}),
      onSuccess: done,
    }),
    goLive: useMutation({
      mutationFn: (key?: string) => rpc<{ is_live: boolean }>('admin_go_live', { _idempotency_key: key ?? newIdempotencyKey() }),
      onSuccess: done,
    }),
  };
}

// ------------------------------------------------------------------------------- tables and sections

/** "Create N tables in this area": the same insert Admin → Tables makes, numbered after the highest table. */
export async function createTables(count: number, areaName?: string): Promise<{ added: number; firstNumber: number }> {
  if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error('Enter a number of tables between 1 and 100.');
  const [{ data: existing, error: tErr }, { data: sections, error: sErr }] = await Promise.all([
    diningTables('table_number'),
    supabase.from('sections').select('id, name, sort_order'),
  ]);
  if (tErr || sErr) throw tErr ?? sErr;
  let sectionId: string | null = null;
  const name = (areaName ?? '').trim();
  if (name) {
    const found = (sections ?? []).find((s) => s.name.trim().toLowerCase() === name.toLowerCase());
    if (found) sectionId = found.id;
    else {
      const { data, error } = await supabase.from('sections').insert({ name, sort_order: (sections ?? []).length }).select('id').single();
      if (error) throw error;
      sectionId = data.id;
    }
  }
  const max = (existing ?? []).reduce((m, t) => Math.max(m, t.table_number), 0);
  const rows = Array.from({ length: count }, (_, i) => ({ table_number: max + 1 + i, ...(sectionId ? { section_id: sectionId } : {}) }));
  const { error } = await supabase.from('tables').insert(rows);
  if (error) throw error;
  return { added: count, firstNumber: max + 1 };
}

export function useCreateTables() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { count: number; area?: string }) => createTables(v.count, v.area),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ONBOARDING_KEYS.state }); },
  });
}
