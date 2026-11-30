/**
 * @vitest-environment node
 *
 * UX round 2 (20261222000100_ux_first_phone.sql): the menu opens without a name. A phone that
 * scans a table the waiter opened, with no phone at it yet, is told so by guest_inspect_table
 * ('first_phone'), joins with no name and is let in at once; its name, given at its first send,
 * then renames the table's session (guest_start_table_session as its host). Every other phone
 * still asks to join, by name.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';
import { seedFixtureVenues } from './harness/fixture-menu';

type Db = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
};
let db: Db;

const VENUE = 'a5000000-0000-4000-8000-000000000001';
const WAITER = '22222222-2222-2222-2222-222222222222';
const WAITER_ROW = 'f0000000-0000-0000-0000-000000000001';
const T7 = 'dddddddd-0000-0000-0000-000000000007';
const T8 = 'dddddddd-0000-0000-0000-000000000008';

let n = 0;
const key = () => `key-ux-${(++n).toString().padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;

async function as<T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = []): Promise<T> {
  await actAs(db, user);
  try {
    const { rows } = await db.query<{ r: T }>(sql, params);
    return rows[0]?.r;
  } finally {
    await actAs(db, null);
  }
}
type Inspect = { status: string; session_id?: string; first_phone?: boolean; guest_name?: string };
const inspect = (table: number, client: string) =>
  as<Inspect>(null, `SELECT public.guest_inspect_table($1, $2, $3) AS r`, [table, `sticker-${table}`, client]);

async function seed() {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.financial_ctx', 'on', false);
    TRUNCATE public.payment_allocations, public.payments, public.shifts, public.check_adjustments,
             public.domain_events, public.idempotency_keys, public.venue_features, public.staff_permissions,
             public.audit_log, public.order_ticket_events, public.order_items, public.orders,
             public.session_cart_lines, public.session_cart_state, public.session_cart_holds,
             public.session_join_requests, public.bill_requests, public.table_sessions, public.tables,
             public.order_code_counters, public.waiters
      RESTART IDENTITY CASCADE;
    SELECT set_config('tirumi.financial_ctx', '', false);
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    INSERT INTO auth.users(id, email) VALUES ('${WAITER}', 'amra@zelenabasta.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES ('${WAITER}', 'staff', '${VENUE}');
    INSERT INTO public.waiters(id, user_id, display_name, venue_id) VALUES ('${WAITER_ROW}', '${WAITER}', 'Amra', '${VENUE}');
    INSERT INTO public.tables(id, table_number, qr_token, venue_id) VALUES
      ('${T7}', 7, 'sticker-7', '${VENUE}'), ('${T8}', 8, 'sticker-8', '${VENUE}');
  `);
}

beforeAll(async () => {
  db = (await createTestDatabase({ quiet: true })) as unknown as Db;
  await seedFixtureVenues(db);
}, 240_000);
afterAll(async () => { await db?.close(); });
beforeEach(seed);

describe('guest_inspect_table: first_phone', () => {
  it('a free table is empty; a table a phone opened without a name keeps the placeholder and asks the next phone to join', async () => {
    expect(await inspect(7, 'phone-a')).toEqual({ status: 'empty' });
    const opened = await as<{ status: string; session_id: string; guest_name: string }>(
      null, `SELECT public.guest_start_table_session(7, 'sticker-7', 'phone-a', '') AS r`);
    expect(opened).toMatchObject({ status: 'created', guest_name: 'Guest' });

    const next = await inspect(7, 'phone-b');
    expect(next).toMatchObject({ status: 'join_required', session_id: opened.session_id, first_phone: false });
    // The first phone, back again: still its own table.
    expect(await inspect(7, 'phone-a')).toMatchObject({ status: 'returning', role: 'host' });
  });

  it('the name given at the first send renames the session of the phone that opened it, and nobody else\'s', async () => {
    const opened = await as<{ session_id: string }>(null, `SELECT public.guest_start_table_session(7, 'sticker-7', 'phone-a', '') AS r`);
    const renamed = await as<{ status: string; guest_name: string }>(null, `SELECT public.guest_start_table_session(7, 'sticker-7', 'phone-a', 'Lejla') AS r`);
    expect(renamed).toMatchObject({ status: 'returning', guest_name: 'Lejla' });
    // Another phone cannot rename it: it is asked to join instead.
    const other = await as<{ status: string }>(null, `SELECT public.guest_start_table_session(7, 'sticker-7', 'phone-b', 'Mallory') AS r`);
    expect(other.status).toBe('join_required');
    const { rows } = await db.query<{ guest_name: string }>(`SELECT guest_name FROM public.table_sessions WHERE id = $1`, [opened.session_id]);
    expect(rows[0].guest_name).toBe('Lejla');
  });

  it('a table the waiter opened, with no phone yet: first_phone, joined with no name and let in at once; then the next phone waits', async () => {
    const check = await as<{ check_id: string }>(WAITER, `SELECT public.staff_open_check($1, 2, $2) AS r`, [T8, key()]);
    expect(await inspect(8, 'phone-new')).toMatchObject({ status: 'join_required', session_id: check.check_id, first_phone: true });

    const join = await as<{ status: string; session_token: string; guest_name: string }>(
      null, `SELECT public.guest_request_join(8, 'sticker-8', 'phone-new', '') AS r`);
    expect(join).toMatchObject({ status: 'approved', guest_name: 'Guest' });
    expect(join.session_token).toBeTruthy();

    // Its name at its first send renames the check (it is now the table's first phone).
    await as(null, `SELECT public.guest_start_table_session(8, 'sticker-8', 'phone-new', 'Emir') AS r`);
    const { rows } = await db.query<{ guest_name: string; host_client_id: string }>(
      `SELECT guest_name, host_client_id FROM public.table_sessions WHERE id = $1`, [check.check_id]);
    expect(rows[0]).toEqual({ guest_name: 'Emir', host_client_id: 'phone-new' });

    // From here the table has a phone: the next one is asked to join, by name.
    expect(await inspect(8, 'phone-late')).toMatchObject({ status: 'join_required', first_phone: false });
  });
});
