/**
 * The restaurant's real tables.
 *
 * Take-away keeps its checks on one hidden table of its own (tables.is_takeaway,
 * made by pickup_table(); see supabase/migrations/20261223000200_pickup_polish.sql).
 * It is not a place anyone sits, so it must never turn up in a list of tables,
 * a count of tables, a QR code, the floor, or a report per table. Read tables
 * through `diningTables()`, and filter a list of check sessions with
 * `.eq(TAKEAWAY_FILTER, false)` on a `tables!inner(...)` embed. SQL does the same with
 * `AND NOT is_takeaway` in the functions that list or count tables.
 */
import { supabase } from '@/integrations/supabase/client';

/** The column a session list filters on when it embeds `tables!inner(...)`. */
export const TAKEAWAY_FILTER = 'tables.is_takeaway';

/** `from('tables').select(...)` without the take-away table: the same builder, so `.order()`, `.limit()` and counts chain on. */
export function diningTables<Q extends string = '*'>(
  columns?: Q,
  options?: { head?: boolean; count?: 'exact' | 'planned' | 'estimated' },
) {
  return supabase.from('tables').select(columns, options).eq('is_takeaway', false);
}
