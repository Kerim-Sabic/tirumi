/**
 * Feature switches: typed calls to admin_get_features() and admin_set_feature()
 * (supabase/migrations/20261217000200_feature_switches.sql) and their hooks.
 *
 * One idempotency key per tap (docs/architecture/phase1.md 2.9): the caller
 * makes it when the admin taps and passes the same key again on "Try again",
 * so a switch that did reach the server is not switched twice. A dropped
 * connection is retried automatically with that same key.
 */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { newIdempotencyKey } from '@/contracts/idempotency';
import type { FeatureList, SetFeatureResult } from './model';

export const VENUE_FEATURE_KEYS = {
  all: ['venue-features'] as const,
};

/**
 * What else reads a switch, refreshed after one changes: D's menu state (the
 * notices on Menu times and Stock), the till's settings, the guest list's
 * overview and the connections page.
 */
const READERS: readonly (readonly unknown[])[] = [
  VENUE_FEATURE_KEYS.all, ['menu-time'], ['till', 'settings'], ['crm', 'overview'], ['connectors', 'overview'],
];

export function refreshFeatureReaders(client: QueryClient): Promise<unknown> {
  return Promise.all(READERS.map((queryKey) => client.invalidateQueries({ queryKey })));
}

function check<T>(data: unknown, error: { message: string; code?: string; details?: string | null } | null): T {
  if (error) throw Object.assign(new Error(error.message), error);
  return data as T;
}

/** Every feature the Features page shows, for the restaurant this request is for. Admins only. */
export async function fetchFeatures(): Promise<FeatureList> {
  const { data, error } = await supabase.rpc('admin_get_features');
  return check<FeatureList>(data, error);
}

/** Switch one feature on or off. Admins only; locked features and unknown names are refused by the server. */
export async function setFeature(feature: string, enabled: boolean, idempotencyKey: string): Promise<SetFeatureResult> {
  const { data, error } = await supabase.rpc('admin_set_feature', {
    _feature: feature, _enabled: enabled, _idempotency_key: idempotencyKey,
  });
  return check<SetFeatureResult>(data, error);
}

export function useFeatures(enabled = true) {
  return useQuery({ queryKey: VENUE_FEATURE_KEYS.all, queryFn: fetchFeatures, enabled, staleTime: 15_000 });
}

export interface SwitchVars { feature: string; enabled: boolean; idempotencyKey?: string }

/**
 * Switch a feature. `idempotencyKey`: the key of the tap being retried; a new
 * one is made when it is left out. Settles by refreshing every reader of a switch.
 */
export function useSetFeature() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: (v: Required<SwitchVars>) => setFeature(v.feature, v.enabled, v.idempotencyKey),
    // Only a dropped connection is worth repeating; the key makes it safe.
    retry: (count, error) => count < 2 && /fetch|network|timeout/i.test((error as Error)?.message ?? ''),
    onSettled: () => refreshFeatureReaders(client),
  });
  const withKey = (v: SwitchVars): Required<SwitchVars> => ({ ...v, idempotencyKey: v.idempotencyKey ?? newIdempotencyKey() });
  return {
    ...mutation,
    mutateAsync: (v: SwitchVars) => mutation.mutateAsync(withKey(v)),
  };
}
