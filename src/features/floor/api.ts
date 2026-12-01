/**
 * The floor plan's data: where each table stands (read by every staff screen) and the one call that saves a plan
 * (a manager, from Admin → Tables → Floor plan). The plan changes between services, not during one, so it is read with
 * the screens' other once-a-minute data and when a screen comes back to the foreground; nothing here polls.
 */
import { useCallback, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { diningTables } from '@/lib/dining-tables';
import { newIdempotencyKey } from '@/contracts/idempotency';
import { useStaffRefresh } from '@/lib/realtime';
import { buildPlan, hasDrawnPlan, planPayload, type Draft, type PlanSection, type RawItem, type RawSection, type RawTable } from './model';

export const FLOOR_KEYS = { plan: ['floor', 'plan'] as const };

async function fetchPlanRows(): Promise<{ sections: RawSection[]; tables: RawTable[]; items: RawItem[] }> {
  const [s, t, i] = await Promise.all([
    supabase.from('sections').select('id, name, color, sort_order, plan_cols, plan_rows').order('sort_order'),
    diningTables('id, table_number, section_id, seats, plan_x, plan_y, plan_w, plan_h, plan_shape').order('table_number'),
    supabase.from('floor_plan_items').select('id, section_id, kind, x, y, w, h, label, sort_order').order('sort_order'),
  ]);
  if (s.error) throw s.error;
  if (t.error) throw t.error;
  if (i.error) throw i.error;
  return { sections: (s.data ?? []) as RawSection[], tables: (t.data ?? []) as unknown as RawTable[], items: (i.data ?? []) as RawItem[] };
}

/**
 * The plan of every section. Loaded once and kept for 30 seconds; read again when the screen comes back to the
 * foreground, when the phone is online again, and on the staff channel's slow safety check, the refresh every staff
 * screen already has.
 */
export function useFloorPlan() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: FLOOR_KEYS.plan, queryFn: fetchPlanRows, staleTime: 30_000, refetchOnWindowFocus: true, refetchOnReconnect: true,
  });
  useStaffRefresh(useCallback((reason) => {
    if (reason !== 'poll') void qc.invalidateQueries({ queryKey: FLOOR_KEYS.plan });
  }, [qc]));
  // The query cache is cleared when the restaurant is resolved (and may be when it changes): keep what was read, so a screen
  // that has the plan does not go blank, and the editor does not lose the room a manager is drawing.
  const last = useRef<typeof query.data>(undefined);
  if (query.data !== undefined) last.current = query.data;
  const data = query.data ?? last.current;
  const sections = useMemo<PlanSection[]>(
    () => (data ? buildPlan(data.sections, data.tables, data.items) : []),
    [data],
  );
  /** Every section, empty ones too: what the editor draws. */
  const allSections = useMemo<PlanSection[]>(
    () => (data ? buildPlan(data.sections, data.tables, data.items, true) : []),
    [data],
  );
  // A failed re-read keeps what was read before: a screen that has the plan keeps drawing it (the editor must not lose a manager's work).
  return { sections, allSections, loaded: data !== undefined, isError: query.isError && data === undefined, hasDrawn: hasDrawnPlan(sections), refetch: query.refetch };
}

/** Saves one section's plan. A manager only; the database checks it, and refuses what does not fit. */
export async function saveFloorPlan(sectionId: string, draft: Draft, key: string = newIdempotencyKey()): Promise<void> {
  const call = supabase.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  const { error } = await call.call(supabase, 'admin_save_floor_plan', { _section_id: sectionId, _plan: planPayload(draft), _idempotency_key: key });
  if (error) throw new Error(error.message);
}
