/**
 * @vitest-environment node
 *
 * Storage limitation (BiH ZZLP 12/25 Art 7(1)(e); GDPR Art 5(1)(e)): the
 * name a guest types at the table, a reservation's name, phone and note, and
 * a request to join a table are removed 90 days after the visit
 * (supabase/migrations/20261218000100_legal_retention.sql). The guest privacy
 * notice (src/lib/privacy.ts) promises exactly this, so this test keeps the
 * two honest. The money stays: an order and its total are the restaurant's
 * sales record.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';

type Db = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
};

const VENUE = 'a5000000-0000-4000-8000-000000000001';
const STAFF = '22222222-2222-2222-2222-222222222222';
const TABLE = 'dddddddd-0000-0000-0000-000000000001';
const OLD_SESSION = 'eeeeeeee-0000-0000-0000-000000000001';
const NEW_SESSION = 'eeeeeeee-0000-0000-0000-000000000002';

let db: Db;

async function seed() {
  await actAs(db, null);
  await db.exec(`
    TRUNCATE public.reservations, public.reservation_messages, public.session_join_requests,
             public.order_ticket_events, public.order_items, public.orders,
             public.table_sessions, public.tables, public.order_code_counters
      RESTART IDENTITY CASCADE;
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    INSERT INTO auth.users(id) VALUES ('${STAFF}');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES ('${STAFF}', 'admin', '${VENUE}');
    INSERT INTO public.tables(id, table_number) VALUES ('${TABLE}', 7);
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name, opened_at) VALUES
      ('${OLD_SESSION}', '${TABLE}', 'tok-old', true, 'Amina', now() - interval '120 days'),
      ('${NEW_SESSION}', '${TABLE}', 'tok-new', true, 'Haris', now() - interval '10 days');
  `);
  await db.exec(`ALTER TABLE public.orders DISABLE TRIGGER trg_enforce_order_limits`);
  await db.query(
    `INSERT INTO public.orders(table_session_id, total, tip_amount, status, payment_status, payment_method,
                               guest_name, released_to_kitchen_at, created_at, paid_at)
     VALUES ($1, 24.50, 0, 'served', 'paid', 'cash', 'Amina', now(), now() - interval '120 days', now()),
            ($2, 11.00, 0, 'served', 'paid', 'cash', 'Haris', now(), now() - interval '10 days', now())`,
    [OLD_SESSION, NEW_SESSION]);
  await db.exec(`ALTER TABLE public.orders ENABLE TRIGGER trg_enforce_order_limits`);
  await db.query(
    `INSERT INTO public.session_join_requests(table_session_id, guest_name, client_id, status, created_at)
     VALUES ($1, 'Amina', 'device-old', 'approved', now() - interval '120 days'),
            ($2, 'Haris', 'device-new', 'approved', now() - interval '10 days')`,
    [OLD_SESSION, NEW_SESSION]);
  // Both visits are over: the tables were closed.
  await db.exec(`UPDATE public.table_sessions SET is_active = false, closed_at = opened_at + interval '2 hours'`);
  await db.query(
    `INSERT INTO public.reservations(venue_id, code, token, guest_name, guest_phone, party_size, reserved_for, note, status)
     VALUES ($1, 'R10001', 'tok-r-old', 'Amina Hadžić', '+38761000111', 4, now() - interval '100 days', 'Birthday', 'confirmed'),
            ($1, 'R10002', 'tok-r-new', 'Haris Begić', '+38761000222', 2, now() + interval '3 days', 'Window', 'pending')`,
    [VENUE]);
  await db.query(
    `INSERT INTO public.reservation_messages(venue_id, reservation_id, kind, status, detail)
     SELECT venue_id, id, 'guest_confirmed', 'sent', 'to ' || guest_phone FROM public.reservations`);
}

const sweep = async () =>
  (await db.query<{ r: Record<string, number> }>(`SELECT public.run_scheduled_legal_retention() AS r`)).rows[0].r;

beforeAll(async () => {
  db = (await createTestDatabase({ quiet: true })) as unknown as Db;
}, 120_000);

afterAll(async () => {
  await db?.close();
});

beforeEach(seed);

describe('guest details typed for one visit are removed after 90 days', () => {
  it('keeps them for 90 days', async () => {
    const { rows } = await db.query<{ v: number }>(`SELECT public.legal_retention_days() AS v`);
    expect(rows[0].v).toBe(90);
  });

  it('removes an old order\'s guest name and keeps the order and its money', async () => {
    const r = await sweep();
    expect(r.order_names_removed).toBe(1);
    const { rows } = await db.query<{ guest_name: string | null; total: string; status: string }>(
      `SELECT guest_name, total, status FROM public.orders ORDER BY created_at`);
    expect(rows.map((o) => o.guest_name)).toEqual([null, 'Haris']);
    expect(rows.map((o) => Number(o.total))).toEqual([24.5, 11]);
    expect(rows[0].status).toBe('served');
  });

  it('removes the name on an old closed table session and an old request to join', async () => {
    const r = await sweep();
    expect(r.session_names_removed).toBe(1);
    expect(r.join_requests_deleted).toBe(1);
    const { rows: sessions } = await db.query<{ id: string; guest_name: string | null }>(
      `SELECT id, guest_name FROM public.table_sessions ORDER BY opened_at`);
    expect(sessions.map((s) => s.guest_name)).toEqual([null, 'Haris']);
    const { rows: joins } = await db.query<{ client_id: string }>(`SELECT client_id FROM public.session_join_requests`);
    expect(joins.map((j) => j.client_id)).toEqual(['device-new']);
  });

  it('anonymises a past reservation and its message log, and leaves an upcoming one alone', async () => {
    const r = await sweep();
    expect(r.reservations_anonymised).toBe(1);
    expect(r.reservation_messages_cleared).toBe(1);
    const { rows } = await db.query<{ code: string; guest_name: string; guest_phone: string; note: string | null; party_size: number }>(
      `SELECT code, guest_name, guest_phone, note, party_size FROM public.reservations ORDER BY code`);
    expect(rows[0]).toEqual({ code: 'R10001', guest_name: 'Anonimizirano', guest_phone: '', note: null, party_size: 4 });
    expect(rows[1]).toMatchObject({ code: 'R10002', guest_name: 'Haris Begić', guest_phone: '+38761000222', note: 'Window' });
    const { rows: messages } = await db.query<{ detail: string | null }>(
      `SELECT m.detail FROM public.reservation_messages m JOIN public.reservations r ON r.id = m.reservation_id ORDER BY r.code`);
    expect(messages.map((m) => m.detail)).toEqual([null, 'to +38761000222']);
  });

  it('changes nothing the second time it runs', async () => {
    await sweep();
    const again = await sweep();
    expect(again).toMatchObject({
      order_names_removed: 0, session_names_removed: 0, join_requests_deleted: 0,
      reservations_anonymised: 0, reservation_messages_cleared: 0,
    });
  });

  it('is the nightly job\'s alone: staff cannot run it', async () => {
    await actAs(db, STAFF);
    await expect(db.query(`SELECT public.legal_retention_sweep()`)).rejects.toThrow(/permission denied|nightly job/);
    await actAs(db, null);
    const { rows: mark } = await db.query<{ v: string | null }>(`SELECT current_setting('tirumi.scheduled_job', true) AS v`);
    await sweep();
    const { rows: after } = await db.query<{ v: string | null }>(`SELECT current_setting('tirumi.scheduled_job', true) AS v`);
    expect(after[0].v ?? '').toBe(mark[0].v ?? '');
  });
});
