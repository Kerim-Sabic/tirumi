/**
 * @vitest-environment node
 *
 * Print safety (round 3, PrintSafe), the database side, against a real PostgreSQL (PGlite).
 *
 * The promise: no kitchen or bar ticket is lost silently, and staff always know what to do. Each test is a way a
 * kitchen used to lose a ticket (or print one twice):
 *
 *  - a printer that took a ticket and never confirmed it, a printer that went silent, a station nobody picks up;
 *  - a failure the printer reported: retried with a delay, then the station's fallback printer, then a persistent alert;
 *  - a ticket that MAY have printed is never retried on its own, and a reprint never prints twice;
 *  - the batching window: orders inside it print as one ticket, outside it as another, 0 = as before;
 *  - who may see and do what: the wrong restaurant, a waiter, a guest.
 *
 * Calls made without a signed-in user stand for the service role (the cloudprnt edge function, the scheduler).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain JS harness, no types needed
import { createTestDatabase, actAs } from '../../scripts/db-harness.mjs';

type Db = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
  close: () => Promise<void>;
};
let db: Db;

const VENUE = 'a5000000-0000-4000-8000-000000000001';
const OTHER_VENUE = 'a5000000-0000-4000-8000-000000000002';
const MANAGER = '33333333-3333-3333-3333-333333333333';
const WAITER = '22222222-2222-2222-2222-222222222222';
const STRANGER = '44444444-4444-4444-4444-444444444444';
const OTHER_MANAGER = '55555555-5555-5555-5555-555555555555';
const BURGER = 'cccccccc-cccc-cccc-cccc-cccccccc0001';
const COFFEE = 'cccccccc-cccc-cccc-cccc-cccccccc0003';
const S1 = 'eeeeeeee-eeee-eeee-eeee-eeeeeeee0001';
const S2 = 'eeeeeeee-eeee-eeee-eeee-eeeeeeee0002';
const KITCHEN_TOKEN = 'k'.repeat(40);
const BAR_TOKEN = 'b'.repeat(40);
const PASS_TOKEN = 'p'.repeat(40);

let keyN = 0;
const key = () => `key-i3-${(++keyN).toString().padStart(6, '0')}-${Math.random().toString(36).slice(2, 8)}`;

type Json = Record<string, unknown>;
type Ticket = {
  id: string; status: string; failure_kind: string | null; retry_count: number; route_printer_id: string | null; fallback_used: boolean;
  batch_id: string | null; hold_until: string | null; next_attempt_at: string | null; last_error: string | null;
  original_printed_at: string | null; reprint_requested_at: string | null; claimed_by_device: string | null; failed_device: string | null;
};

async function seed() {
  await actAs(db, null);
  await db.exec(`
    SELECT set_config('tirumi.print_internal', '', false);
    TRUNCATE public.print_failures, public.print_station_settings, public.domain_events, public.idempotency_keys, public.audit_log,
             public.order_ticket_events, public.order_items, public.orders, public.table_sessions, public.tables, public.printers,
             public.menu_items, public.subcategories, public.categories, public.order_code_counters
      RESTART IDENTITY CASCADE;
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    UPDATE public.restaurant_settings SET ordering_enabled = true, online_card_enabled = false WHERE id = 1;

    INSERT INTO auth.users(id, email) VALUES
      ('${MANAGER}', 'manager@zelenabasta.example'), ('${WAITER}', 'amra@zelenabasta.example'),
      ('${STRANGER}', 'waiter@starimlin.example'), ('${OTHER_MANAGER}', 'manager@starimlin.example');
    INSERT INTO public.user_roles(user_id, role, venue_id) VALUES
      ('${MANAGER}', 'admin', '${VENUE}'), ('${WAITER}', 'staff', '${VENUE}'),
      ('${STRANGER}', 'staff', '${OTHER_VENUE}'), ('${OTHER_MANAGER}', 'admin', '${OTHER_VENUE}');

    INSERT INTO public.categories(id, name, sort_order) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Food', 1);
    INSERT INTO public.subcategories(id, category_id, name, sort_order) VALUES
      ('bbbbbbbb-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'All', 1);
    INSERT INTO public.menu_items(id, subcategory_id, name, price, is_available, station) VALUES
      ('${BURGER}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Zelena Bašta Burger', 18.00, true, 'kitchen'),
      ('${COFFEE}', 'bbbbbbbb-0000-0000-0000-000000000001', 'Espresso', 3.00, true, 'bar');

    INSERT INTO public.tables(id, table_number) VALUES
      ('dddddddd-0000-0000-0000-000000000001', 7), ('dddddddd-0000-0000-0000-000000000002', 5);
    INSERT INTO public.table_sessions(id, table_id, token, is_active, guest_name, last_heartbeat_at) VALUES
      ('${S1}', 'dddddddd-0000-0000-0000-000000000001', 'tok-7', true, 'Amina', now()),
      ('${S2}', 'dddddddd-0000-0000-0000-000000000002', 'tok-5', true, 'Emir', now());

    INSERT INTO public.printers(name, station, poll_token) VALUES
      ('Kitchen printer', 'kitchen', '${KITCHEN_TOKEN}'),
      ('Bar printer', 'bar', '${BAR_TOKEN}');
  `);
  await actAs(db, null);
}

const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const all = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

async function as<T = Json>(user: string | null, sql: string, params: unknown[] = []): Promise<T> {
  await actAs(db, user);
  try {
    return (await one<{ r: T }>(sql, params))?.r;
  } finally {
    await actAs(db, null);
  }
}
async function fails(user: string | null, sql: string, params: unknown[] = []): Promise<string> {
  try {
    await as(user, sql, params);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error(`expected a failure: ${sql}`);
}

async function order(session: string, items: string[]) {
  const token = session === S1 ? 'tok-7' : 'tok-5';
  const r = await one<{ r: { order_id: string } }>(
    `SELECT public.guest_place_order($1, $2, 'Guest', 'cash', $3::jsonb, 0) AS r`,
    [session, token, JSON.stringify(items.map((id) => ({ menu_item_id: id, quantity: 1 })))]);
  return r.r.order_id;
}

const checkin = async (token: string) =>
  (await one<{ r: Json | null }>(`SELECT public.print_checkin($1, 'star_cloudprnt', '00:11:62:aa:bb:cc', '200 OK') AS r`, [token])).r;
const claim = async (token: string, ticketId: string | null = null) =>
  (await one<{ r: Json | null }>(`SELECT public.print_claim($1, $2::uuid) AS r`, [token, ticketId])).r;
const report = async (token: string, ok: boolean, ticketId: string | null = null, error: string | null = null) =>
  (await one<{ r: string | null }>(`SELECT public.print_report($1, $2::uuid, $3, $4) AS r`, [token, ticketId, ok, error])).r;
const sweep = async (venue = VENUE) => (await one<{ r: Json }>(`SELECT public.print_sweep_venue($1) AS r`, [venue])).r;
const ticket = async (orderId: string, type = 'kitchen') =>
  one<Ticket>(`SELECT id, status, failure_kind, retry_count, route_printer_id, fallback_used, batch_id, hold_until, next_attempt_at,
                      last_error, original_printed_at, reprint_requested_at, claimed_by_device, failed_device
                 FROM public.order_ticket_events WHERE order_id = $1 AND ticket_type = $2`, [orderId, type]);
const alerts = (status = 'open') =>
  all<{ id: string; ticket_id: string; kind: string; table_number: number | null; station: string; reason: string | null; status: string; printer_name: string | null }>(
    `SELECT id, ticket_id, kind, table_number, station, reason, status, printer_name FROM public.print_failures WHERE status = $1 ORDER BY created_at`, [status]);
const audits = (action: string) => all(`SELECT action, after_state, actor_label FROM public.audit_log WHERE action = $1`, [action]);
const events = (type: string) => all(`SELECT type, payload FROM public.domain_events WHERE type = $1`, [type]);
const saveStation = (station: string, settings: Json, user: string | null = MANAGER) =>
  as(user, `SELECT public.print_save_station($1, $2::jsonb, $3) AS r`, [station, JSON.stringify(settings), key()]);
const printerId = async (name: string) => (await one<{ id: string }>(`SELECT id FROM public.printers WHERE name = $1`, [name])).id;
const ageTicket = (orderId: string, seconds: number, type = 'kitchen') =>
  db.query(`UPDATE public.order_ticket_events SET updated_at = now() - make_interval(secs => $3) WHERE order_id = $1 AND ticket_type = $2`, [orderId, type, seconds]);
const silence = (token: string, seconds = 300) =>
  db.query(`UPDATE public.printers SET last_seen_at = now() - make_interval(secs => $2) WHERE poll_token = $1`, [token, seconds]);
/** Time passes: the retry delay and the batching window of every ticket have run out. */
const letTimePass = () => db.exec(`UPDATE public.order_ticket_events SET next_attempt_at = now() - interval '1 second' WHERE next_attempt_at IS NOT NULL;
                                   UPDATE public.order_ticket_events SET hold_until = now() - interval '1 second' WHERE hold_until IS NOT NULL;`);

beforeAll(async () => { db = (await createTestDatabase({ quiet: true })) as unknown as Db; }, 180_000);
afterAll(async () => { await db.close(); });
beforeEach(seed);

describe('detection: what nobody reported', () => {
  it('a ticket the printer took and never confirmed fails after the wait, says it MAY have printed, and is not retried on its own', async () => {
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    const job = await claim(KITCHEN_TOKEN);
    expect(job).toMatchObject({ order_id: orderId });
    expect((await ticket(orderId)).status).toBe('claimed');

    await sweep();
    expect((await ticket(orderId)).status).toBe('claimed'); // not yet: the wait is 90 seconds

    await db.query(`UPDATE public.order_ticket_events SET claimed_at = now() - interval '100 seconds' WHERE order_id = $1`, [orderId]);
    expect(await sweep()).toMatchObject({ unconfirmed: 1 });
    const t = await ticket(orderId);
    expect(t).toMatchObject({ status: 'failed', failure_kind: 'no_ack', failed_device: 'cloud:Kitchen printer' });
    expect(t.last_error).toMatch(/may have printed/i);
    expect(await alerts()).toEqual([expect.objectContaining({ ticket_id: t.id, kind: 'no_ack', table_number: 7, station: 'kitchen' })]);

    // Never automatic: the printer is not offered the ticket again, however often it asks.
    await checkin(KITCHEN_TOKEN);
    expect(await claim(KITCHEN_TOKEN)).toBeNull();
    await sweep();
    expect((await ticket(orderId)).status).toBe('failed');
    expect(await alerts()).toHaveLength(1);
  });

  it('the confirmation wait is the station\'s own: 300 seconds configured, 100 seconds is not yet a failure', async () => {
    await saveStation('kitchen', { ack_timeout_seconds: 300 });
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await claim(KITCHEN_TOKEN);
    await db.query(`UPDATE public.order_ticket_events SET claimed_at = now() - interval '100 seconds' WHERE order_id = $1`, [orderId]);
    await sweep();
    expect((await ticket(orderId)).status).toBe('claimed');
    await db.query(`UPDATE public.order_ticket_events SET claimed_at = now() - interval '310 seconds' WHERE order_id = $1`, [orderId]);
    await sweep();
    expect((await ticket(orderId)).status).toBe('failed');
  });

  it('a printer that went silent: its waiting ticket fails as "no printer" after the wait, naming the table; the other station is untouched', async () => {
    await checkin(KITCHEN_TOKEN);
    await checkin(BAR_TOKEN);
    const orderId = await order(S1, [BURGER, COFFEE]);
    await silence(KITCHEN_TOKEN);
    await ageTicket(orderId, 100, 'kitchen');
    await ageTicket(orderId, 100, 'bar');

    expect(await sweep()).toMatchObject({ no_printer: 1 });
    expect(await ticket(orderId, 'kitchen')).toMatchObject({ status: 'failed', failure_kind: 'no_printer' });
    expect((await ticket(orderId, 'bar')).status).toBe('queued'); // the bar printer is alive: it prints it
    expect(await alerts()).toEqual([expect.objectContaining({ kind: 'no_printer', station: 'kitchen', table_number: 7 })]);
  });

  it('a ticket that has waited less than the wait is left alone', async () => {
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await silence(KITCHEN_TOKEN);
    await ageTicket(orderId, 30);
    await sweep();
    expect((await ticket(orderId)).status).toBe('queued');
    expect(await alerts()).toHaveLength(0);
  });

  it('a station with no network printer (tablets) is not flagged in the wait, but nothing ages out: after five waits it fails', async () => {
    await db.exec(`DELETE FROM public.printers`);
    const orderId = await order(S1, [BURGER]);
    await ageTicket(orderId, 100);
    await sweep();
    expect((await ticket(orderId)).status).toBe('queued');
    await ageTicket(orderId, 460);
    expect(await sweep()).toMatchObject({ unclaimed: 1 });
    expect(await ticket(orderId)).toMatchObject({ status: 'failed', failure_kind: 'no_printer', last_error: 'Nothing picked this ticket up.' });
    expect(await alerts()).toHaveLength(1);
  });

  it('when the printer comes back, the tickets it never received are sent again and print once; the alert closes itself', async () => {
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await silence(KITCHEN_TOKEN);
    await ageTicket(orderId, 100);
    await sweep();
    expect((await ticket(orderId)).status).toBe('failed');
    expect(await alerts()).toHaveLength(1);

    const back = await checkin(KITCHEN_TOKEN); // it asks again: it is online again
    expect(back).toMatchObject({ next_ticket_id: (await ticket(orderId)).id });
    expect((await ticket(orderId)).status).toBe('queued');
    const job = await claim(KITCHEN_TOKEN);
    expect(job).toMatchObject({ order_id: orderId });
    await report(KITCHEN_TOKEN, true);
    expect((await ticket(orderId)).status).toBe('printed');
    expect(await alerts()).toHaveLength(0);
    expect(await alerts('resolved')).toHaveLength(1);
    expect(await events('print.recovered')).toHaveLength(1);
    expect(await audits('ticket.print_recovered')).toHaveLength(1);
    expect(await audits('print.printer_back')).toHaveLength(1);
  });

  it('a sweep run twice changes nothing the second time', async () => {
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await silence(KITCHEN_TOKEN);
    await ageTicket(orderId, 100);
    await sweep();
    await sweep();
    expect(await alerts()).toHaveLength(1);
    expect(await events('print.failed')).toHaveLength(1);
    expect(await audits('ticket.print_failed')).toHaveLength(1);
  });
});

describe('failure: retry, then the fallback printer, then a persistent alert', () => {
  const fail = async (token: string, why = 'The printer is out of paper') => report(token, false, null, why);

  it('a failure the printer reported is retried after a delay, on the same printer, and a ticket waiting out the delay is not claimable by anyone', async () => {
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await claim(KITCHEN_TOKEN);
    await fail(KITCHEN_TOKEN);
    const t = await ticket(orderId);
    expect(t).toMatchObject({ status: 'queued', retry_count: 1, failure_kind: 'printer_error', failed_device: 'cloud:Kitchen printer' });
    expect(new Date(t.next_attempt_at as string).getTime()).toBeGreaterThan(Date.now() + 5_000);
    expect(await alerts()).toHaveLength(0);

    expect(await claim(KITCHEN_TOKEN)).toBeNull(); // backing off
    await actAs(db, WAITER); // a tablet's claim loses too
    expect((await one<{ r: boolean }>(`SELECT public.claim_ticket_print($1, 'tablet-1', 'kitchen') AS r`, [orderId])).r).toBe(false);
    await actAs(db, null);

    await letTimePass();
    await sweep();
    expect(await claim(KITCHEN_TOKEN)).toMatchObject({ order_id: orderId });
    await report(KITCHEN_TOKEN, true);
    expect(await ticket(orderId)).toMatchObject({ status: 'printed', retry_count: 1 });
    expect(await alerts()).toHaveLength(0);
  });

  it('retries run out, then the station\'s fallback printer prints it, and nobody is bothered', async () => {
    await db.query(`INSERT INTO public.printers(name, station, poll_token) VALUES ('Pass printer', 'bar', $1)`, [PASS_TOKEN]);
    await saveStation('kitchen', { fallback_printer_id: await printerId('Pass printer') });
    await checkin(KITCHEN_TOKEN);
    await checkin(PASS_TOKEN);
    const orderId = await order(S1, [BURGER]);

    for (let attempt = 0; attempt < 3; attempt += 1) { // the first try and two retries
      await claim(KITCHEN_TOKEN);
      await fail(KITCHEN_TOKEN);
      await letTimePass();
      await sweep();
    }
    const t = await ticket(orderId);
    expect(t).toMatchObject({ status: 'queued', route_printer_id: await printerId('Pass printer'), fallback_used: true, retry_count: 0 });
    expect(await claim(KITCHEN_TOKEN)).toBeNull(); // it is the pass printer's now
    expect(await claim(PASS_TOKEN)).toMatchObject({ order_id: orderId, ticket_type: 'kitchen' });
    await report(PASS_TOKEN, true);
    expect(await ticket(orderId)).toMatchObject({ status: 'printed' });
    expect(await alerts()).toHaveLength(0);
    expect(await audits('ticket.print_rerouted')).toHaveLength(1);
  });

  it('with no fallback set, the third failure is final: one open alert, an audit row and an event', async () => {
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await claim(KITCHEN_TOKEN);
      await fail(KITCHEN_TOKEN, 'The printer reported 511 cover open');
      await letTimePass();
      await sweep();
    }
    const t = await ticket(orderId);
    expect(t).toMatchObject({ status: 'failed', failure_kind: 'printer_error', retry_count: 2 });
    const open = await alerts();
    expect(open).toEqual([expect.objectContaining({ ticket_id: t.id, kind: 'printer_error', table_number: 7, printer_name: 'Kitchen printer' })]);
    expect(open[0].reason).toContain('cover open');
    expect(await audits('ticket.print_failed')).toEqual([expect.objectContaining({ actor_label: 'print watchdog' })]);
    expect((await events('print.failed'))[0]).toMatchObject({ payload: expect.objectContaining({ station: 'kitchen', kind: 'printer_error', table_number: 7 }) });
  });

  it('max_retries 0: the first failure goes straight to the fallback or the alert', async () => {
    await saveStation('kitchen', { max_retries: 0 });
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await claim(KITCHEN_TOKEN);
    await fail(KITCHEN_TOKEN);
    expect((await ticket(orderId)).status).toBe('failed');
    expect(await alerts()).toHaveLength(1);
  });

  it('a fallback printer that is itself offline is not used: the alert is raised', async () => {
    await saveStation('kitchen', { fallback_printer_id: await printerId('Bar printer'), max_retries: 0 });
    await checkin(KITCHEN_TOKEN);
    await silence(BAR_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await claim(KITCHEN_TOKEN);
    await fail(KITCHEN_TOKEN);
    expect(await ticket(orderId)).toMatchObject({ status: 'failed', fallback_used: false });
    expect(await alerts()).toHaveLength(1);
  });

  it('a ticket moved to the fallback that fails there too ends as an alert (it is moved once)', async () => {
    await saveStation('kitchen', { fallback_printer_id: await printerId('Bar printer'), max_retries: 0 });
    await checkin(KITCHEN_TOKEN);
    await checkin(BAR_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await claim(KITCHEN_TOKEN);
    await fail(KITCHEN_TOKEN);
    expect(await ticket(orderId)).toMatchObject({ status: 'queued', fallback_used: true });
    await claim(BAR_TOKEN);
    await fail(BAR_TOKEN, 'The printer reported 511');
    expect(await ticket(orderId)).toMatchObject({ status: 'failed', fallback_used: true });
    expect(await alerts()).toEqual([expect.objectContaining({ printer_name: 'Bar printer' })]);
  });

  it('a silent kitchen printer with a fallback: the ticket goes to the fallback instead of an alert', async () => {
    await saveStation('kitchen', { fallback_printer_id: await printerId('Bar printer') });
    await checkin(KITCHEN_TOKEN);
    await checkin(BAR_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await silence(KITCHEN_TOKEN);
    await ageTicket(orderId, 100);
    await sweep();
    expect(await ticket(orderId)).toMatchObject({ status: 'queued', fallback_used: true, route_printer_id: await printerId('Bar printer') });
    expect(await alerts()).toHaveLength(0);
    expect(await claim(BAR_TOKEN)).toMatchObject({ order_id: orderId, ticket_type: 'kitchen' });
  });

  it('a failure reported by a tablet is classified and retried like a printer\'s', async () => {
    const orderId = await order(S1, [BURGER]);
    await actAs(db, WAITER);
    await one(`SELECT public.claim_ticket_print($1, 'tablet-1', 'kitchen') AS r`, [orderId]);
    await one(`SELECT public.report_ticket_print($1, false, 'Bluetooth write failed', 'kitchen') AS r`, [orderId]);
    await actAs(db, null);
    expect(await ticket(orderId)).toMatchObject({ status: 'queued', retry_count: 1, failure_kind: 'printer_error' });
  });
});

describe('reprint and "mark handled"', () => {
  async function failedTicket() {
    await saveStation('kitchen', { max_retries: 0 });
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, false, null, 'Out of paper');
    const t = await ticket(orderId);
    return { orderId, ticketId: t.id, alertId: (await alerts())[0].id };
  }

  it('is idempotent: the same key answers the same, and a ticket already on its way is not queued a second time', async () => {
    const { orderId, ticketId } = await failedTicket();
    const k = key();
    const first = await as<Json>(WAITER, `SELECT public.print_reprint($1, $2) AS r`, [ticketId, k]);
    expect(first).toMatchObject({ requeued: true, state: 'queued' });
    const again = await as<Json>(WAITER, `SELECT public.print_reprint($1, $2) AS r`, [ticketId, k]);
    expect(again).toMatchObject({ requeued: true, replayed: true });
    const other = await as<Json>(WAITER, `SELECT public.print_reprint($1, $2) AS r`, [ticketId, key()]);
    expect(other).toMatchObject({ requeued: false, already_in_progress: true, state: 'queued' });
    expect(await audits('ticket.reprint_requested')).toHaveLength(1);
    expect(await events('print.reprinted')).toHaveLength(1);

    // One print: the printer claims it once, and a second claim finds nothing.
    await checkin(KITCHEN_TOKEN);
    expect(await claim(KITCHEN_TOKEN)).toMatchObject({ order_id: orderId });
    expect(await claim(KITCHEN_TOKEN)).toBeNull();
    await report(KITCHEN_TOKEN, true);
    expect(await ticket(orderId)).toMatchObject({ status: 'printed' });
    expect(await alerts()).toHaveLength(0);

    // Printed already: a person who asks again (a new key) gets a second print, marked as a reprint.
    const second = await as<Json>(WAITER, `SELECT public.print_reprint($1, $2) AS r`, [ticketId, key()]);
    expect(second).toMatchObject({ requeued: true });
    expect((await ticket(orderId)).original_printed_at).not.toBeNull();
  });

  it('refuses a key that comes back with a different request, and a cancelled ticket is not brought back', async () => {
    const { ticketId } = await failedTicket();
    const k = key();
    await as(WAITER, `SELECT public.print_reprint($1, $2) AS r`, [ticketId, k]);
    const other = await order(S2, [BURGER]);
    expect(await fails(WAITER, `SELECT public.print_reprint($1, $2) AS r`, [(await ticket(other)).id, k])).toMatch(/idempotency_conflict/);
    await db.query(`UPDATE public.order_ticket_events SET status = 'cancelled' WHERE id = $1`, [ticketId]);
    expect(await as(WAITER, `SELECT public.print_reprint($1, $2) AS r`, [ticketId, key()])).toMatchObject({ requeued: false, state: 'cancelled' });
  });

  it('a reprint goes at once: no window, no delay, no old route', async () => {
    await saveStation('kitchen', { max_retries: 0 });
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, true);
    await saveStation('kitchen', { batch_window_seconds: 60 });
    await db.query(`UPDATE public.order_ticket_events SET route_printer_id = $2, fallback_used = true, hold_until = now() + interval '1 minute' WHERE order_id = $1`,
      [orderId, await printerId('Bar printer')]);
    const t = await ticket(orderId);
    await as(WAITER, `SELECT public.print_reprint($1, $2) AS r`, [t.id, key()]);
    expect(await ticket(orderId)).toMatchObject({ status: 'queued', hold_until: null, route_printer_id: null, fallback_used: false });
    expect(await claim(KITCHEN_TOKEN)).toMatchObject({ order_id: orderId });
  });

  it('"Mark handled" closes the alert, leaves the ticket as it is, and is idempotent', async () => {
    const { orderId, alertId } = await failedTicket();
    const k = key();
    const done = await as<Json>(WAITER, `SELECT public.print_failure_handle($1, $2) AS r`, [alertId, k]);
    expect(done).toMatchObject({ handled: true });
    expect(await as(WAITER, `SELECT public.print_failure_handle($1, $2) AS r`, [alertId, k])).toMatchObject({ replayed: true });
    expect(await as(WAITER, `SELECT public.print_failure_handle($1, $2) AS r`, [alertId, key()])).toMatchObject({ handled: false, state: 'handled' });
    expect(await alerts()).toHaveLength(0);
    expect(await alerts('handled')).toHaveLength(1);
    expect((await ticket(orderId)).status).toBe('failed');
    expect(await audits('print.failure_handled')).toHaveLength(1);
  });

  it('an alert is raised again when a reprint fails, and the count for today counts tickets that needed a person', async () => {
    const { ticketId } = await failedTicket();
    await as(WAITER, `SELECT public.print_reprint($1, $2) AS r`, [ticketId, key()]);
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, false, null, 'Still out of paper');
    const open = await alerts();
    expect(open).toHaveLength(1); // the same alert, not a second one
    expect(open[0].reason).toContain('Still out of paper');
    const state = await as<{ counts: Json }>(MANAGER, `SELECT public.print_state() AS r`);
    expect(state.counts).toMatchObject({ failed_today: 1, open: 1 });
  });
});

describe('who may see and do what', () => {
  it('the wrong restaurant cannot reprint, handle or see another restaurant\'s tickets', async () => {
    await saveStation('kitchen', { max_retries: 0 });
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, false, null, 'Out of paper');
    const t = await ticket(orderId);
    const alertId = (await alerts())[0].id;

    expect(await fails(STRANGER, `SELECT public.print_reprint($1, $2) AS r`, [t.id, key()])).toMatch(/do not work at this restaurant/);
    expect(await fails(STRANGER, `SELECT public.print_failure_handle($1, $2) AS r`, [alertId, key()])).toMatch(/do not work at this restaurant/);
    expect(await fails(OTHER_MANAGER, `SELECT public.print_sweep($1) AS r`, [VENUE])).toMatch(/do not work at this restaurant/);
    const theirs = await as<{ printers: unknown[]; failures: unknown[]; counts: Json }>(STRANGER, `SELECT public.print_state() AS r`);
    expect(theirs.printers).toHaveLength(0);
    expect(theirs.failures).toHaveLength(0);
    expect((await ticket(orderId)).status).toBe('failed');
    // Their own printer is not a fallback for ours.
    await db.query(`INSERT INTO public.printers(name, station, poll_token, venue_id) VALUES ('Theirs', 'kitchen', $1, $2)`, ['t'.repeat(40), OTHER_VENUE]);
    expect(await fails(MANAGER, `SELECT public.print_save_station('kitchen', $1::jsonb, $2) AS r`,
      [JSON.stringify({ fallback_printer_id: await printerId('Theirs') }), key()])).toMatch(/not one of this restaurant/);
  });

  it('permission denied: a guest cannot read or change anything, and a waiter cannot change settings', async () => {
    const orderId = await order(S1, [BURGER]);
    const t = await ticket(orderId);
    expect(await fails(null, `SELECT public.print_state() AS r`)).toMatch(/Only staff/);
    expect(await fails(null, `SELECT public.print_reprint($1, $2) AS r`, [t.id, key()])).toMatch(/do not work at this restaurant/);
    expect(await fails(null, `SELECT public.print_save_station('kitchen', '{}'::jsonb, $1) AS r`, [key()])).toMatch(/Only an admin/);
    expect(await fails(WAITER, `SELECT public.print_save_station('kitchen', '{"batch_window_seconds": 20}'::jsonb, $1) AS r`, [key()])).toMatch(/Only an admin/);
    expect(await fails(MANAGER, `SELECT public.print_save_station('dessert', '{}'::jsonb, $1) AS r`, [key()])).toMatch(/Unknown station/);
    expect(await fails(MANAGER, `SELECT public.print_save_station('kitchen', '{"batch_window_seconds": 61}'::jsonb, $1) AS r`, [key()])).toMatch(/batching window/);
    expect(await fails(MANAGER, `SELECT public.print_save_station('kitchen', '{"ack_timeout_seconds": 5}'::jsonb, $1) AS r`, [key()])).toMatch(/confirmation wait/);
    // The tables are read-only for staff, and the printers' functions are the service role's, not theirs.
    const priv = await one<{ w: boolean; c: boolean; s: boolean; claim_staff: boolean; claim_service: boolean; state_staff: boolean }>(
      `SELECT has_table_privilege('authenticated', 'public.print_failures', 'UPDATE') AS w,
              has_table_privilege('authenticated', 'public.print_station_settings', 'INSERT') AS c,
              has_table_privilege('authenticated', 'public.print_failures', 'SELECT') AS s,
              has_function_privilege('authenticated', 'public.print_claim(text, uuid)', 'EXECUTE') AS claim_staff,
              has_function_privilege('service_role', 'public.print_claim(text, uuid)', 'EXECUTE') AS claim_service,
              has_function_privilege('authenticated', 'public.print_state()', 'EXECUTE') AS state_staff`);
    expect(priv).toEqual({ w: false, c: false, s: true, claim_staff: false, claim_service: true, state_staff: true });
    // Sweeping every restaurant is the scheduler's.
    expect(await fails(WAITER, `SELECT public.print_sweep() AS r`)).toMatch(/Only the scheduler/);
  });

  it('the scheduler sweeps every restaurant', async () => {
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await silence(KITCHEN_TOKEN);
    await ageTicket(orderId, 100);
    await db.exec(`SELECT set_config('tirumi.scheduled_job', 'on', false)`);
    const out = await one<{ r: Json }>(`SELECT public.run_scheduled_print() AS r`);
    await db.exec(`SELECT set_config('tirumi.scheduled_job', '', false)`);
    expect(out.r).toEqual([expect.objectContaining({ no_printer: 1, venue_id: VENUE })]);
    expect((await ticket(orderId)).status).toBe('failed');
  });
});

describe('the batching window', () => {
  it('0 (the default) holds nothing: a ticket is offered the moment it exists, as before', async () => {
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    expect(await ticket(orderId)).toMatchObject({ hold_until: null, batch_id: null });
    expect(await claim(KITCHEN_TOKEN)).toMatchObject({ order_id: orderId, batch: [expect.objectContaining({ order_id: orderId })] });
  });

  it('orders inside the window print as one ticket: held until it ends, claimed together, reported together', async () => {
    await saveStation('kitchen', { batch_window_seconds: 30 });
    await checkin(KITCHEN_TOKEN);
    const a = await order(S1, [BURGER]);
    const b = await order(S2, [BURGER]);
    const ta = await ticket(a);
    const tb = await ticket(b);
    expect(ta.batch_id).not.toBeNull();
    expect(tb.batch_id).toBe(ta.batch_id);
    expect(new Date(tb.hold_until as string).getTime()).toBe(new Date(ta.hold_until as string).getTime()); // the window is counted from the first order

    expect((await checkin(KITCHEN_TOKEN))?.next_ticket_id).toBeNull();
    expect(await claim(KITCHEN_TOKEN)).toBeNull();
    await actAs(db, WAITER); // a tablet cannot print one of them early either
    expect((await one<{ r: boolean }>(`SELECT public.claim_ticket_print($1, 'tablet-1', 'kitchen') AS r`, [a])).r).toBe(false);
    await actAs(db, null);

    await letTimePass();
    const polled = await checkin(KITCHEN_TOKEN); // the poll notices the window has ended
    expect(polled?.next_ticket_id).toBe(ta.id);
    const job = (await claim(KITCHEN_TOKEN)) as { ticket_id: string; batch: { ticket_id: string; order_id: string }[] };
    expect(job.ticket_id).toBe(ta.id);
    expect(job.batch.map((x) => x.order_id)).toEqual([a, b]); // the oldest first
    expect(await claim(KITCHEN_TOKEN)).toBeNull(); // one job for both
    await report(KITCHEN_TOKEN, true); // Epson reports without a ticket id
    expect((await ticket(a)).status).toBe('printed');
    expect((await ticket(b)).status).toBe('printed');
  });

  it('an order after the window starts a new one', async () => {
    await saveStation('kitchen', { batch_window_seconds: 30 });
    await checkin(KITCHEN_TOKEN);
    const a = await order(S1, [BURGER]);
    await letTimePass();
    await sweep();
    const b = await order(S2, [BURGER]);
    const ta = await ticket(a);
    const tb = await ticket(b);
    expect(tb.batch_id).not.toBe(ta.batch_id);
    expect(ta.hold_until).toBeNull(); // its window is over
    expect(new Date(tb.hold_until as string).getTime()).toBeGreaterThan(Date.now());
    const job = (await claim(KITCHEN_TOKEN)) as { batch: { order_id: string }[] };
    expect(job.batch.map((x) => x.order_id)).toEqual([a]);
  });

  it('is per station: the bar is unaffected by the kitchen\'s window, and each station batches by itself', async () => {
    await saveStation('kitchen', { batch_window_seconds: 30 });
    await checkin(BAR_TOKEN);
    const a = await order(S1, [BURGER, COFFEE]);
    expect((await ticket(a, 'kitchen')).hold_until).not.toBeNull();
    expect((await ticket(a, 'bar')).hold_until).toBeNull();
    expect(await claim(BAR_TOKEN)).toMatchObject({ order_id: a, ticket_type: 'bar' });
  });

  it('a batch that fails retries together, and the batch is one alert per ticket', async () => {
    await saveStation('kitchen', { batch_window_seconds: 30, max_retries: 0 });
    await checkin(KITCHEN_TOKEN);
    const a = await order(S1, [BURGER]);
    const b = await order(S2, [BURGER]);
    await letTimePass();
    await sweep();
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, false, null, 'Out of paper');
    expect((await ticket(a)).status).toBe('failed');
    expect((await ticket(b)).status).toBe('failed');
    expect((await alerts()).map((x) => x.table_number).sort()).toEqual([5, 7]);
  });
});

describe('the screens', () => {
  it('print_state: printers with their health, last success and failures today, the stations\' settings, and what needs a person', async () => {
    await saveStation('kitchen', { batch_window_seconds: 20, fallback_printer_id: await printerId('Bar printer') });
    await checkin(KITCHEN_TOKEN);
    await checkin(BAR_TOKEN);
    const a = await order(S1, [BURGER]);
    await letTimePass();
    await sweep();
    await claim(KITCHEN_TOKEN);
    await report(KITCHEN_TOKEN, true);
    await silence(BAR_TOKEN);

    const s = await as<{
      printers: { name: string; online: boolean; last_success_at: string | null; failed_today: number; waiting: number }[];
      stations: Record<string, Json>; failures: unknown[]; counts: Json;
    }>(MANAGER, `SELECT public.print_state() AS r`);
    const kitchen = s.printers.find((p) => p.name === 'Kitchen printer');
    const bar = s.printers.find((p) => p.name === 'Bar printer');
    expect(kitchen).toMatchObject({ online: true, failed_today: 0, waiting: 0 });
    expect(kitchen?.last_success_at).not.toBeNull();
    expect(bar).toMatchObject({ online: false, last_success_at: null });
    expect(s.stations.kitchen).toMatchObject({ batch_window_seconds: 20, ack_timeout_seconds: 90, max_retries: 2, has_printer: true, online: true, fallback_online: false });
    expect(s.stations.bar).toMatchObject({ batch_window_seconds: 0, fallback_printer_id: null, online: false });
    expect(s.failures).toEqual([]);
    expect(s.counts).toMatchObject({ failed_today: 0, open: 0, printed_today: 1 });
    expect(a).toBeTruthy();
  });

  it('print_state is also what notices a printer that died: a screen that is open finds out by itself', async () => {
    await checkin(KITCHEN_TOKEN);
    const orderId = await order(S1, [BURGER]);
    await silence(KITCHEN_TOKEN);
    await ageTicket(orderId, 100);
    const s = await as<{ failures: { table_number: number; kind: string; ticket_status: string }[]; counts: Json }>(WAITER, `SELECT public.print_state() AS r`);
    expect(s.failures).toEqual([expect.objectContaining({ table_number: 7, kind: 'no_printer', ticket_status: 'failed' })]);
    expect(s.counts).toMatchObject({ open: 1, failed_today: 1 });
  });

  it('saving settings is audited and idempotent, and a change is a change', async () => {
    const k = key();
    const body = JSON.stringify({ batch_window_seconds: 15, max_retries: 3 });
    const first = await as<Json>(MANAGER, `SELECT public.print_save_station('bar', $1::jsonb, $2) AS r`, [body, k]);
    expect(first).toMatchObject({ batch_window_seconds: 15, max_retries: 3, ack_timeout_seconds: 90 });
    expect(await as(MANAGER, `SELECT public.print_save_station('bar', $1::jsonb, $2) AS r`, [body, k])).toMatchObject({ replayed: true });
    const rows = await audits('print.settings_changed');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ after_state: expect.objectContaining({ station: 'bar', batch_window_seconds: 15 }) });
    // Clearing the fallback is allowed.
    expect(await saveStation('bar', { fallback_printer_id: null })).toMatchObject({ fallback_printer_id: null });
  });
});
