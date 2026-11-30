/**
 * @vitest-environment node
 *
 * The migrations apply without superuser rights.
 *
 * The test database runs every migration as a superuser; Supabase's
 * `postgres` role, which `supabase db push` applies migrations as, is not
 * one. (A function attribute such as `SET tirumi.scheduled_job = 'on'`, for
 * one, needs a superuser.) Here an empty database is handed to an ordinary
 * role that owns `public`, the realtime publication and the storage tables,
 * as `postgres` may change them on Supabase; the migrations are then applied
 * as that role, and the scheduler's entry points run as it, the way pg_cron
 * runs them.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, migrationFiles } from '../../scripts/db-harness.mjs';
import { HAND_OVER } from './harness/hand-over';

const FILES = migrationFiles() as string[];
const read = (file: string) => readFileSync(path.join(__dirname, '..', 'migrations', file), 'utf8');

describe('migration privileges', () => {
  it('applies every migration as an owner without superuser rights', async () => {
    // Nothing applied yet: only the stand-in for what Supabase provides.
    const db = await createTestDatabase({ quiet: true, until: FILES[0] });
    await db.exec(HAND_OVER);
    await db.exec(`
      ALTER PUBLICATION supabase_realtime OWNER TO migrator;
      ALTER TABLE storage.objects OWNER TO migrator;
      ALTER TABLE storage.buckets OWNER TO migrator;
    `);
    await db.exec('SET ROLE migrator');
    const { rows: who } = await db.query<{ su: boolean }>(
      `SELECT rolsuper AS su FROM pg_roles WHERE rolname = current_user`);
    expect(who[0].su).toBe(false);

    let failed: string | null = null;
    for (const file of FILES) {
      try {
        await db.exec(read(file));
      } catch (error) {
        failed = `${file}: ${(error as Error).message}`;
        break;
      }
    }
    expect(failed).toBeNull();

    const { rows: built } = await db.query<{ tables: number; owner: string }>(
      `SELECT count(*)::int AS tables, min(pg_get_userbyid(relowner)) AS owner FROM pg_class
        WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'`);
    expect(built[0].tables).toBeGreaterThan(50);
    expect(built[0].owner).toBe('migrator');

    // pg_cron runs the entry points as that same ordinary role.
    for (const entry of ['run_scheduled_maintenance', 'run_scheduled_learning_refresh', 'run_scheduled_table_close',
      'run_scheduled_reservation_sweep', 'run_scheduled_reco_measuring', 'run_scheduled_legal_retention']) {
      await db.query(`SELECT public.${entry}() AS r`);
      const { rows: mark } = await db.query<{ v: string | null }>(
        `SELECT current_setting('tirumi.scheduled_job', true) AS v`);
      expect(mark[0].v ?? '').not.toBe('on');
    }
    await db.close();
  }, 240_000);

  // pg_get_functiondef() raises on aggregates, and a live planner evaluated a
  // WHERE condition on all of pg_proc before the schema filter: a check
  // stopped on "array_agg is an aggregate function". The test database plans
  // it the other way, so only a rule catches it: match on prosrc in filters,
  // and call pg_get_functiondef() only on rows already chosen.
  it('never calls pg_get_functiondef() inside a filter', () => {
    const problems: string[] = [];
    for (const file of FILES) {
      const sql = read(file).replace(/--[^\n]*/g, '');
      const lines = sql.split('\n');
      lines.forEach((line, i) => {
        if (/\b(WHERE|AND|OR|ON)\s+(NOT\s+)?(position\([^)]*\bin\s+)?pg_get_functiondef\(/i.test(line)
          || /pg_get_functiondef\([^)]*\)\s*(NOT\s+)?(LIKE|ILIKE|~|=|<>)/i.test(line)) {
          problems.push(`${file}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(problems).toEqual([]);
  });
});
