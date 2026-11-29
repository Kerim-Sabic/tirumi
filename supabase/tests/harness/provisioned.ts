/**
 * A database as a brand-new project has it, for the provisioning tests: the
 * migrations applied to an empty PostgreSQL, with the grants a Supabase
 * project gives its API roles (so "as a guest" means the anon role and row
 * level security, as on the real thing), then the tools to set it up as a
 * pack and to look at what is in it.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import type { RestaurantPack } from '../../../restaurants/types';
import type { PackSetup } from '../../../restaurants/types-data';
import { provisioningSql, type ProvisionInput } from '../../../scripts/provision/sql';

const ROOT = path.join(__dirname, '..', '..', '..');
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');

export type Db = PGlite;

/** The schema, as `supabase db push` leaves a new project. */
export async function newProjectDatabase(): Promise<Db> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.waitReady;
  await db.exec(read('supabase/tests/harness/00_shim.sql'));
  // What a Supabase project grants its API roles before any migration runs (the demo database does the same).
  await db.exec(read('src/demo/backend/sql/pre.sql'));
  const dir = path.join(ROOT, 'supabase', 'migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(path.join(dir, file), 'utf8');
    if (!sql.trim()) continue;
    try {
      await db.exec(sql);
    } catch (error) {
      throw new Error(`migration ${file} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return db;
}

/** Sets the database up as a pack with the script as it is generated: one statement, all of it or none of it. */
export async function provision(db: Db, pack: RestaurantPack, setup: PackSetup, options: Partial<Omit<ProvisionInput, 'pack' | 'setup'>> = {}): Promise<void> {
  await db.exec(provisioningSql({ pack, setup, projectUrl: null, ...options }).sql);
}

/** Every row of every table in `public`, as text, in a fixed order: two of these are equal when nothing changed. */
export async function everything(db: Db): Promise<Record<string, string[]>> {
  const tables = await db.query<{ t: string }>(
    `SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`);
  const out: Record<string, string[]> = {};
  for (const { t } of tables.rows) {
    const { rows } = await db.query<{ r: string }>(`SELECT to_jsonb(x)::text AS r FROM public."${t}" x ORDER BY 1`);
    out[t] = rows.map((row) => row.r);
  }
  const code = await db.query<{ r: string }>(
    `SELECT p.proname || ': ' || p.prosrc AS r FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' ORDER BY p.proname, p.oid`);
  out['(functions)'] = code.rows.map((row) => row.r);
  const defaults = await db.query<{ r: string }>(
    `SELECT table_name || '.' || column_name || ' = ' || column_default AS r FROM information_schema.columns
      WHERE table_schema = 'public' AND column_default IS NOT NULL ORDER BY 1`);
  out['(defaults)'] = defaults.rows.map((row) => row.r);
  return out;
}

/** Runs `work` as a guest who has not signed in: the anon role, with the page's venue in the request. */
export async function asGuest<T>(db: Db, venueSlug: string, work: () => Promise<T>): Promise<T> {
  await db.query(`SELECT set_config('request.headers', $1, false), set_config('request.jwt.claim.sub', '', false)`, [JSON.stringify({ 'x-venue': venueSlug })]);
  await db.exec('SET ROLE anon');
  try {
    return await work();
  } finally {
    await db.exec('RESET ROLE');
    await db.query(`SELECT set_config('request.headers', '', false)`);
  }
}

/** Runs `work` as a signed-in member of staff. */
export async function asStaff<T>(db: Db, userId: string, venueSlug: string, work: () => Promise<T>): Promise<T> {
  await db.query(`SELECT set_config('request.headers', $1, false), set_config('request.jwt.claim.sub', $2, false)`, [JSON.stringify({ 'x-venue': venueSlug }), userId]);
  await db.exec('SET ROLE authenticated');
  try {
    return await work();
  } finally {
    await db.exec('RESET ROLE');
    await db.query(`SELECT set_config('request.headers', '', false), set_config('request.jwt.claim.sub', '', false)`);
  }
}
