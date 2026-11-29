/**
 * @vitest-environment node
 *
 * Every table states its access explicitly.
 *
 * A Supabase project may or may not grant new `public` tables to its API
 * roles by default, so no table may rely on either. On the schema the
 * migrations build, every table has row level security and is granted to
 * the server role, and nothing is granted to PUBLIC; whatever a table grants
 * anon/authenticated must match its policies, which the behaviour tests cover.
 *
 * A migration written after the baseline states the same in its own file:
 * row level security on, revoked from PUBLIC, granted to service_role.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase } from '../../scripts/db-harness.mjs';

const DIR = path.join(__dirname, '..', 'migrations');
// The squashed schema; the rule below is for every file after it.
const BASELINE = '20261201000000_baseline.sql';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

describe('migration grants', () => {
  it('every table in the schema has row level security, is the server role\'s and is not PUBLIC\'s', async () => {
    const db = await createTestDatabase({ quiet: true });
    const { rows } = await db.query<{ t: string; rls: boolean; server: boolean; public_grants: number }>(
      `SELECT c.relname AS t, c.relrowsecurity AS rls,
              has_table_privilege('service_role', c.oid, 'SELECT, INSERT, UPDATE, DELETE') AS server,
              (SELECT count(*)::int FROM aclexplode(COALESCE(c.relacl, acldefault('r', c.relowner))) a WHERE a.grantee = 0) AS public_grants
         FROM pg_class c
        WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
        ORDER BY 1`);
    expect(rows.length).toBeGreaterThan(50);
    expect(rows.filter((r) => !r.rls).map((r) => r.t)).toEqual([]);
    expect(rows.filter((r) => !r.server).map((r) => r.t)).toEqual([]);
    expect(rows.filter((r) => r.public_grants > 0).map((r) => r.t)).toEqual([]);
    await db.close();
  }, 120_000);

  it('every table created after the baseline states its access in its own file', () => {
    const problems: string[] = [];
    for (const file of readdirSync(DIR).filter((f) => f.endsWith('.sql') && f > BASELINE).sort()) {
      const sql = readFileSync(path.join(DIR, file), 'utf8');
      for (const m of sql.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(?:public\.)?([a-z_]+)/gi)) {
        const name = `(?:public\\.)?${esc(m[1])}\\b`;
        if (!new RegExp(`ALTER TABLE (?:IF EXISTS )?${name}[^;]*ENABLE ROW LEVEL SECURITY`, 'i').test(sql)) problems.push(`${file}: ${m[1]} has no row level security`);
        if (!new RegExp(`REVOKE [^;]* ON (?:TABLE )?${name}[^;]* FROM [^;]*PUBLIC`, 'i').test(sql)) problems.push(`${file}: ${m[1]} is not revoked from PUBLIC`);
        if (!new RegExp(`GRANT [^;]* ON (?:TABLE )?${name}[^;]* TO [^;]*service_role`, 'i').test(sql)) problems.push(`${file}: ${m[1]} is not granted to service_role`);
      }
    }
    expect(problems).toEqual([]);
  });
});
