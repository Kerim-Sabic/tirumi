/**
 * Demo seed for phase-1 workstream "till" (docs/architecture/phase1.md 2.12).
 * Casa Demo's drawer is open: a shift with a 100.00 float, started at the
 * beginning of service, so the till shows a live shift, the X report has a
 * float to count from and payments taken in the demo land on it.
 * Idempotent: one open shift at most, never a second one on keepAlive.
 * The 'till' flag stays off (the demo's history was paid without shifts).
 */
import type { SqlDb } from '../../backend/types';
import { RESTAURANT } from '../../brand';

export async function seedTill(db: SqlDb, now: Date): Promise<void> {
  const venue = RESTAURANT.dbId;
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM public.shifts WHERE venue_id = $1::text::uuid AND status = 'open'`, [venue]);
  if (rows[0]?.n) return;
  const openedAt = new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString();
  await db.query(
    `SELECT set_config('tirumi.financial_ctx', 'on', false);`,
  );
  try {
    await db.query(
      `INSERT INTO public.shifts(venue_id, register_name, opened_at, opening_float_minor, idempotency_key)
       VALUES ($1::text::uuid, 'main', $2::text::timestamptz, 10000, $3)
       ON CONFLICT DO NOTHING`,
      [venue, openedAt, `demo-shift-${openedAt.slice(0, 10)}`],
    );
  } finally {
    await db.query(`SELECT set_config('tirumi.financial_ctx', '', false)`);
  }
}
